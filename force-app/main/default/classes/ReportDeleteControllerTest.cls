@IsTest
private class ReportDeleteControllerTest {
  private static String fakeId(String prefix, Integer n) {
    return prefix + String.valueOf(n).leftPad(12, '0');
  }

  private class OkMock implements HttpCalloutMock {
    /**
     * @description Answers every delete request as a success.
     * @param req The request being answered.
     * @return A 204 response.
     */
    public HttpResponse respond(HttpRequest req) {
      HttpResponse res = new HttpResponse();
      res.setStatusCode(204);
      return res;
    }
  }

  @IsTest
  static void deleteReportsReturnsAResultPerReport() {
    Map<String, Object> fields = new Map<String, Object>{
      'attributes' => new Map<String, Object>{ 'type' => 'Report' },
      'Id' => fakeId('00O', 1),
      'Name' => 'Old Report'
    };
    ReportDeleteService.mockVisibleReports = new List<Report>{
      (Report) System.JSON.deserialize(
        System.JSON.serialize(fields),
        Report.class
      )
    };
    Test.setMock(HttpCalloutMock.class, new OkMock());

    List<ReportDeleteService.DeleteResult> results = ReportDeleteController.deleteReports(
      new List<Id>{ Id.valueOf(fakeId('00O', 1)) }
    );

    Assert.areEqual(1, results.size());
    Assert.isTrue(results[0].success);
    Assert.areEqual('Old Report', results[0].name);
  }

  @IsTest
  static void deleteReportsTurnsBadInputIntoAFriendlyError() {
    try {
      ReportDeleteController.deleteReports(new List<Id>());
      Assert.fail('Expected an AuraHandledException');
    } catch (AuraHandledException e) {
      Assert.areEqual('Choose at least one report to delete.', e.getMessage());
    }
  }
}
