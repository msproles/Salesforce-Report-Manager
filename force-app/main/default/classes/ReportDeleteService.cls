/**
 * @description Deletes reports through the Salesforce Analytics REST API, using the Report_Manager_Self
 * named credential. Apex cannot delete reports with DML, so the call goes back into this org over the API.
 *
 * The screen sends reports in small batches and shows progress. One failed report never stops the others.
 */
public with sharing class ReportDeleteService {
  /** @description The most reports one call will delete. Keeps each call well under the callout limit. */
  public static final Integer MAX_PER_CALL = 25;
  /** @description The base address for report deletes. The report id is added to the end. */
  public static final String ENDPOINT = 'callout:Report_Manager_Self/services/data/v68.0/analytics/reports/';

  /** @description Test hook: when set, these are treated as the reports the user can see. */
  @TestVisible
  private static List<Report> mockVisibleReports;

  /** @description Thrown when the request itself is not valid. The message is safe to show. */
  public class DeleteException extends Exception {
  }

  /** @description What happened to one report. */
  public class DeleteResult {
    /** @description The report id. */
    @AuraEnabled
    public Id id;
    /** @description The report name, if the user could see it. */
    @AuraEnabled
    public String name;
    /** @description True if the report was deleted. */
    @AuraEnabled
    public Boolean success;
    /** @description What happened, in plain words. */
    @AuraEnabled
    public String message;
  }

  /**
   * @description Deletes the given reports, one by one, and reports what happened to each.
   * @param reportIds The reports to delete. At most MAX_PER_CALL.
   * @return One result per report, in the order given. Repeated ids are only deleted once.
   * @throws DeleteException if the list is empty, too long, or has an id that is not a report.
   */
  public static List<DeleteResult> deleteReports(List<Id> reportIds) {
    List<Id> ids = validate(reportIds);
    Map<Id, String> visible = visibleReports(ids);
    List<DeleteResult> results = new List<DeleteResult>();
    for (Id reportId : ids) {
      if (visible.containsKey(reportId)) {
        results.add(deleteOne(reportId, visible.get(reportId)));
      } else {
        results.add(
          failure(
            reportId,
            null,
            'This report was not found, or you do not have access to it.'
          )
        );
      }
    }
    return results;
  }

  private static List<Id> validate(List<Id> reportIds) {
    if (reportIds == null || reportIds.isEmpty()) {
      throw new DeleteException('Choose at least one report to delete.');
    }
    if (reportIds.size() > MAX_PER_CALL) {
      throw new DeleteException(
        'Delete at most ' + MAX_PER_CALL + ' reports at a time.'
      );
    }
    List<Id> unique = ReportApi.uniqueReportIds(reportIds);
    if (unique == null) {
      throw new DeleteException('Only reports can be deleted here.');
    }
    return unique;
  }

  // Only reports the current user can see are deleted, even though the callout itself runs as the
  // credential's user.
  private static Map<Id, String> visibleReports(List<Id> ids) {
    List<Report> reports = mockVisibleReports;
    if (reports == null) {
      reports = [SELECT Id, Name FROM Report WHERE Id IN :ids WITH USER_MODE];
    }
    Map<Id, String> names = new Map<Id, String>();
    for (Report r : reports) {
      names.put(r.Id, r.Name);
    }
    return names;
  }

  private static DeleteResult deleteOne(Id reportId, String name) {
    HttpRequest req = new HttpRequest();
    req.setEndpoint(ENDPOINT + reportId);
    req.setMethod('DELETE');
    req.setTimeout(30000);
    try {
      HttpResponse res = new Http().send(req);
      if (res.getStatusCode() == 204 || res.getStatusCode() == 200) {
        return success(reportId, name);
      }
      return failure(reportId, name, ReportApi.errorMessage(res));
    } catch (CalloutException e) {
      return failure(
        reportId,
        name,
        'The delete call failed: ' + e.getMessage()
      );
    }
  }

  private static DeleteResult success(Id reportId, String name) {
    DeleteResult result = new DeleteResult();
    result.id = reportId;
    result.name = name;
    result.success = true;
    result.message = 'Deleted';
    return result;
  }

  private static DeleteResult failure(
    Id reportId,
    String name,
    String message
  ) {
    DeleteResult result = new DeleteResult();
    result.id = reportId;
    result.name = name;
    result.success = false;
    result.message = message;
    return result;
  }
}
