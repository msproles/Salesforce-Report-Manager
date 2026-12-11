@IsTest
private class ReportDeleteServiceTest {
  private static Integer calls = 0;
  private static List<String> endpoints = new List<String>();
  private static List<String> methods = new List<String>();

  private static String fakeId(String prefix, Integer n) {
    return prefix + String.valueOf(n).leftPad(12, '0');
  }

  // Report records cannot be inserted, so build them from JSON.
  private static Report makeReport(Integer n, String name) {
    Map<String, Object> fields = new Map<String, Object>{
      'attributes' => new Map<String, Object>{ 'type' => 'Report' },
      'Id' => fakeId('00O', n),
      'Name' => name
    };
    return (Report) System.JSON.deserialize(
      System.JSON.serialize(fields),
      Report.class
    );
  }

  // Stands in for Salesforce's answer, and records what was asked.
  private class DeleteMock implements HttpCalloutMock {
    private Integer status;
    private String body;
    private Boolean throwError;

    DeleteMock(Integer status, String body, Boolean throwError) {
      this.status = status;
      this.body = body;
      this.throwError = throwError;
    }

    /**
     * @description Answers the delete request with the response this mock was built with.
     * @param req The request being answered.
     * @return The canned response.
     */
    public HttpResponse respond(HttpRequest req) {
      calls++;
      endpoints.add(req.getEndpoint());
      methods.add(req.getMethod());
      if (throwError) {
        throw new CalloutException('We could not access the credential.');
      }
      HttpResponse res = new HttpResponse();
      res.setStatusCode(status);
      res.setBody(body);
      return res;
    }
  }

  private static void mockResponse(Integer status, String body) {
    Test.setMock(HttpCalloutMock.class, new DeleteMock(status, body, false));
  }

  @IsTest
  static void emptyListIsRejected() {
    try {
      ReportDeleteService.deleteReports(new List<Id>());
      Assert.fail('Expected a DeleteException');
    } catch (ReportDeleteService.DeleteException e) {
      Assert.areEqual('Choose at least one report to delete.', e.getMessage());
    }
  }

  @IsTest
  static void nullListIsRejected() {
    try {
      ReportDeleteService.deleteReports(null);
      Assert.fail('Expected a DeleteException');
    } catch (ReportDeleteService.DeleteException e) {
      Assert.areEqual('Choose at least one report to delete.', e.getMessage());
    }
  }

  @IsTest
  static void tooManyReportsAreRejected() {
    List<Id> ids = new List<Id>();
    for (Integer i = 1; i <= ReportDeleteService.MAX_PER_CALL + 1; i++) {
      ids.add(Id.valueOf(fakeId('00O', i)));
    }
    try {
      ReportDeleteService.deleteReports(ids);
      Assert.fail('Expected a DeleteException');
    } catch (ReportDeleteService.DeleteException e) {
      Assert.areEqual('Delete at most 25 reports at a time.', e.getMessage());
    }
  }

  @IsTest
  static void idsThatAreNotReportsAreRejected() {
    try {
      ReportDeleteService.deleteReports(
        new List<Id>{ Id.valueOf(fakeId('005', 1)) }
      );
      Assert.fail('Expected a DeleteException');
    } catch (ReportDeleteService.DeleteException e) {
      Assert.areEqual('Only reports can be deleted here.', e.getMessage());
    }
  }

  @IsTest
  static void nullIdInTheListIsRejected() {
    try {
      ReportDeleteService.deleteReports(new List<Id>{ null });
      Assert.fail('Expected a DeleteException');
    } catch (ReportDeleteService.DeleteException e) {
      Assert.areEqual('Only reports can be deleted here.', e.getMessage());
    }
  }

  @IsTest
  static void deletesEachReportWithADeleteRequest() {
    ReportDeleteService.mockVisibleReports = new List<Report>{
      makeReport(1, 'Old Pipeline'),
      makeReport(2, 'Copy of Pipeline')
    };
    mockResponse(204, '');

    List<ReportDeleteService.DeleteResult> results = ReportDeleteService.deleteReports(
      new List<Id>{ Id.valueOf(fakeId('00O', 1)), Id.valueOf(fakeId('00O', 2)) }
    );

    Assert.areEqual(2, results.size());
    Assert.isTrue(results[0].success);
    Assert.areEqual('Old Pipeline', results[0].name);
    Assert.areEqual('Deleted', results[0].message);
    Assert.isTrue(results[1].success);
    Assert.areEqual(2, calls);
    Assert.areEqual('DELETE', methods[0]);
    // Apex writes ids in their 18 character form.
    Assert.areEqual(
      ReportDeleteService.ENDPOINT + Id.valueOf(fakeId('00O', 1)),
      endpoints[0]
    );
  }

