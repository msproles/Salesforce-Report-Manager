import { LightningElement } from "lwc";
import findReports from "@salesforce/apex/ReportFinderController.findReports";
import getFolders from "@salesforce/apex/ReportFinderController.getFolders";

const MAX_ROWS = 2000;
const ALL_FOLDERS = "all";

const TIME_OPTIONS = [
  { label: "3 months", value: "3" },
  { label: "6 months", value: "6" },
  { label: "12 months", value: "12" },
  { label: "24 months", value: "24" },
  { label: "Custom...", value: "custom" },
  { label: "Any time", value: "any" }
];

const COLUMNS = [
  {
    label: "Report name",
    fieldName: "url",
    type: "url",
    sortable: true,
    typeAttributes: { label: { fieldName: "name" }, target: "_blank" }
  },
  { label: "Folder", fieldName: "folderName", type: "text", sortable: true },
  {
    label: "Created by",
    fieldName: "createdByLabel",
    type: "text",
    sortable: true
  },
  {
    label: "Last run",
    fieldName: "lastRunLabel",
    type: "text",
    sortable: true
  }
];

// The table shows friendly text, but sorting uses the underlying value.
const SORT_FIELDS = {
  url: "name",
  createdByLabel: "createdByName",
  lastRunLabel: "lastRunDate"
};

export default class ReportFinder extends LightningElement {
  columns = COLUMNS;
  timeOptions = TIME_OPTIONS;
  maxRows = MAX_ROWS;

  months = "6";
  customMonths = "";
  customMonthsError = "";
  folder = ALL_FOLDERS;
  includeNeverRun = true;
  createdByInactiveOnly = false;
  folderOptions = [{ label: "All folders", value: ALL_FOLDERS }];

  rows = [];
  selectedIds = [];
  hasSearched = false;
  isLoading = false;
  errorMessage = "";
  limitReached = false;
  sortedBy;
  sortDirection = "asc";
  // The reports being deleted. While this is set, the delete flow replaces the finder.
  deleteRows;

  connectedCallback() {
    getFolders()
      .then((folders) => {
        this.folderOptions = [
          { label: "All folders", value: ALL_FOLDERS },
          ...folders
        ];
      })
      .catch((error) => {
        this.errorMessage = reduceError(error);
      });
  }

  get isCustomMonths() {
    return this.months === "custom";
  }

  get hasRows() {
    return this.rows.length > 0;
  }

  get showEmpty() {
    return !this.isLoading && !this.hasRows && !this.errorMessage;
  }

  get selectedCount() {
    return this.selectedIds.length;
  }

  get deleteLabel() {
    return `Delete selected (${this.selectedCount})`;
  }

  get deleteDisabled() {
    return this.selectedCount === 0;
  }

  get summaryText() {
    const total = this.rows.length;
    const noun = total === 1 ? "report" : "reports";
    return `${total} ${noun} found · ${this.selectedCount} selected`;
  }

  handleMonthsChange(event) {
    this.months = event.detail.value;
    this.customMonthsError = "";
  }

  handleCustomMonthsChange(event) {
    this.customMonths = event.detail.value;
    this.customMonthsError = "";
  }

  handleFolderChange(event) {
    this.folder = event.detail.value;
  }

  handleNeverRunChange(event) {
    this.includeNeverRun = event.detail.checked;
  }

  handleInactiveChange(event) {
    this.createdByInactiveOnly = event.detail.checked;
  }

  handleReset() {
    this.months = "6";
    this.customMonths = "";
    this.customMonthsError = "";
    this.folder = ALL_FOLDERS;
    this.includeNeverRun = true;
    this.createdByInactiveOnly = false;
    this.rows = [];
    this.selectedIds = [];
    this.hasSearched = false;
    this.errorMessage = "";
    this.limitReached = false;
    this.sortedBy = undefined;
  }

  handleFind() {
    const monthsNotRun = this.readMonths();
    if (monthsNotRun === undefined) {
      return;
    }
    this.isLoading = true;
    this.hasSearched = true;
    this.errorMessage = "";
    this.selectedIds = [];
    findReports({
      filter: {
        monthsNotRun,
        includeNeverRun: this.includeNeverRun,
        createdByInactiveOnly: this.createdByInactiveOnly,
        folderId: this.folder === ALL_FOLDERS ? null : this.folder
      }
    })
      .then((result) => {
        this.rows = result.rows.map(toTableRow);
        this.limitReached = result.limitReached;
        this.sortedBy = undefined;
      })
      .catch((error) => {
        this.rows = [];
        this.limitReached = false;
        this.errorMessage = reduceError(error);
      })
      .finally(() => {
        this.isLoading = false;
      });
  }

  // Returns the number of months, null for "any time", or undefined if the custom value is not valid.
  readMonths() {
    if (this.months === "any") {
      return null;
    }
    if (this.months !== "custom") {
      return Number(this.months);
    }
    const value = Number(this.customMonths);
    if (!Number.isInteger(value) || value < 1) {
      this.customMonthsError = "Enter a whole number of months, 1 or more.";
      return undefined;
    }
    return value;
  }

  handleDelete() {
    this.deleteRows = this.rows.filter((row) =>
      this.selectedIds.includes(row.id)
    );
  }

  // Back to the list, with the same results and selection.
  handleDeleteCancel() {
    this.deleteRows = undefined;
  }

  // After a delete run, search again so deleted reports are gone from the list.
  handleDeleteDone() {
    this.deleteRows = undefined;
    this.handleFind();
  }

  handleRowSelection(event) {
    this.selectedIds = event.detail.selectedRows.map((row) => row.id);
  }

  handleSort(event) {
    const { fieldName, sortDirection } = event.detail;
    const key = SORT_FIELDS[fieldName] || fieldName;
    const direction = sortDirection === "asc" ? 1 : -1;
    this.rows = [...this.rows].sort(
      (a, b) => direction * compareValues(a[key], b[key])
    );
    this.sortedBy = fieldName;
    this.sortDirection = sortDirection;
  }
}

function toTableRow(row) {
  const name = row.createdByName || "";
  return {
    ...row,
    url: `/lightning/r/Report/${row.id}/view`,
    createdByLabel: row.createdByInactive ? `${name} (inactive)` : name,
    lastRunLabel: row.lastRunDate
      ? new Date(row.lastRunDate).toLocaleDateString(undefined, {
          year: "numeric",
          month: "short",
          day: "numeric"
        })
      : "Never run"
  };
}

// Empty values sort first, so "never run" comes before any date.
function compareValues(a, b) {
  const aEmpty = a === null || a === undefined || a === "";
  const bEmpty = b === null || b === undefined || b === "";
  if (aEmpty || bEmpty) {
    return aEmpty === bEmpty ? 0 : aEmpty ? -1 : 1;
  }
  if (typeof a === "string") {
    return a.localeCompare(b, undefined, { sensitivity: "base" });
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

function reduceError(error) {
  return (
    error?.body?.message || error?.message || "Something went wrong. Try again."
  );
}
