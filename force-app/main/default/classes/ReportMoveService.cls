/**
 * @description Moves reports to another folder through the Analytics REST API. Moving a report resets its
 * last-run date; Salesforce does that, and the screen warns about it before calling this.
 */
public with sharing class ReportMoveService {
  /** @description The most reports one call will move. Each move also runs the report, so keep this small. */
  public static final Integer MAX_PER_CALL = 10;

  /** @description Test hook: when set, these are treated as the reports the user can see. */
  @TestVisible
  private static List<Report> mockVisibleReports;

  /** @description Thrown when the request itself is not valid. The message is safe to show. */
  public class MoveException extends Exception {
  }

  /** @description What happened to one report. */
  public class MoveResult {
    /** @description The report id. */
    @AuraEnabled
    public Id id;
    /** @description The report name, if the user could see it. */
    @AuraEnabled
    public String name;
    /** @description True if the report was moved. */
    @AuraEnabled
    public Boolean success;
    /** @description What happened, in plain words. */
    @AuraEnabled
    public String message;
  }

  /**
   * @description Moves the given reports, one by one, and reports what happened to each.
   * @param reportIds The reports to move. At most MAX_PER_CALL.
   * @param targetFolderId The destination folder, or the org id for Public Reports.
   * @return One result per report, in the order given.
   * @throws MoveException if the list or the destination is not valid.
   */
  public static List<MoveResult> moveReports(
    List<Id> reportIds,
    Id targetFolderId
  ) {
    List<Id> ids = validate(reportIds);
    checkFolder(targetFolderId);
    Map<Id, Report> visible = visibleReports(ids);
    List<MoveResult> results = new List<MoveResult>();
    for (Id reportId : ids) {
      results.add(moveOne(reportId, visible.get(reportId), targetFolderId));
    }
    return results;
  }

  private static List<Id> validate(List<Id> reportIds) {
    if (reportIds == null || reportIds.isEmpty()) {
      throw new MoveException('Choose at least one report to move.');
    }
    if (reportIds.size() > MAX_PER_CALL) {
      throw new MoveException(
        'Move at most ' + MAX_PER_CALL + ' reports at a time.'
      );
    }
    List<Id> unique = ReportApi.uniqueReportIds(reportIds);
    if (unique == null) {
      throw new MoveException('Only reports can be moved here.');
    }
    return unique;
  }

  private static void checkFolder(Id folderId) {
    if (folderId == null) {
      throw new MoveException('Choose a destination folder.');
    }
    // The top-level Public Reports folder is addressed by the org id, not a Folder row.
    if (folderId == UserInfo.getOrganizationId()) {
      return;
    }
    if (
      folderId.getSobjectType() != Schema.Folder.SObjectType ||
      [
        SELECT COUNT()
        FROM Folder
        WHERE Id = :folderId AND Type = 'Report'
        WITH USER_MODE
      ] == 0
    ) {
      throw new MoveException(
        'That destination folder was not found, or you cannot use it.'
      );
    }
  }

  private static Map<Id, Report> visibleReports(List<Id> ids) {
    List<Report> reports = mockVisibleReports;
    if (reports == null) {
      reports = [
        SELECT Id, Name, OwnerId
        FROM Report
        WHERE Id IN :ids
        WITH USER_MODE
      ];
    }
    return new Map<Id, Report>(reports);
  }

  private static MoveResult moveOne(
    Id reportId,
    Report report,
    Id targetFolderId
  ) {
    if (report == null) {
      return toResult(
        reportId,
        null,
        'This report was not found, or you do not have access to it.'
      );
    }
    // Moving to the same folder would reset the last-run date for nothing.
    if (report.OwnerId == targetFolderId) {
      return toResult(reportId, report.Name, 'It is already in that folder.');
    }
    HttpRequest req = new HttpRequest();
    req.setEndpoint(ReportApi.ENDPOINT + reportId);
    req.setMethod('PATCH');
    req.setHeader('Content-Type', 'application/json');
    req.setBody(
      JSON.serialize(
        new Map<String, Object>{
          'reportMetadata' => new Map<String, Object>{
            'folderId' => targetFolderId
          }
        }
      )
    );
    req.setTimeout(30000);
    try {
      HttpResponse res = new Http().send(req);
      if (res.getStatusCode() == 200) {
        MoveResult moved = toResult(reportId, report.Name, 'Moved');
        moved.success = true;
        return moved;
      }
      return toResult(reportId, report.Name, ReportApi.errorMessage(res));
    } catch (CalloutException e) {
      return toResult(
        reportId,
        report.Name,
        'The move call failed: ' + e.getMessage()
      );
    }
  }

  // A result starts as not moved; the success path switches it on.
  private static MoveResult toResult(Id reportId, String name, String message) {
    MoveResult result = new MoveResult();
    result.id = reportId;
    result.name = name;
    result.success = false;
    result.message = message;
    return result;
  }
}
