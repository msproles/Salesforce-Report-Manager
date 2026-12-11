/**
 * @description Finds reports that look unused, using the filters on the Find Unused Reports screen.
 * Read only: this class never changes or deletes anything.
 */
public with sharing class ReportFinderService {
  /** @description The most rows one search returns. A search that finds more is flagged as capped. */
  public static final Integer MAX_ROWS = 2000;
  /** @description Label for the top-level Public Reports folder, which is not a normal Folder row. */
  public static final String PUBLIC_REPORTS_LABEL = 'Public Reports';

  /** @description Test hook: when set, find() returns these instead of querying. */
  @TestVisible
  private static List<Report> mockReports;

  /** @description Thrown when the admin's filters are not valid. The message is safe to show. */
  public class FinderException extends Exception {
  }

  /** @description What the admin asked for. A null monthsNotRun means any time. */
  public class Filter {
    /** @description Reports not run in this many months. Null means any time. */
    @AuraEnabled
    public Integer monthsNotRun;
    /** @description Whether reports that were never run count as not run. */
    @AuraEnabled
    public Boolean includeNeverRun = true;
    /** @description Only reports created by users who are no longer active. */
    @AuraEnabled
    public Boolean createdByInactiveOnly = false;
    /** @description Only reports in this folder. Blank means all folders. */
    @AuraEnabled
    public String folderId;
  }

  /** @description One report in the results table. */
  public class ReportRow {
    /** @description The report id. */
    @AuraEnabled
    public Id id;
    /** @description The report name. */
    @AuraEnabled
    public String name;
    /** @description The name of the folder the report is in. */
    @AuraEnabled
    public String folderName;
    /** @description The id of the user who created the report. */
    @AuraEnabled
    public Id createdById;
    /** @description The name of the user who created the report. */
    @AuraEnabled
    public String createdByName;
    /** @description True when the creator is no longer active. */
    @AuraEnabled
    public Boolean createdByInactive;
    /** @description When the report was last run. Null if it never was. */
    @AuraEnabled
    public Datetime lastRunDate;
  }

  /** @description The rows found, and whether the search stopped at the row limit. */
  public class Result {
    /** @description The reports found. */
    @AuraEnabled
    public List<ReportRow> rows = new List<ReportRow>();
    /** @description True when more reports matched than the row limit allows. */
    @AuraEnabled
    public Boolean limitReached = false;
  }

  /** @description One entry in the folder dropdown. */
  public class FolderOption {
    /** @description The folder id. */
    @AuraEnabled
    public String value;
    /** @description The folder name shown to the admin. */
    @AuraEnabled
    public String label;
  }

  /** @description A built query and the values to bind into it. */
  public class QueryParts {
    /** @description The SOQL text. */
    public String soql;
    /** @description Bind variable values, by name. */
    public Map<String, Object> binds = new Map<String, Object>();
    /** @description The WHERE conditions, joined with AND. */
    public List<String> clauses = new List<String>();
  }

  /**
   * @description Runs the search for the given filters.
   * @param filter What to look for. Null means no filters.
   * @return The matching reports, capped at MAX_ROWS.
   */
  public static Result find(Filter filter) {
    QueryParts parts = buildQuery(filter, Datetime.now());
    List<Report> found = mockReports;
    if (found == null) {
      found = (List<Report>) Database.queryWithBinds(
        parts.soql,
        parts.binds,
        AccessLevel.USER_MODE
      );
    }
    return toResult(found);
  }

  /**
   * @description Lists report folders for the dropdown, with Public Reports first.
   * @return The folder options the current user can see.
   */
  public static List<FolderOption> listFolders() {
    List<Folder> folders = [
      SELECT Id, Name
      FROM Folder
      WHERE Type = 'Report'
      WITH USER_MODE
      ORDER BY Name
    ];
    return toFolderOptions(folders, UserInfo.getOrganizationId());
  }

  /**
   * @description Builds the search query for the given filters. All filters must match.
   * @param filter What to look for. Null means no filters.
   * @param now The current time, passed in so tests can control it.
   * @return The SOQL text and its bind values.
   * @throws FinderException if a filter value is not valid.
   */
  public static QueryParts buildQuery(Filter filter, Datetime now) {
    Filter f = filter == null ? new Filter() : filter;
    QueryParts parts = new QueryParts();

    addDateClause(f, now, parts);
    if (f.createdByInactiveOnly == true) {
      parts.clauses.add('CreatedBy.IsActive = false');
    }
    addFolderClause(f, parts);

    String soql = 'SELECT Id, Name, FolderName, CreatedById, CreatedBy.Name, CreatedBy.IsActive, LastRunDate FROM Report';
    if (!parts.clauses.isEmpty()) {
      soql += ' WHERE ' + String.join(parts.clauses, ' AND ');
    }
    parts.soql = soql + ' ORDER BY Name LIMIT ' + (MAX_ROWS + 1);
    return parts;
  }

  /**
   * @description Turns queried reports into result rows, stopping at MAX_ROWS.
   * @param reports The reports found by the query.
   * @return The rows, with limitReached set if there were more than MAX_ROWS.
   */
  public static Result toResult(List<Report> reports) {
    Result result = new Result();
    for (Report r : reports) {
      if (result.rows.size() == MAX_ROWS) {
        result.limitReached = true;
        break;
      }
      result.rows.add(toRow(r));
    }
    return result;
  }

  /**
   * @description Turns folders into dropdown options, skipping folders with no name.
   * @param folders The folders found by the query.
   * @param orgId The org id, which stands in for the top-level Public Reports folder.
   * @return The options, with Public Reports first.
   */
  public static List<FolderOption> toFolderOptions(
    List<Folder> folders,
    Id orgId
  ) {
    // Reports in the top-level Public Reports folder point at the org id, not a Folder row.
    List<FolderOption> options = new List<FolderOption>{
      option(orgId, PUBLIC_REPORTS_LABEL)
    };
    for (Folder folder : folders) {
      if (String.isNotBlank(folder.Name)) {
        options.add(option(folder.Id, folder.Name));
      }
    }
    return options;
  }

  private static void addDateClause(Filter f, Datetime now, QueryParts parts) {
    if (f.monthsNotRun == null) {
      if (f.includeNeverRun == false) {
        parts.clauses.add('LastRunDate != null');
      }
      return;
    }
    if (f.monthsNotRun < 1) {
      throw new FinderException('Months must be 1 or more.');
    }
    parts.binds.put('cutoff', now.addMonths(-f.monthsNotRun));
    parts.clauses.add(
      f.includeNeverRun == false
        ? 'LastRunDate < :cutoff'
        : '(LastRunDate < :cutoff OR LastRunDate = null)'
    );
  }

  private static void addFolderClause(Filter f, QueryParts parts) {
    if (String.isBlank(f.folderId)) {
      return;
    }
    try {
      parts.binds.put('folderId', Id.valueOf(f.folderId));
    } catch (StringException e) {
      throw new FinderException('That folder is not valid.');
    }
    parts.clauses.add('OwnerId = :folderId');
  }

  private static ReportRow toRow(Report r) {
    ReportRow row = new ReportRow();
    row.id = r.Id;
    row.name = r.Name;
    row.folderName = r.FolderName;
    row.createdById = r.CreatedById;
    row.createdByName = r.CreatedBy?.Name;
    row.createdByInactive =
      r.CreatedBy != null &&
      r.CreatedBy.IsActive == false;
    row.lastRunDate = r.LastRunDate;
    return row;
  }

  private static FolderOption option(Id value, String label) {
    FolderOption o = new FolderOption();
    o.value = value;
    o.label = label;
    return o;
  }
}
