@IsTest
private class ReportFinderControllerTest {
  private static String fakeId(String prefix, Integer n) {
    return prefix + String.valueOf(n).leftPad(12, '0');
  }

  // Report records cannot be inserted, so build one from JSON.
  private static Report makeReport(String name) {
    Map<String, Object> fields = new Map<String, Object>{
      'attributes' => new Map<String, Object>{ 'type' => 'Report' },
      'Id' => fakeId('00O', 1),
      'Name' => name,
      'FolderName' => 'Sales Reports'
    };
    return (Report) System.JSON.deserialize(
      System.JSON.serialize(fields),
      Report.class
    );
  }

  @IsTest
  static void findReportsReturnsMockedRows() {
    ReportFinderService.mockReports = new List<Report>{
      makeReport('Old Report')
    };
    ReportFinderService.Filter filter = new ReportFinderService.Filter();
    filter.monthsNotRun = 6;

    ReportFinderService.Result result = ReportFinderController.findReports(
      JSON.serialize(filter)
    );

    Assert.areEqual(1, result.rows.size());
    Assert.areEqual('Old Report', result.rows[0].name);
  }

  @IsTest
  static void findReportsTurnsBadInputIntoAFriendlyError() {
    ReportFinderService.Filter filter = new ReportFinderService.Filter();
    filter.monthsNotRun = 0;
    try {
      ReportFinderController.findReports(JSON.serialize(filter));
      Assert.fail('Expected an AuraHandledException');
    } catch (AuraHandledException e) {
      Assert.areEqual('Months must be 1 or more.', e.getMessage());
    }
  }

  @IsTest
  static void findReportsTurnsABadFolderIntoAFriendlyError() {
    ReportFinderService.Filter filter = new ReportFinderService.Filter();
    filter.folderId = 'bad';
    try {
      ReportFinderController.findReports(JSON.serialize(filter));
      Assert.fail('Expected an AuraHandledException');
    } catch (AuraHandledException e) {
      Assert.areEqual('That folder is not valid.', e.getMessage());
    }
  }

  @IsTest
  static void textThatIsNotJsonIsExplained() {
    try {
      ReportFinderController.findReports('{oops');
      Assert.fail('Expected an AuraHandledException');
    } catch (AuraHandledException e) {
      Assert.areEqual('The search could not be read.', e.getMessage());
    }
  }

  @IsTest
  static void noTextMeansNoFilters() {
    ReportFinderService.mockReports = new List<Report>{ makeReport('Any') };
    Assert.areEqual(1, ReportFinderController.findReports(null).rows.size());
  }

  @IsTest
  static void getFoldersListsPublicReports() {
    List<ReportFinderService.FolderOption> options = ReportFinderController.getFolders();
    Assert.areEqual(ReportFinderService.PUBLIC_REPORTS_LABEL, options[0].label);
  }
}
