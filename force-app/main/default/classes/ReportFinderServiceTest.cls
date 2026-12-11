@IsTest
private class ReportFinderServiceTest {
  private static final Datetime NOW = Datetime.newInstanceGmt(
    2026,
    12,
    11,
    12,
    0,
    0
  );

  private static String fakeId(String prefix, Integer n) {
    return prefix + String.valueOf(n).leftPad(12, '0');
  }

  private static Map<String, Object> creator(String name, Boolean active) {
    return new Map<String, Object>{
      'attributes' => new Map<String, Object>{ 'type' => 'User' },
      'Name' => name,
      'IsActive' => active
    };
  }

  // Report records cannot be inserted, so build them from JSON.
  private static Report makeReport(Map<String, Object> fields) {
    Map<String, Object> all = new Map<String, Object>{
      'attributes' => new Map<String, Object>{ 'type' => 'Report' },
      'FolderName' => 'Sales Reports'
    };
    all.putAll(fields);
    return (Report) System.JSON.deserialize(
      System.JSON.serialize(all),
      Report.class
    );
  }

  private static Folder makeFolder(Map<String, Object> fields) {
    Map<String, Object> all = new Map<String, Object>{
      'attributes' => new Map<String, Object>{ 'type' => 'Folder' }
    };
    all.putAll(fields);
    return (Folder) System.JSON.deserialize(
      System.JSON.serialize(all),
      Folder.class
    );
  }

  private static Report simpleReport() {
    return makeReport(
      new Map<String, Object>{
        'Id' => fakeId('00O', 1),
        'Name' => 'Copy',
        'CreatedBy' => creator('Pat Lee', true)
      }
    );
  }

  @IsTest
  static void noFiltersHasNoWhereClause() {
    ReportFinderService.QueryParts parts = ReportFinderService.buildQuery(
      null,
      NOW
    );
    Assert.isFalse(parts.soql.contains(' WHERE '), 'No filters, no WHERE');
    Assert.isTrue(
      parts.soql.endsWith('ORDER BY Name LIMIT 2001'),
      'Limit is one over the max'
    );
    Assert.isTrue(parts.binds.isEmpty());
  }

  @IsTest
  static void monthsFilterIncludesNeverRunByDefault() {
    ReportFinderService.Filter f = new ReportFinderService.Filter();
    f.monthsNotRun = 6;
    ReportFinderService.QueryParts parts = ReportFinderService.buildQuery(
      f,
      NOW
    );
    Assert.isTrue(
      parts.soql.contains('(LastRunDate < :cutoff OR LastRunDate = null)')
    );
    Assert.areEqual(NOW.addMonths(-6), (Datetime) parts.binds.get('cutoff'));
  }

  @IsTest
  static void monthsFilterCanExcludeNeverRun() {
    ReportFinderService.Filter f = new ReportFinderService.Filter();
    f.monthsNotRun = 12;
    f.includeNeverRun = false;
    ReportFinderService.QueryParts parts = ReportFinderService.buildQuery(
      f,
      NOW
    );
    Assert.isTrue(parts.soql.contains('WHERE LastRunDate < :cutoff'));
    Assert.isFalse(parts.soql.contains('LastRunDate = null'));
  }

  @IsTest
  static void anyTimeWithNeverRunOffOnlyKeepsReportsThatRan() {
    ReportFinderService.Filter f = new ReportFinderService.Filter();
    f.includeNeverRun = false;
    ReportFinderService.QueryParts parts = ReportFinderService.buildQuery(
      f,
      NOW
    );
    Assert.isTrue(parts.soql.contains('WHERE LastRunDate != null'));
    Assert.isFalse(parts.binds.containsKey('cutoff'));
  }

  @IsTest
  static void filtersCombineWithAnd() {
    ReportFinderService.Filter f = new ReportFinderService.Filter();
    f.monthsNotRun = 6;
    f.createdByInactiveOnly = true;
    f.folderId = fakeId('00l', 1);
    ReportFinderService.QueryParts parts = ReportFinderService.buildQuery(
      f,
      NOW
    );
    Assert.isTrue(parts.soql.contains(' AND CreatedBy.IsActive = false'));
    Assert.isTrue(parts.soql.contains(' AND OwnerId = :folderId'));
    Assert.areEqual(Id.valueOf(f.folderId), (Id) parts.binds.get('folderId'));
  }

  @IsTest
  static void inactiveFilterAloneIgnoresLastRunDate() {
    ReportFinderService.Filter f = new ReportFinderService.Filter();
    f.createdByInactiveOnly = true;
    ReportFinderService.QueryParts parts = ReportFinderService.buildQuery(
      f,
      NOW
    );
    Assert.isTrue(parts.soql.contains('WHERE CreatedBy.IsActive = false'));
    Assert.isFalse(
      parts.soql.substringAfter(' WHERE ').contains('LastRunDate'),
      'Any time means no date filter'
    );
  }

