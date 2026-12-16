import { LightningElement } from "lwc";
import findReports from "@salesforce/apex/ReportFinderController.findReports";
import getFolders from "@salesforce/apex/ReportFinderController.getFolders";
import moveReports from "@salesforce/apex/ReportMoveController.moveReports";
import {
  toCsv,
  downloadCsv,
  today,
  formatLastRun,
  reduceError
} from "c/reportUtils";

// Each move also runs the report in Salesforce, so batches are small.
const BATCH_SIZE = 10;

const MOVED = "Moved";
const FAILED = "Failed";
const WAITING = "Waiting";
const STOPPED = "Not moved (stopped)";

// An icon next to the word, so the result does not rely on color.
const STATUS_ICONS = {
  [MOVED]: "utility:check",
  [FAILED]: "utility:close",
  [WAITING]: "utility:clock",
  [STOPPED]: "utility:dash"
};

const COLUMNS = [
  {
    label: "Report name",
    fieldName: "url",
    type: "url",
    typeAttributes: { label: { fieldName: "name" }, target: "_blank" }
  },
  { label: "Created by", fieldName: "createdByLabel" },
  { label: "Last run", fieldName: "lastRunLabel" }
];

const RESULT_COLUMNS = [
  { label: "Report name", fieldName: "name" },
  {
    label: "Result",
    fieldName: "status",
    cellAttributes: { iconName: { fieldName: "icon" } }
  },
  { label: "Details", fieldName: "details", wrapText: true }
];

export default class ReportMover extends LightningElement {
  columns = COLUMNS;
  resultColumns = RESULT_COLUMNS;

  step = "choose";
  folderOptions = [];
  fromId;
  toId;
  rows = [];
  selectedIds = [];
  limitReached = false;
  isLoading = false;
  errorMessage = "";

  reviewRows = [];
  backupFileName = "";

  resultRows = [];
  runState = "running";
  stopRequested = false;

  // Counts folder loads, so a slow answer for an earlier folder is ignored.
  loadNumber = 0;

  connectedCallback() {
    getFolders()
      .then((folders) => {
        this.folderOptions = folders;
      })
      .catch((error) => {
        this.errorMessage = reduceError(error);
      });
  }

  get isChoose() {
    return this.step === "choose";
  }

  get isReview() {
    return this.step === "review";
  }

  get isResults() {
    return this.step === "results";
  }

  get toOptions() {
    return this.folderOptions.filter((option) => option.value !== this.fromId);
  }

  get hasRows() {
    return this.rows.length > 0;
  }

  get showEmpty() {
    return !this.isLoading && !this.hasRows && !this.errorMessage;
  }

  get summaryText() {
    const folder = this.folderName(this.fromId);
    return `${plural(this.rows.length)} in ${folder} · ${this.selectedIds.length} selected`;
  }

  get reviewLabel() {
    return `Review move (${this.selectedIds.length})`;
  }

  get reviewDisabled() {
    return this.isLoading || !this.toId || this.selectedIds.length === 0;
  }

  get reviewTitle() {
    const from = this.folderName(this.fromId);
    const to = this.folderName(this.toId);
    return `Move ${plural(this.reviewRows.length)} from ${from} to ${to}`;
  }

  get duplicateCount() {
    return this.reviewRows.filter((row) => row.sameName).length;
  }

  get duplicateText() {
    const count = this.duplicateCount;
    const start =
      count === 1 ? "1 name already exists" : `${count} names already exist`;
    return `${start} in ${this.folderName(this.toId)}. You will have reports with the same name.`;
  }

  get confirmLabel() {
    return `Move ${plural(this.reviewRows.length)}`;
  }

  get confirmDisabled() {
    return !this.backupFileName;
  }

  get isRunning() {
    return this.runState === "running";
  }

  get stopLabel() {
    return this.stopRequested
      ? "Stopping after this batch..."
      : "Stop after this batch";
  }

  get movedCount() {
    return this.countStatus(MOVED);
  }

  get failedCount() {
    return this.countStatus(FAILED);
  }

  get processedCount() {
    return this.movedCount + this.failedCount;
  }

  get percent() {
    return this.resultRows.length === 0
      ? 0
      : Math.round((this.processedCount / this.resultRows.length) * 100);
  }

  get barStyle() {
    return `width:${this.percent}%`;
  }

  get barClass() {
    if (this.runState === "finished") {
      return "slds-progress-bar__value slds-progress-bar__value_success";
    }
    return this.runState === "stopped"
      ? "slds-progress-bar__value bar-stopped"
      : "slds-progress-bar__value";
  }

  get headline() {
    if (this.runState === "running") {
      return `Moving reports... ${this.processedCount} of ${this.resultRows.length} processed`;
    }
    const totals = `${this.movedCount} moved, ${this.failedCount} failed`;
    return this.runState === "stopped"
      ? `Stopped. ${totals}, ${this.countStatus(STOPPED)} not moved`
      : totals;
  }

  get subtext() {
    if (this.runState === "running") {
      return `${this.movedCount} moved, ${this.failedCount} failed so far. Reports are moved ${BATCH_SIZE} at a time. Keep this page open until it finishes.`;
    }
    const done = `${this.processedCount} of ${this.resultRows.length} processed`;
    return this.runState === "stopped"
      ? `${done} before it stopped. The other reports are still in the original folder.`
      : done;
  }

  handleFromChange(event) {
    this.fromId = event.detail.value;
    if (this.toId === this.fromId) {
      this.toId = undefined;
    }
    this.loadSource();
  }

  handleToChange(event) {
    this.toId = event.detail.value;
  }