  @IsTest
  static void repeatedIdsAreOnlyDeletedOnce() {
    ReportDeleteService.mockVisibleReports = new List<Report>{
      makeReport(1, 'Old Pipeline')
    };
    mockResponse(204, '');
    Id one = Id.valueOf(fakeId('00O', 1));

    List<ReportDeleteService.DeleteResult> results = ReportDeleteService.deleteReports(
      new List<Id>{ one, one }
    );

    Assert.areEqual(1, results.size());
    Assert.areEqual(1, calls);
  }

  @IsTest
  static void aFailureShowsSalesforcesMessageAndDoesNotStopTheRest() {
    ReportDeleteService.mockVisibleReports = new List<Report>{
      makeReport(1, 'Locked Report'),
      makeReport(2, 'Fine Report')
    };
    // First call fails, second succeeds.
    Test.setMock(
      HttpCalloutMock.class,
      new DeleteMock(
        403,
        '[{"errorCode":"INSUFFICIENT_ACCESS","message":"You cannot delete this report."}]',
        false
      )
    );
    List<ReportDeleteService.DeleteResult> failed = ReportDeleteService.deleteReports(
      new List<Id>{ Id.valueOf(fakeId('00O', 1)) }
    );
    Assert.isFalse(failed[0].success);
    Assert.areEqual('You cannot delete this report.', failed[0].message);

    mockResponse(204, '');
    List<ReportDeleteService.DeleteResult> worked = ReportDeleteService.deleteReports(
      new List<Id>{ Id.valueOf(fakeId('00O', 2)) }
    );
    Assert.isTrue(worked[0].success);
  }

  @IsTest
  static void aBodyThatIsNotJsonFallsBackToTheStatus() {
    ReportDeleteService.mockVisibleReports = new List<Report>{
      makeReport(1, 'Report')
    };
    mockResponse(500, '<html>oops</html>');
    ReportDeleteService.DeleteResult result = ReportDeleteService.deleteReports(
      new List<Id>{ Id.valueOf(fakeId('00O', 1)) }
    )[0];
    Assert.isFalse(result.success);
    Assert.areEqual('Salesforce returned status 500.', result.message);
  }

  @IsTest
  static void anErrorBodyWithoutAMessageFallsBackToTheStatus() {
    ReportDeleteService.mockVisibleReports = new List<Report>{
      makeReport(1, 'Report')
    };
    List<String> bodies = new List<String>{
      '[]',
      '{"a":1}',
      '[1]',
      '[{"errorCode":"X"}]'
    };
    for (String body : bodies) {
      mockResponse(400, body);
      ReportDeleteService.DeleteResult result = ReportDeleteService.deleteReports(
        new List<Id>{ Id.valueOf(fakeId('00O', 1)) }
      )[0];
      Assert.areEqual(
        'Salesforce returned status 400.',
        result.message,
        'Body: ' + body
      );
    }
  }

  @IsTest
  static void reportsTheUserCannotSeeAreNeverDeleted() {
    ReportDeleteService.mockVisibleReports = new List<Report>();
    mockResponse(204, '');

    ReportDeleteService.DeleteResult result = ReportDeleteService.deleteReports(
      new List<Id>{ Id.valueOf(fakeId('00O', 1)) }
    )[0];

    Assert.isFalse(result.success);
    Assert.isNull(result.name);
    Assert.areEqual(
      'This report was not found, or you do not have access to it.',
      result.message
    );
    Assert.areEqual(0, calls, 'No delete request is sent for a hidden report');
  }

  @IsTest
  static void aCalloutProblemIsReportedForThatReport() {
    ReportDeleteService.mockVisibleReports = new List<Report>{
      makeReport(1, 'Report')
    };
    Test.setMock(HttpCalloutMock.class, new DeleteMock(0, '', true));

    ReportDeleteService.DeleteResult result = ReportDeleteService.deleteReports(
      new List<Id>{ Id.valueOf(fakeId('00O', 1)) }
    )[0];

    Assert.isFalse(result.success);
    Assert.areEqual(
      'The delete call failed: We could not access the credential.',
      result.message
    );
  }

  @IsTest
  static void realVisibilityCheckRunsWithoutAMock() {
    // No mock: runs the real lookup against the org. A made-up report id is simply not found.
    mockResponse(204, '');
    ReportDeleteService.DeleteResult result = ReportDeleteService.deleteReports(
      new List<Id>{ Id.valueOf(fakeId('00O', 99)) }
    )[0];
    Assert.isFalse(result.success);
    Assert.areEqual(0, calls);
  }
}
