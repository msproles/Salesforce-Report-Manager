@IsTest
private class ReportSharingServiceTest {
  private static List<String> calls = new List<String>();
  private static List<String> bodies = new List<String>();

  private static String fakeId(String prefix, Integer n) {
    return prefix + String.valueOf(n).leftPad(12, '0');
  }

  private static Id folderId(Integer n) {
    return Id.valueOf(fakeId('00l', n));
  }

  private static Id groupId() {
    return Id.valueOf(fakeId('00G', 1));
  }

  private static void visible(Integer howMany) {
    List<Folder> folders = new List<Folder>();
    for (Integer i = 1; i <= howMany; i++) {
      Map<String, Object> fields = new Map<String, Object>{
        'attributes' => new Map<String, Object>{ 'type' => 'Folder' },
        'Id' => folderId(i)
      };
      folders.add(
        (Folder) System.JSON.deserialize(
          System.JSON.serialize(fields),
          Folder.class
        )
      );
    }
    ReportSharingService.mockFolders = folders;
  }

  private static Map<String, Object> share(String type, String level) {
    return new Map<String, Object>{
      'shareId' => '0AF000000000001AAA',
      'shareType' => type,
      'sharedWithId' => groupId(),
      'sharedWithLabel' => 'Sales Managers',
      'accessType' => level
    };
  }

  // Answers the list call with the given shares, and every write with its success status.
  private class ShareMock implements HttpCalloutMock {
    private List<Object> shares;
    private Integer writeStatus;

    ShareMock(List<Object> shares, Integer writeStatus) {
      this.shares = shares;
      this.writeStatus = writeStatus;
    }

    /**
     * @description Answers a folder share call.
     * @param req The request being answered.
     * @return The canned response.
     */
    public HttpResponse respond(HttpRequest req) {
      calls.add(req.getMethod());
      bodies.add(req.getBody());
      if (writeStatus == 0) {
        throw new CalloutException('No connection.');
      }
      HttpResponse res = new HttpResponse();
      if (req.getMethod() == 'GET') {
        res.setStatusCode(writeStatus == 403 ? 403 : 200);
        res.setBody(
          System.JSON.serialize(new Map<String, Object>{ 'shares' => shares })
        );
      } else {
        Map<String, Integer> ok = new Map<String, Integer>{
          'POST' => 201,
          'PATCH' => 200,
          'DELETE' => 204
        };
        res.setStatusCode(
          writeStatus == 1 ? ok.get(req.getMethod()) : writeStatus
        );
        res.setBody('[{"message":"You cannot manage this folder."}]');
      }
      return res;
    }
  }

  // 1 means every write succeeds; 0 means the callout throws.
  private static void mock(List<Object> shares, Integer writeStatus) {
    Test.setMock(HttpCalloutMock.class, new ShareMock(shares, writeStatus));
  }

  private static ReportSharingService.ChangeRequest change(
    Boolean removing,
    String level
  ) {
    ReportSharingService.ChangeRequest request = new ReportSharingService.ChangeRequest();
    request.removing = removing;
    request.shareType = 'group';
    request.recipientId = groupId();
    request.accessType = level;
    return request;
  }

  private static ReportSharingService.ChangeResult run(
    ReportSharingService.ChangeRequest request
  ) {
    return ReportSharingService.changeSharing(oneFolder(), request)[0];
  }

  private static List<Id> oneFolder() {
    return new List<Id>{ folderId(1) };
  }

  private static String rejection(ReportSharingService.ChangeRequest request) {
    return rejection(oneFolder(), request);
  }

  private static String rejection(
    List<Id> folderIds,
    ReportSharingService.ChangeRequest request
  ) {
    try {
      ReportSharingService.changeSharing(folderIds, request);
      return null;
    } catch (ReportSharingService.SharingException e) {
      return e.getMessage();
    }
  }

  @IsTest
  static void addsAShareWhenThereIsNone() {
    visible(1);
    mock(new List<Object>(), 1);
    ReportSharingService.ChangeResult result = run(change(false, 'edit'));
    Assert.areEqual('Changed', result.status);
    Assert.areEqual('Share added', result.message);
    Assert.areEqual(new List<String>{ 'GET', 'POST' }, calls);
    Assert.isTrue(bodies[1].contains('"shareWithId"'));
  }

