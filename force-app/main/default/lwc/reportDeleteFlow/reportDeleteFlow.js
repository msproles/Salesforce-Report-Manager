import { LightningElement, api } from "lwc";
import deleteReports from "@salesforce/apex/ReportDeleteController.deleteReports";

// Tells Excel the file is UTF-8, so names with accents show correctly.
const BOM = String.fromCharCode(0xfeff);
const BATCH_SIZE = 25;
const CONFIRM_WORD = "DELETE";

const DELETED = "Deleted";
const FAILED = "Failed";
const WAITING = "Waiting";
const STOPPED = "Not deleted (stopped)";

const STATUS_CLASSES = {
  [DELETED]: "slds-text-color_success",
  [FAILED]: "slds-text-color_error",
  [WAITING]: "slds-text-color_weak",
  [STOPPED]: "slds-text-color_weak"
};

const PREVIEW_COLUMNS = [
  { label: "Report name", fieldName: "name" },
  { label: "Folder", fieldName: "folderName" },
  { label: "Created by", fieldName: "createdByLabel" },
  { label: "Last run", fieldName: "lastRunLabel" }
];

const RESULT_COLUMNS = [
  { label: "Report name", fieldName: "name" },
  {
    label: "Result",
    fieldName: "status",
    cellAttributes: { class: { fieldName: "statusClass" } }
  },
  { label: "Details", fieldName: "details", wrapText: true }
];

export default class ReportDeleteFlow extends LightningElement {
  /** The reports to delete, as shown in the results table of Find Unused Reports. */
  @api rows = [];

  previewColumns = PREVIEW_COLUMNS;
  resultColumns = RESULT_COLUMNS;

  step = "preview";
  backupFileName = "";
  typed = "";
  resultRows = [];
  runState = "running";
  stopRequested = false;
  errorMessage = "";

  get count() {
    return this.rows.length;
  }

  get noun() {
    return this.count === 1 ? "report" : "reports";
  }

  get countText() {
    return `${this.count} ${this.noun}`;
  }

  get previewTitle() {
    return `You are about to delete ${this.countText}`;
  }

  get currentStep() {
    return this.step;
  }

  get isPreview() {
    return this.step === "preview";
  }

  get isConfirm() {
    return this.step === "confirm";
  }

  get isResults() {
    return this.step === "results";
  }

  get backupDone() {
    return this.backupFileName !== "";
  }

  get confirmDisabled() {
    return !(this.backupDone && this.typed === CONFIRM_WORD);
  }

  get confirmLabel() {
    return `Delete ${this.countText}`;
  }

  get isRunning() {
    return this.runState === "running";
  }

  get stopLabel() {
    return this.stopRequested
      ? "Stopping after this batch..."
      : "Stop after this batch";
  }

  get deletedCount() {
    return this.countStatus(DELETED);
  }

  get failedCount() {
    return this.countStatus(FAILED);
  }

  get notDeletedCount() {
    return this.countStatus(STOPPED);
  }

  get processedCount() {
    return this.deletedCount + this.failedCount;
  }

  get percent() {
    return this.count === 0
      ? 0
      : Math.round((this.processedCount / this.count) * 100);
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
      return `Deleting reports... ${this.processedCount} of ${this.count} processed`;
    }
    if (this.runState === "stopped") {
      return `Stopped. ${this.deletedCount} deleted, ${this.failedCount} failed, ${this.notDeletedCount} not deleted`;
    }
    return `${this.deletedCount} deleted, ${this.failedCount} failed`;
  }

  get subtext() {
    if (this.runState === "running") {
      return `${this.deletedCount} deleted, ${this.failedCount} failed so far. Reports are deleted ${BATCH_SIZE} at a time. Keep this page open until it finishes.`;
    }
    if (this.runState === "stopped") {
      return `${this.processedCount} of ${this.count} processed before it stopped. The reports that were not processed are still there.`;
    }
    return `${this.processedCount} of ${this.count} processed`;
  }

  handleBackToList() {
    this.dispatchEvent(new CustomEvent("cancel"));
  }

  handleContinue() {
    this.step = "confirm";
  }

  handleBack() {
    this.step = "preview";
  }

  handleTyped(event) {
    this.typed = event.detail.value;
  }

  handleDownloadBackup() {
    const fileName = `report-backup-${today()}.csv`;
    const header = ["Id", "Name", "Folder", "Created by", "Last run"];
    const records = this.rows.map((row) => [
      row.id,
      row.name,
      row.folderName,
      row.createdByLabel,
      row.lastRunLabel
    ]);
    this.download(fileName, toCsv(header, records));
    this.backupFileName = fileName;
  }

  handleDownloadResults() {
    const header = ["Id", "Name", "Result", "Details"];
    const records = this.resultRows.map((row) => [
      row.id,
      row.name,
      row.status,
      row.details
    ]);
    this.download(
      `report-delete-results-${today()}.csv`,
      toCsv(header, records)
    );
  }

  handleConfirm() {
    this.resultRows = this.rows.map((row) => ({
      id: row.id,
      name: row.name,
      status: WAITING,
      statusClass: STATUS_CLASSES[WAITING],
      details: ""
    }));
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
    this.dispatchEvent(new CustomEvent("done"));
  }

  // Sends one batch, then the next, until every report is done or the admin stops it.
  processBatch(start) {
    if (this.stopRequested || start >= this.count) {
      this.finish();
      return Promise.resolve();
    }
    const batch = this.rows.slice(start, start + BATCH_SIZE);
    return deleteReports({ reportIds: batch.map((row) => row.id) })
      .then((results) => {
        this.recordResults(batch, results);
        return this.processBatch(start + BATCH_SIZE);
      })
      .catch((error) => {
        // The call itself failed, so something is wrong for every batch. Stop rather than keep trying.
        this.recordFailure(batch, reduceError(error));
        this.errorMessage = `Stopped because of an error: ${reduceError(error)}`;
        this.finish();
      });
  }

  recordResults(batch, results) {
    const byId = new Map(results.map((result) => [result.id, result]));
    this.updateRows(
      batch.map((row) => {
        const result = byId.get(row.id);
        return result
          ? toResultRow(row, result.success ? DELETED : FAILED, result.message)
          : toResultRow(row, FAILED, "No result came back for this report.");
      })
    );
  }

  recordFailure(batch, message) {
    this.updateRows(batch.map((row) => toResultRow(row, FAILED, message)));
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

  download(fileName, csv) {
    const link = this.template.querySelector('[data-id="csvLink"]');
    link.href = `data:text/csv;charset=utf-8,${encodeURIComponent(BOM + csv)}`;
    link.download = fileName;
    link.click();
  }
}

function toResultRow(row, status, details) {
  return {
    id: row.id,
    name: row.name,
    status,
    statusClass: STATUS_CLASSES[status],
    details
  };
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function toCsv(header, records) {
  return [header, ...records]
    .map((record) => record.map(csvCell).join(","))
    .join("\r\n");
}

// Report names are typed by people. A cell that starts with = + - @ can run as a formula in Excel,
// so it gets a leading apostrophe.
function csvCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

function reduceError(error) {
  return (
    error?.body?.message || error?.message || "Something went wrong. Try again."
  );
}
