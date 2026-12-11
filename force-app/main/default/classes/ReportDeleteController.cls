/**
 * @description Entry point for the delete flow on the Find Unused Reports screen. The screen sends reports in
 * small batches so it can show progress and let the admin stop between batches.
 */
public with sharing class ReportDeleteController {
  /**
   * @description Deletes a batch of reports.
   * @param reportIds The reports to delete. At most 25 per call.
   * @return One result per report: deleted, or why it was not.
   */
  @AuraEnabled
  public static List<ReportDeleteService.DeleteResult> deleteReports(
    List<Id> reportIds
  ) {
    try {
      return ReportDeleteService.deleteReports(reportIds);
    } catch (ReportDeleteService.DeleteException e) {
      AuraHandledException ex = new AuraHandledException(e.getMessage());
      ex.setMessage(e.getMessage());
      throw ex;
    }
  }
}
