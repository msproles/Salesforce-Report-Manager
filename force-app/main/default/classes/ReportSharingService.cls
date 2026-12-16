/**
 * @description Reads and changes who a report folder is shared with, through the folder share calls of the
 * REST API. A folder's "Public" setting is separate and is not touched here.
 */
public with sharing class ReportSharingService {
  /** @description The most folders one call will handle. Each folder needs up to two callouts. */
  public static final Integer MAX_PER_CALL = 10;
  /** @description The base address for folder calls. */
  public static final String BASE = 'callout:Report_Manager_Self/services/data/v68.0/folders/';
  /** @description Result status: the sharing was changed. */
  public static final String CHANGED = 'Changed';
  /** @description Result status: nothing needed changing. */
  public static final String SKIPPED = 'Skipped';
  /** @description Result status: the change did not happen. */
  public static final String FAILED = 'Failed';

  private static final String NOT_FOUND = 'This folder was not found, or you do not have access to it.';
  private static final Set<String> LEVELS = new Set<String>{
    'view',
    'edit',
    'manage'
  };
  private static final Map<String, Schema.SObjectType> RECIPIENT_TYPES = new Map<String, Schema.SObjectType>{
    'user' => Schema.User.SObjectType,
    'role' => Schema.UserRole.SObjectType,
    'roleAndSubordinates' => Schema.UserRole.SObjectType,
    'group' => Schema.Group.SObjectType
  };

  /** @description Test hook: when set, these are treated as the folders the user can see. */
  @TestVisible
  private static List<Folder> mockFolders;

  /** @description Thrown when something is not valid or a call is refused. The message is safe to show. */
  public class SharingException extends Exception {
  }

  /** @description One share on a folder. */
  public class Share {
    /** @description The id of the share itself. */
    @AuraEnabled
    public String shareId;
    /** @description user, role, roleAndSubordinates or group. */
    @AuraEnabled
    public String shareType;
    /** @description The id of the user, role or group. */
    @AuraEnabled
    public String sharedWithId;
    /** @description The name of the user, role or group. */
    @AuraEnabled
    public String sharedWithName;
    /** @description view, edit or manage. */
    @AuraEnabled
    public String accessType;
  }

  /** @description The shares on one folder, or why they could not be read. */
  public class FolderShares {
    /** @description The folder id. */
    @AuraEnabled
    public Id folderId;
    /** @description Its shares. */
    @AuraEnabled
    public List<Share> shares = new List<Share>();
    /** @description Set when the shares could not be read. */
    @AuraEnabled
    public String errorMessage;
  }

  /**
   * @description The change the admin asked for. Only text and true/false fields: the folder ids travel as
   * their own parameter, because a list of ids nested in an object does not reliably arrive from a screen.
   */
  public class ChangeRequest {
    /** @description True to remove the share, false to give or change it. */
    @AuraEnabled
    public Boolean removing;
    /** @description user, role, roleAndSubordinates or group. */
    @AuraEnabled
    public String shareType;
    /** @description The id of the user, role or group. */
    @AuraEnabled
    public String recipientId;
    /** @description view, edit or manage. Not used when removing. */
    @AuraEnabled
    public String accessType;
  }

  /** @description What happened to one folder. */
  public class ChangeResult {
    /** @description The folder id. */
    @AuraEnabled
    public Id folderId;
    /** @description Changed, Skipped or Failed. */
    @AuraEnabled
    public String status;
    /** @description What happened, in plain words. */
    @AuraEnabled
    public String message;
  }

  /** @description A user, role or group that can be picked. */
  public class Recipient {
    /** @description Its id. */
    @AuraEnabled
    public String value;
    /** @description Its name. */
    @AuraEnabled
    public String label;
  }

  /**
   * @description Finds users, roles or groups by name. Salesforce's own recipient search only returns
   * groups, so this searches the records directly.
   * @param shareType user, role, roleAndSubordinates or group.
   * @param searchTerm Part of the name, at least two characters.
   * @return Up to 20 matches.
   */
  public static List<Recipient> findRecipients(
    String shareType,
    String searchTerm
  ) {
    checkShareType(shareType);
    if (String.isBlank(searchTerm) || searchTerm.trim().length() < 2) {
      return new List<Recipient>();
    }
    String pattern = '%' + searchTerm.trim() + '%';
    List<Recipient> found = new List<Recipient>();
    for (SObject record : queryRecipients(shareType, pattern)) {
      Recipient r = new Recipient();
      r.value = record.Id;
      r.label = (String) record.get('Name');
      found.add(r);
    }
    return found;
  }

  /**
   * @description Reads the current shares of each folder.
   * @param folderIds The folders, at most MAX_PER_CALL.
   * @return One entry per folder, in order.
   */
  public static List<FolderShares> getSharing(List<Id> folderIds) {
    checkFolderList(folderIds);
    Set<Id> visible = visibleFolders(folderIds);
    List<FolderShares> all = new List<FolderShares>();
    for (Id folderId : folderIds) {
      all.add(readOne(folderId, visible.contains(folderId)));
    }
    return all;
  }

  /**
   * @description Gives, changes or removes one recipient's access on each folder.
   * @param folderIds The folders, at most MAX_PER_CALL.
   * @param request What to change.
   * @return One result per folder, in order.
   */
  public static List<ChangeResult> changeSharing(
    List<Id> folderIds,
    ChangeRequest request
  ) {
    checkFolderList(folderIds);
    checkRequest(request);
    Set<Id> visible = visibleFolders(folderIds);
    List<ChangeResult> results = new List<ChangeResult>();
    for (Id folderId : folderIds) {
      results.add(
        visible.contains(folderId)
          ? changeOne(folderId, request)
          : toResult(folderId, FAILED, NOT_FOUND)
      );
    }
    return results;
  }

  private static List<SObject> queryRecipients(
    String shareType,
    String pattern
  ) {
    if (shareType == 'user') {
      return [
        SELECT Id, Name
        FROM User
        WHERE IsActive = TRUE AND Name LIKE :pattern
        WITH USER_MODE
        ORDER BY Name
        LIMIT 20
      ];
    }
    if (shareType == 'group') {
      return [
        SELECT Id, Name
        FROM Group
        WHERE Type = 'Regular' AND Name LIKE :pattern
        WITH USER_MODE
        ORDER BY Name
        LIMIT 20
      ];
    }
    return [
      SELECT Id, Name
      FROM UserRole
      WHERE PortalType = 'None' AND Name LIKE :pattern
      WITH USER_MODE
      ORDER BY Name
      LIMIT 20
    ];
  }

  private static void checkShareType(String shareType) {
    if (!RECIPIENT_TYPES.containsKey(shareType)) {
      throw new SharingException(
        'Choose who to share with: a user, role or public group.'
      );
    }
  }

  private static void checkFolderList(List<Id> folderIds) {
    if (folderIds == null || folderIds.isEmpty()) {
      throw new SharingException('Choose at least one folder.');
    }
    if (folderIds.size() > MAX_PER_CALL) {
      throw new SharingException(
        'Handle at most ' + MAX_PER_CALL + ' folders at a time.'
      );
    }
  }

  private static void checkRequest(ChangeRequest request) {
    if (request == null) {
      throw new SharingException('Nothing was asked for.');
    }
    checkShareType(request.shareType);
    checkRecipient(request);
    if (request.removing != true && !LEVELS.contains(request.accessType)) {
      throw new SharingException('Choose View, Edit or Manage.');
    }
  }

  // Checks the id is the right kind, and writes it in the 18 character form the shares use.
  private static void checkRecipient(ChangeRequest request) {
    Id recipient;
    try {
      recipient = request.recipientId;
    } catch (StringException e) {
      throw new SharingException('Choose a name from the list.');
    }
    if (
      recipient == null ||
      recipient.getSobjectType() != RECIPIENT_TYPES.get(request.shareType)
    ) {
      throw new SharingException('Choose a name from the list.');
    }
    request.recipientId = recipient;
  }

  // Only report folders the current user can see are read or changed.
  private static Set<Id> visibleFolders(List<Id> folderIds) {
    List<Folder> folders = mockFolders;
    if (folders == null) {
      folders = [
        SELECT Id
        FROM Folder
        WHERE Id IN :folderIds AND Type = 'Report'
        WITH USER_MODE
      ];
    }
    return new Map<Id, Folder>(folders).keySet();
  }

  private static FolderShares readOne(Id folderId, Boolean visible) {
    FolderShares entry = new FolderShares();
    entry.folderId = folderId;
    if (!visible) {
      entry.errorMessage = NOT_FOUND;
      return entry;
    }
    try {
      entry.shares = listShares(folderId);
    } catch (SharingException e) {
      entry.errorMessage = e.getMessage();
    } catch (CalloutException e) {
      entry.errorMessage = 'The call failed: ' + e.getMessage();
    }
    return entry;
  }

  private static ChangeResult changeOne(Id folderId, ChangeRequest request) {
    try {
      Share existing = findShare(listShares(folderId), request);
      return request.removing == true
        ? remove(folderId, existing)
        : give(folderId, existing, request);
    } catch (SharingException e) {
      return toResult(folderId, FAILED, e.getMessage());
    } catch (CalloutException e) {
      return toResult(folderId, FAILED, 'The call failed: ' + e.getMessage());
    }
  }

  private static ChangeResult remove(Id folderId, Share existing) {
    if (existing == null) {
      return toResult(folderId, SKIPPED, 'Not shared with them');
    }
    send(request('DELETE', folderId + '/shares/' + existing.shareId), 204);
    return toResult(folderId, CHANGED, 'Share removed');
  }

  private static ChangeResult give(
    Id folderId,
    Share existing,
    ChangeRequest change
  ) {
    Map<String, Object> body = new Map<String, Object>{
      'accessType' => change.accessType,
      'shareType' => change.shareType,
      'shareWithId' => change.recipientId
    };
    if (existing == null) {
      HttpRequest add = request('POST', folderId + '/shares');
      add.setBody(
        JSON.serialize(
          new Map<String, Object>{ 'shares' => new List<Object>{ body } }
        )
      );
      send(add, 201);
      return toResult(folderId, CHANGED, 'Share added');
    }
    if (existing.accessType == change.accessType) {
      return toResult(folderId, SKIPPED, 'Already ' + change.accessType);
    }
    HttpRequest patch = request(
      'PATCH',
      folderId + '/shares/' + existing.shareId
    );
    patch.setBody(JSON.serialize(body));
    send(patch, 200);
    return toResult(
      folderId,
      CHANGED,
      'Level changed from ' + existing.accessType + ' to ' + change.accessType
    );
  }

  private static List<Share> listShares(Id folderId) {
    HttpResponse res = send(request('GET', folderId + '/shares'), 200);
    Map<String, Object> body = (Map<String, Object>) JSON.deserializeUntyped(
      res.getBody()
    );
    List<Share> shares = new List<Share>();
    for (Object item : (List<Object>) body.get('shares')) {
      shares.add(toShare((Map<String, Object>) item));
    }
    return shares;
  }

  private static Share toShare(Map<String, Object> fields) {
    Share share = new Share();
    share.shareId = (String) fields.get('shareId');
    String type = String.valueOf(fields.get('shareType')).toLowerCase();
    // Salesforce stores "roleAndSubordinates" under a longer name.
    share.shareType = type.startsWith('roleandsubordinates')
      ? 'roleAndSubordinates'
      : type;
    share.sharedWithId = (String) fields.get('sharedWithId');
    share.sharedWithName = (String) fields.get('sharedWithLabel');
    share.accessType = String.valueOf(fields.get('accessType')).toLowerCase();
    return share;
  }

  // A role and "role and subordinates" are separate shares, so the type has to match too.
  private static Share findShare(List<Share> shares, ChangeRequest change) {
    for (Share share : shares) {
      if (
        share.sharedWithId == change.recipientId &&
        share.shareType == change.shareType
      ) {
        return share;
      }
    }
    return null;
  }

  private static HttpRequest request(String method, String path) {
    HttpRequest req = new HttpRequest();
    req.setEndpoint(BASE + path);
    req.setMethod(method);
    req.setHeader('Content-Type', 'application/json');
    req.setTimeout(30000);
    return req;
  }

  private static HttpResponse send(HttpRequest req, Integer expected) {
    HttpResponse res = new Http().send(req);
    if (res.getStatusCode() != expected) {
      throw new SharingException(ReportApi.errorMessage(res));
    }
    return res;
  }

  private static ChangeResult toResult(
    Id folderId,
    String status,
    String message
  ) {
    ChangeResult result = new ChangeResult();
    result.folderId = folderId;
    result.status = status;
    result.message = message;
    return result;
  }
}