  @IsTest
  static void changesTheLevelWithAPatch() {
    visible(1);
    mock(new List<Object>{ share('group', 'view') }, 1);
    ReportSharingService.ChangeResult result = run(change(false, 'manage'));
    Assert.areEqual('Level changed from view to manage', result.message);
    Assert.areEqual(new List<String>{ 'GET', 'PATCH' }, calls);
  }

  @IsTest
  static void skipsWhenTheLevelIsAlreadyRight() {
    visible(1);
    mock(new List<Object>{ share('group', 'edit') }, 1);
    ReportSharingService.ChangeResult result = run(change(false, 'edit'));
    Assert.areEqual('Skipped', result.status);
    Assert.areEqual(new List<String>{ 'GET' }, calls);
  }

  @IsTest
  static void removesAShare() {
    visible(1);
    mock(new List<Object>{ share('group', 'view') }, 1);
    ReportSharingService.ChangeResult result = run(change(true, null));
    Assert.areEqual('Share removed', result.message);
    Assert.areEqual(new List<String>{ 'GET', 'DELETE' }, calls);
  }

  @IsTest
  static void removingWhatIsNotThereIsSkipped() {
    visible(1);
    mock(new List<Object>(), 1);
    Assert.areEqual('Not shared with them', run(change(true, null)).message);
  }

  @IsTest
  static void aRoleShareIsNotTheSameAsRoleAndSubordinates() {
    visible(1);
    Map<String, Object> existing = share('roleandsubordinatesinternal', 'view');
    Id roleId = Id.valueOf(fakeId('00E', 1));
    existing.put('sharedWithId', roleId);
    mock(new List<Object>{ existing }, 1);

    ReportSharingService.ChangeRequest request = change(true, null);
    request.shareType = 'role';
    request.recipientId = String.valueOf(roleId);
    Assert.areEqual('Skipped', run(request).status);

    request.shareType = 'roleAndSubordinates';
    Assert.areEqual('Changed', run(request).status);
  }

  @IsTest
  static void refusalsAndFailuresAreReportedPerFolder() {
    visible(1);
    mock(new List<Object>(), 400);
    Assert.areEqual(
      'You cannot manage this folder.',
      run(change(false, 'view')).message
    );

    mock(new List<Object>(), 403);
    Assert.areEqual(
      'Salesforce returned status 403.',
      run(change(false, 'view')).message
    );

    mock(new List<Object>(), 0);
    Assert.areEqual(
      'The call failed: No connection.',
      run(change(false, 'view')).message
    );
  }

  @IsTest
  static void aFolderTheUserCannotSeeIsNotCalled() {
    visible(0);
    mock(new List<Object>(), 1);
    Assert.areEqual('Failed', run(change(false, 'view')).status);
    Assert.isNotNull(
      ReportSharingService.getSharing(new List<Id>{ folderId(1) })[0]
        .errorMessage
    );
    Assert.isTrue(calls.isEmpty());
  }

  @IsTest
  static void badRequestsAreRejected() {
    Assert.areEqual('Nothing was asked for.', rejection(null));

    ReportSharingService.ChangeRequest request = change(false, 'view');
    List<Id> ids = new List<Id>();
    Assert.areEqual('Choose at least one folder.', rejection(ids, request));

    for (Integer i = 1; i <= ReportSharingService.MAX_PER_CALL + 1; i++) {
      ids.add(folderId(i));
    }
    Assert.areEqual(
      'Handle at most 10 folders at a time.',
      rejection(ids, request)
    );

    request.recipientId = 'not-an-id';
    Assert.areEqual('Choose a name from the list.', rejection(request));

    request = change(false, 'view');
    request.shareType = 'everyone';
    Assert.areEqual(
      'Choose who to share with: a user, role or public group.',
      rejection(request)
    );

    request = change(false, 'view');
    request.shareType = 'user';
    Assert.areEqual(
      'Choose a name from the list.',
      rejection(request),
      'A group id is not a user'
    );

    Assert.areEqual(
      'Choose View, Edit or Manage.',
      rejection(change(false, 'owner'))
    );
  }

