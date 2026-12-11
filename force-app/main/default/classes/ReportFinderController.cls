/**
 * @description Entry points for the Find Unused Reports screen. Keeps the screen code thin:
 * all the real work is in ReportFinderService.
 */
public with sharing class ReportFinderController {
  /**
   * @description Finds reports that match the filters.
   * @param filter What to look for: months not run, include never run, inactive creators only, folder.
   * @return The matching reports, and whether the search stopped at the row limit.
   */
  @AuraEnabled
  public static ReportFinderService.Result findReports(
    ReportFinderService.Filter filter
  ) {
    try {
      return ReportFinderService.find(filter);
    } catch (ReportFinderService.FinderException e) {
      throw friendly(e.getMessage());
    }
  }

  /**
   * @description Lists report folders for the folder filter.
   * @return Folder options, with Public Reports first.
   */
  @AuraEnabled(cacheable=true)
  public static List<ReportFinderService.FolderOption> getFolders() {
    return ReportFinderService.listFolders();
  }

  private static AuraHandledException friendly(String message) {
    AuraHandledException ex = new AuraHandledException(message);
    ex.setMessage(message);
    return ex;
  }
}