  @IsTest
  static void zeroMonthsIsRejected() {
    ReportFinderService.Filter f = new ReportFinderService.Filter();
    f.monthsNotRun = 0;
    try {
      ReportFinderService.buildQuery(f, NOW);
      Assert.fail('Expected a FinderException');
    } catch (ReportFinderService.FinderException e) {
      Assert.areEqual('Months must be 1 or more.', e.getMessage());
    }
  }

  @IsTest
  static void badFolderIdIsRejected() {
    ReportFinderService.Filter f = new ReportFinderService.Filter();
    f.folderId = 'not-an-id';
    try {
      ReportFinderService.buildQuery(f, NOW);
      Assert.fail('Expected a FinderException');
    } catch (ReportFinderService.FinderException e) {
      Assert.areEqual('That folder is not valid.', e.getMessage());
    }
  }

  @IsTest
  static void rowsAreMappedFromReports() {
    ReportFinderService.mockReports = new List<Report>{
      makeReport(
        new Map<String, Object>{
          'Id' => fakeId('00O', 1),
          'Name' => 'Old Pipeline',
          'CreatedBy' => creator('Pat Lee', false),
          'LastRunDate' => '2025-03-03T10:00:00.000+0000'
        }
      ),
      makeReport(
        new Map<String, Object>{
          'Id' => fakeId('00O', 2),
          'Name' => 'Never Run',
          'CreatedBy' => creator('Sam Patel', true)
        }
      )
    };
    ReportFinderService.Result result = ReportFinderService.find(
      new ReportFinderService.Filter()
    );

    Assert.areEqual(2, result.rows.size());
    Assert.isFalse(result.limitReached);

    ReportFinderService.ReportRow first = result.rows[0];
    Assert.areEqual('Old Pipeline', first.name);
    Assert.areEqual('Sales Reports', first.folderName);
    Assert.areEqual('Pat Lee', first.createdByName);
    Assert.isTrue(first.createdByInactive);
    Assert.isNotNull(first.lastRunDate);

    ReportFinderService.ReportRow second = result.rows[1];
    Assert.isFalse(second.createdByInactive);
    Assert.isNull(
      second.lastRunDate,
      'Never run reports have no last run date'
    );
  }

  @IsTest
  static void reportWithoutCreatorIsNotMarkedInactive() {
    ReportFinderService.mockReports = new List<Report>{
      makeReport(
        new Map<String, Object>{
          'Id' => fakeId('00O', 3),
          'Name' => 'No Creator'
        }
      )
    };
    ReportFinderService.ReportRow row = ReportFinderService.find(null).rows[0];
    Assert.isFalse(row.createdByInactive);
    Assert.isNull(row.createdByName);
  }

  @IsTest
  static void resultIsCappedAtTheLimit() {
    Report one = simpleReport();
    List<Report> many = new List<Report>();
    for (Integer i = 0; i <= ReportFinderService.MAX_ROWS; i++) {
      many.add(one);
    }
    ReportFinderService.mockReports = many;
    ReportFinderService.Result result = ReportFinderService.find(
      new ReportFinderService.Filter()
    );
    Assert.areEqual(ReportFinderService.MAX_ROWS, result.rows.size());
    Assert.isTrue(result.limitReached);
  }

  @IsTest
  static void exactlyTheLimitIsNotCapped() {
    Report one = simpleReport();
    List<Report> many = new List<Report>();
    for (Integer i = 0; i < ReportFinderService.MAX_ROWS; i++) {
      many.add(one);
    }
    ReportFinderService.mockReports = many;
    Assert.isFalse(ReportFinderService.find(null).limitReached);
  }

  @IsTest
  static void realQueryRunsWithoutError() {
    // No mock: runs the real search so the generated query is checked against the org.
    ReportFinderService.Filter f = new ReportFinderService.Filter();
    f.monthsNotRun = 6;
    f.createdByInactiveOnly = true;
    f.folderId = UserInfo.getOrganizationId();
    ReportFinderService.Result result = ReportFinderService.find(f);
    Assert.isNotNull(result);
    Assert.isNotNull(result.rows);
  }

  @IsTest
  static void foldersListPublicReportsFirstAndSkipsBlankNames() {
    List<Folder> folders = new List<Folder>{
      makeFolder(
        new Map<String, Object>{
          'Id' => fakeId('00l', 1),
          'Name' => 'Sales Reports'
        }
      ),
      makeFolder(new Map<String, Object>{ 'Id' => fakeId('00l', 2) })
    };
    Id orgId = UserInfo.getOrganizationId();
    List<ReportFinderService.FolderOption> options = ReportFinderService.toFolderOptions(
      folders,
      orgId
    );

    Assert.areEqual(
      2,
      options.size(),
      'Public Reports plus the one named folder'
    );
    Assert.areEqual(ReportFinderService.PUBLIC_REPORTS_LABEL, options[0].label);
    Assert.areEqual((String) orgId, options[0].value);
    Assert.areEqual('Sales Reports', options[1].label);
  }

  @IsTest
  static void realFolderQueryRunsWithoutError() {
    List<ReportFinderService.FolderOption> options = ReportFinderService.listFolders();
    Assert.isFalse(
      options.isEmpty(),
      'At least Public Reports is always listed'
    );
  }
}
