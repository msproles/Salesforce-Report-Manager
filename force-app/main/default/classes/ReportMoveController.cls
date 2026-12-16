/**
 * @description Entry point for the Move Reports screen. The screen sends reports in small batches so it can
 * show progress and let the admin stop between batches.
 */
public with sharing class ReportMoveController {
  /**
   * @description Moves a batch of reports to a folder.
   * @param reportIds The reports to move. At most 10 per call.
   * @param targetFolderId The destination folder, or the org id for Public Reports.
   * @return One result per report: moved, or why it was not.
   */
  @AuraEnabled
  public static List<ReportMoveService.MoveResult> moveReports(
    List<Id> reportIds,
    Id targetFolderId
  ) {
    try {
      return ReportMoveService.moveReports(reportIds, targetFolderId);
    } catch (ReportMoveService.MoveException e) {
      AuraHandledException ex = new AuraHandledException(e.getMessage());
      ex.setMessage(e.getMessage());
      throw ex;
    }
  }
}