  handleRowSelection(event) {
    this.selectedIds = event.detail.selectedRows.map((row) => row.id);
  }

  loadSource() {
    this.loadNumber += 1;
    const load = this.loadNumber;
    this.isLoading = true;
    this.errorMessage = "";
    this.rows = [];
    this.selectedIds = [];
    this.limitReached = false;
    return this.reportsIn(this.fromId)
      .then((result) => {
        if (load !== this.loadNumber) {
          return;
        }
        this.rows = result.rows.map(toTableRow);
        this.selectedIds = this.rows.map((row) => row.id);
        this.limitReached = result.limitReached;
        this.isLoading = false;
      })
      .catch((error) => {
        if (load !== this.loadNumber) {
          return;
        }
        this.errorMessage = reduceError(error);
        this.isLoading = false;
      });
  }

  reportsIn(folderId) {
    return findReports({
      filter: {
        monthsNotRun: null,
        includeNeverRun: true,
        createdByInactiveOnly: false,
        folderId
      }
    });
  }

  // Loads the destination first, to mark names that already exist there.
  handleReview() {
    this.errorMessage = "";
    this.isLoading = true;
    return this.reportsIn(this.toId)
      .then((result) => {
        const taken = new Set(result.rows.map((row) => lower(row.name)));
        this.reviewRows = this.rows
          .filter((row) => this.selectedIds.includes(row.id))
          .map((row) => ({ ...row, sameName: taken.has(lower(row.name)) }));
        this.backupFileName = "";
        this.step = "review";
      })
      .catch((error) => {
        this.errorMessage = reduceError(error);
      })
      .finally(() => {
        this.isLoading = false;
      });
  }

  handleBack() {
    this.step = "choose";
  }

  handleDownloadList() {
    const fileName = `report-move-${today()}.csv`;
    const header = [
      "Id",
      "Name",
      "From folder",
      "To folder",
      "Created by",
      "Last run before move"
    ];
    const records = this.reviewRows.map((row) => [
      row.id,
      row.name,
      this.folderName(this.fromId),
      this.folderName(this.toId),
      row.createdByLabel,
      row.lastRunLabel
    ]);
    this.download(fileName, toCsv(header, records));
    this.backupFileName = fileName;
  }

  handleDownloadResults() {
    const records = this.resultRows.map((row) => [
      row.id,
      row.name,
      row.status,
      row.details
    ]);
    this.download(
      `report-move-results-${today()}.csv`,
      toCsv(["Id", "Name", "Result", "Details"], records)
    );
  }

  handleConfirm() {
    this.resultRows = this.reviewRows.map((row) =>
      toResultRow(row, WAITING, "")
    );
    this.stopRequested = false;
    this.errorMessage = "";
    this.runState = "running";
    this.step = "results";
    this.processBatch(0);
  }

  handleStop() {
    this.stopRequested = true;
  }

  handleDone() {
    this.step = "choose";
    this.resultRows = [];
    this.loadSource();
  }

  // Sends one batch, then the next, until every report is done or the admin stops it.
  processBatch(start) {
    if (this.stopRequested || start >= this.reviewRows.length) {
      this.finish();
      return Promise.resolve();
    }
    const batch = this.reviewRows.slice(start, start + BATCH_SIZE);
    return moveReports({
      reportIds: batch.map((row) => row.id),
      targetFolderId: this.toId
    })
      .then((results) => {
        const byId = new Map(results.map((result) => [result.id, result]));
        this.updateRows(batch.map((row) => fromResult(row, byId.get(row.id))));
        return this.processBatch(start + BATCH_SIZE);
      })
      .catch((error) => {
        // The call itself failed, so something is wrong for every batch. Stop rather than keep trying.
        const message = reduceError(error);
        this.updateRows(batch.map((row) => toResultRow(row, FAILED, message)));
        this.errorMessage = `Stopped because of an error: ${message}`;
        this.finish();
      });
  }

  updateRows(updated) {
    const byId = new Map(updated.map((row) => [row.id, row]));
    this.resultRows = this.resultRows.map((row) => byId.get(row.id) || row);
  }

  finish() {
    const stillWaiting = this.countStatus(WAITING) > 0;
    if (stillWaiting) {
      this.resultRows = this.resultRows.map((row) => {
        return row.status === WAITING ? toResultRow(row, STOPPED, "") : row;
      });
    }
    this.runState = stillWaiting ? "stopped" : "finished";
  }

  countStatus(status) {
    return this.resultRows.filter((row) => row.status === status).length;
  }

  folderName(folderId) {
    const match = this.folderOptions.find(
      (option) => option.value === folderId
    );
    return match ? match.label : "the folder";
  }

  download(fileName, csv) {
    const link = this.template.querySelector('[data-id="csvLink"]');
    downloadCsv(link, fileName, csv);
  }
}

function toTableRow(row) {
  const name = row.createdByName || "";
  return {
    ...row,
    url: `/lightning/r/Report/${row.id}/view`,
    createdByLabel: row.createdByInactive ? `${name} (inactive)` : name,
    lastRunLabel: formatLastRun(row.lastRunDate)
  };
}

function fromResult(row, result) {
  if (!result) {
    return toResultRow(row, FAILED, "No result came back for this report.");
  }
  return toResultRow(row, result.success ? MOVED : FAILED, result.message);
}

function toResultRow(row, status, details) {
  return {
    id: row.id,
    name: row.name,
    status,
    icon: STATUS_ICONS[status],
    details
  };
}

function plural(count) {
  return `${count} ${count === 1 ? "report" : "reports"}`;
}

function lower(text) {
  return (text || "").toLowerCase();
}
