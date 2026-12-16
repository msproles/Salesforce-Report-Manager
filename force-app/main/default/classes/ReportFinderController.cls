/**
 * @description Entry points for the Find Unused Reports screen. Keeps the screen code thin:
 * all the real work is in ReportFinderService.
 */
public with sharing class ReportFinderController {
  /**
   * @description Finds reports that match the filters.
   * @param filterJson JSON text of the filters: months not run, include never run, inactive creators only, folder.
   * Text is used because the fields of an object sent by a screen did not arrive.
   * @return The matching reports, and whether the search stopped at the row limit.
   */
  @AuraEnabled
  public static ReportFinderService.Result findReports(String filterJson) {
    try {
      ReportFinderService.Filter filter = String.isBlank(filterJson)
        ? null
        : (ReportFinderService.Filter) JSON.deserialize(
            filterJson,
            ReportFinderService.Filter.class
          );
      return ReportFinderService.find(filter);
    } catch (ReportFinderService.FinderException e) {
      throw friendly(e.getMessage());
    } catch (JSONException e) {
      throw friendly('The search could not be read.');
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
