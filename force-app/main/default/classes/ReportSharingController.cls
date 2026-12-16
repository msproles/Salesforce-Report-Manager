/**
 * @description Entry points for the Folder Sharing screen.
 */
public with sharing class ReportSharingController {
  /**
   * @description Lists report folders whose sharing can be changed.
   * @return Every named report folder. Public Reports is left out, because it has no sharing.
   */
  @AuraEnabled(cacheable=true)
  public static List<ReportFinderService.FolderOption> getFolders() {
    List<ReportFinderService.FolderOption> options = ReportFinderService.listFolders();
    options.remove(0);
    return options;
  }

  /**
   * @description Finds users, roles or groups by name.
   * @param shareType user, role, roleAndSubordinates or group.
   * @param searchTerm Part of the name.
   * @return Up to 20 matches.
   */
  @AuraEnabled
  public static List<ReportSharingService.Recipient> findRecipients(
    String shareType,
    String searchTerm
  ) {
    try {
      return ReportSharingService.findRecipients(shareType, searchTerm);
    } catch (ReportSharingService.SharingException e) {
      throw friendly(e.getMessage());
    }
  }

  /**
   * @description Reads the current shares of a batch of folders.
   * @param folderIds At most 10 folders.
   * @return One entry per folder.
   */
  @AuraEnabled
  public static List<ReportSharingService.FolderShares> getSharing(
    List<Id> folderIds
  ) {
    try {
      return ReportSharingService.getSharing(folderIds);
    } catch (ReportSharingService.SharingException e) {
      throw friendly(e.getMessage());
    }
  }

  /**
   * @description Changes one recipient's access on a batch of folders.
   * @param folderIds At most 10 folders.
   * @param changeJson JSON text of what to change.
   * @return One result per folder.
   */
  @AuraEnabled
  public static List<ReportSharingService.ChangeResult> changeSharing(
    List<Id> folderIds,
    String changeJson
  ) {
    try {
      ReportSharingService.ChangeRequest change = String.isBlank(changeJson)
        ? null
        : (ReportSharingService.ChangeRequest) JSON.deserialize(
            changeJson,
            ReportSharingService.ChangeRequest.class
          );
      return ReportSharingService.changeSharing(folderIds, change);
    } catch (ReportSharingService.SharingException e) {
      throw friendly(e.getMessage());
    } catch (JSONException e) {
      throw friendly('The change could not be read.');
    }
  }

  private static AuraHandledException friendly(String message) {
    AuraHandledException ex = new AuraHandledException(message);
    ex.setMessage(message);
    return ex;
  }
}