  @IsTest
  static void readsSharesInPlainForm() {
    visible(1);
    mock(new List<Object>{ share('Group', 'View') }, 1);
    ReportSharingService.Share found = ReportSharingService.getSharing(
        new List<Id>{ folderId(1) }
      )[0]
      .shares[0];
    Assert.areEqual('group', found.shareType);
    Assert.areEqual('view', found.accessType);
    Assert.areEqual('Sales Managers', found.sharedWithName);
  }

  @IsTest
  static void unreadableSharesSayWhy() {
    visible(1);
    mock(new List<Object>(), 403);
    Assert.areEqual(
      'Salesforce returned status 403.',
      ReportSharingService.getSharing(new List<Id>{ folderId(1) })[0]
        .errorMessage
    );
    mock(new List<Object>(), 0);
    Assert.areEqual(
      'The call failed: No connection.',
      ReportSharingService.getSharing(new List<Id>{ folderId(1) })[0]
        .errorMessage
    );
  }

  @IsTest
  static void realFolderCheckRunsWithoutAMock() {
    mock(new List<Object>(), 1);
    Assert.areEqual(
      'Failed',
      run(change(false, 'view')).status,
      'A made-up folder is not found'
    );
  }

  @IsTest
  static void findsGroupsRolesAndUsersByName() {
    insert new Group(Name = 'Zebra Test Group', Type = 'Regular');
    System.runAs(new User(Id = UserInfo.getUserId())) {
      insert new UserRole(Name = 'Zebra Test Role');
    }
    Assert.areEqual(
      'Zebra Test Group',
      ReportSharingService.findRecipients('group', 'Zebra')[0].label
    );
    Assert.areEqual(
      'Zebra Test Role',
      ReportSharingService.findRecipients('role', 'Zebra')[0].label
    );
    Assert.areEqual(
      1,
      ReportSharingService.findRecipients('roleAndSubordinates', 'Zebra').size()
    );
    Assert.isFalse(
      ReportSharingService.findRecipients('user', UserInfo.getLastName())
        .isEmpty()
    );
    Assert.isTrue(
      ReportSharingService.findRecipients('user', 'a').isEmpty(),
      'One letter is too short'
    );
    Assert.isTrue(ReportSharingService.findRecipients('user', null).isEmpty());
  }

  @IsTest
  static void controllerPassesThroughAndExplainsBadInput() {
    visible(1);
    mock(new List<Object>(), 1);
    Assert.areEqual(
      'Changed',
      ReportSharingController.changeSharing(
          oneFolder(),
          JSON.serialize(change(false, 'view'))
        )[0]
        .status
    );
    Assert.areEqual(
      1,
      ReportSharingController.getSharing(new List<Id>{ folderId(1) }).size()
    );
    Assert.isTrue(
      ReportSharingController.findRecipients('group', 'a').isEmpty()
    );
    for (
      ReportFinderService.FolderOption option : ReportSharingController.getFolders()
    ) {
      Assert.areNotEqual(
        (String) UserInfo.getOrganizationId(),
        option.value,
        'Public Reports is left out'
      );
    }

    List<String> messages = new List<String>();
    try {
      ReportSharingController.changeSharing(oneFolder(), '{oops');
    } catch (AuraHandledException e) {
      Assert.areEqual('The change could not be read.', e.getMessage());
    }
    try {
      ReportSharingController.changeSharing(oneFolder(), null);
    } catch (AuraHandledException e) {
      messages.add(e.getMessage());
    }
    try {
      ReportSharingController.getSharing(null);
    } catch (AuraHandledException e) {
      messages.add(e.getMessage());
    }
    try {
      ReportSharingController.findRecipients('nobody', 'ab');
    } catch (AuraHandledException e) {
      messages.add(e.getMessage());
    }
    Assert.areEqual(3, messages.size());
  }
}
