@IsTest
private class ReportMoveServiceTest {
  private static List<String> bodies = new List<String>();
  private static List<String> methods = new List<String>();

  private static String fakeId(String prefix, Integer n) {
    return prefix + String.valueOf(n).leftPad(12, '0');
  }

  private static Id reportId(Integer n) {
    return Id.valueOf(fakeId('00O', n));
  }

  // Report records cannot be inserted, so build them from JSON.
  private static Report makeReport(Integer n, String folderId) {
    Map<String, Object> fields = new Map<String, Object>{
      'attributes' => new Map<String, Object>{ 'type' => 'Report' },
      'Id' => fakeId('00O', n),
      'Name' => 'Report ' + n,
      'OwnerId' => folderId
    };
    return (Report) System.JSON.deserialize(
      System.JSON.serialize(fields),
      Report.class
    );
  }

  private class MoveMock implements HttpCalloutMock {
    private Integer status;
    private String body;

    MoveMock(Integer status, String body) {
      this.status = status;
      this.body = body;
    }

    /**
     * @description Answers the move request with the response this mock was built with.
     * @param req The request being answered.
     * @return The canned response.
     */
    public HttpResponse respond(HttpRequest req) {
      methods.add(req.getMethod());
      bodies.add(req.getBody());
      if (status == 0) {
        throw new CalloutException('No connection.');
      }
      HttpResponse res = new HttpResponse();
      res.setStatusCode(status);
      res.setBody(body);
      return res;
    }
  }

  private static void mockResponse(Integer status, String body) {
    Test.setMock(HttpCalloutMock.class, new MoveMock(status, body));
  }

  private static String rejection(List<Id> ids, Id folderId) {
    try {
      ReportMoveService.moveReports(ids, folderId);
      return null;
    } catch (ReportMoveService.MoveException e) {
      return e.getMessage();
    }
  }

  @IsTest
  static void badListsAreRejected() {
    Id home = UserInfo.getOrganizationId();
    List<Id> tooMany = new List<Id>();
    for (Integer i = 1; i <= ReportMoveService.MAX_PER_CALL + 1; i++) {
      tooMany.add(reportId(i));
    }
    Assert.areEqual(
      'Choose at least one report to move.',
      rejection(null, home)
    );
    Assert.areEqual(
      'Choose at least one report to move.',
      rejection(new List<Id>(), home)
    );
    Assert.areEqual(
      'Move at most 10 reports at a time.',
      rejection(tooMany, home)
    );
    Assert.areEqual(
      'Only reports can be moved here.',
      rejection(new List<Id>{ Id.valueOf(fakeId('005', 1)) }, home)
    );
  }

  @IsTest
  static void badDestinationsAreRejected() {
    List<Id> ids = new List<Id>{ reportId(1) };
    Assert.areEqual('Choose a destination folder.', rejection(ids, null));
    String notFound = 'That destination folder was not found, or you cannot use it.';
    Assert.areEqual(
      notFound,
      rejection(ids, Id.valueOf(fakeId('005', 1))),
      'Not a folder id'
    );
    Assert.areEqual(
      notFound,
      rejection(ids, Id.valueOf(fakeId('00l', 1))),
      'No such folder'
    );
  }

  @IsTest
  static void movesEachReportWithAPatchNamingTheFolder() {
    Id target = UserInfo.getOrganizationId();
    ReportMoveService.mockVisibleReports = new List<Report>{
      makeReport(1, fakeId('00l', 1)),
      makeReport(2, fakeId('00l', 1))
    };
    mockResponse(200, '{}');

    List<ReportMoveService.MoveResult> results = ReportMoveService.moveReports(
      new List<Id>{ reportId(1), reportId(2), reportId(1) },
      target
    );

    Assert.areEqual(2, results.size(), 'A repeated id is moved once');
    Assert.isTrue(results[0].success);
    Assert.areEqual('Moved', results[0].message);
    Assert.areEqual('Report 1', results[0].name);
    Assert.areEqual(new List<String>{ 'PATCH', 'PATCH' }, methods);
    Assert.isTrue(bodies[0].contains('"folderId":"' + target + '"'));
  }

  @IsTest
  static void aReportAlreadyInTheFolderIsNotTouched() {
    Id target = UserInfo.getOrganizationId();
    ReportMoveService.mockVisibleReports = new List<Report>{
      makeReport(1, target)
    };
    mockResponse(200, '{}');

    ReportMoveService.MoveResult result = ReportMoveService.moveReports(
      new List<Id>{ reportId(1) },
      target
    )[0];

    Assert.isFalse(result.success);
    Assert.areEqual('It is already in that folder.', result.message);
    Assert.isTrue(methods.isEmpty());
  }

  @IsTest
  static void aReportTheUserCannotSeeIsNotTouched() {
    ReportMoveService.mockVisibleReports = new List<Report>();
    mockResponse(200, '{}');

    ReportMoveService.MoveResult result = ReportMoveService.moveReports(
      new List<Id>{ reportId(1) },
      UserInfo.getOrganizationId()
    )[0];

    Assert.isFalse(result.success);
    Assert.isNull(result.name);
    Assert.isTrue(methods.isEmpty());
  }

  @IsTest
  static void aRefusalShowsSalesforcesMessage() {
    ReportMoveService.mockVisibleReports = new List<Report>{
      makeReport(1, fakeId('00l', 1))
    };
    mockResponse(403, '[{"message":"You cannot save to this folder."}]');

    ReportMoveService.MoveResult result = ReportMoveService.moveReports(
      new List<Id>{ reportId(1) },
      UserInfo.getOrganizationId()
    )[0];

    Assert.isFalse(result.success);
    Assert.areEqual('You cannot save to this folder.', result.message);
  }

  @IsTest
  static void aCalloutProblemIsReportedForThatReport() {
    ReportMoveService.mockVisibleReports = new List<Report>{
      makeReport(1, fakeId('00l', 1))
    };
    mockResponse(0, '');

    ReportMoveService.MoveResult result = ReportMoveService.moveReports(
      new List<Id>{ reportId(1) },
      UserInfo.getOrganizationId()
    )[0];

    Assert.areEqual('The move call failed: No connection.', result.message);
  }

  @IsTest
  static void realLookupDoesNotFindAMadeUpReport() {
    mockResponse(200, '{}');
    ReportMoveService.MoveResult result = ReportMoveService.moveReports(
      new List<Id>{ reportId(99) },
      UserInfo.getOrganizationId()
    )[0];
    Assert.isFalse(result.success);
    Assert.isTrue(methods.isEmpty());
  }

  @IsTest
  static void controllerPassesResultsThroughAndExplainsBadInput() {
    ReportMoveService.mockVisibleReports = new List<Report>{
      makeReport(1, fakeId('00l', 1))
    };
    mockResponse(200, '{}');
    Id target = UserInfo.getOrganizationId();

    Assert.isTrue(
      ReportMoveController.moveReports(new List<Id>{ reportId(1) }, target)[0]
        .success
    );
    try {
      ReportMoveController.moveReports(new List<Id>(), target);
      Assert.fail('Expected an AuraHandledException');
    } catch (AuraHandledException e) {
      Assert.areEqual('Choose at least one report to move.', e.getMessage());
    }
  }
}
