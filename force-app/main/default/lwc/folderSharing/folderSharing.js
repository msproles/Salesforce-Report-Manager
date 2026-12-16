import { LightningElement } from "lwc";
import getFolders from "@salesforce/apex/ReportSharingController.getFolders";
import findRecipients from "@salesforce/apex/ReportSharingController.findRecipients";
import getSharing from "@salesforce/apex/ReportSharingController.getSharing";
import changeSharing from "@salesforce/apex/ReportSharingController.changeSharing";
import {
  toCsv,
  downloadCsv,
  runInBatches,
  today,
  reduceError
} from "c/reportUtils";

const BATCH_SIZE = 10;
const SET = "set";
const REMOVE = "remove";

const CHANGED = "Changed";
const SKIPPED = "Skipped";
const FAILED = "Failed";
const WAITING = "Waiting";
const STOPPED = "Not changed (stopped)";

// An icon next to the word, so the result does not rely on color.
const STATUS_ICONS = {
  [CHANGED]: "utility:check",
  [SKIPPED]: "utility:dash",
  [FAILED]: "utility:close",
  [WAITING]: "utility:clock",
  [STOPPED]: "utility:dash"
};

const ACTION_OPTIONS = [
  { label: "Give or change access", value: SET },
  { label: "Remove access", value: REMOVE }
];
const TYPE_OPTIONS = [
  { label: "Public group", value: "group" },
  { label: "Role", value: "role" },
  { label: "Role and subordinates", value: "roleAndSubordinates" },
  { label: "User", value: "user" }
];
const LEVEL_OPTIONS = [
  { label: "View", value: "view" },
  { label: "Edit", value: "edit" },
  { label: "Manage", value: "manage" }
];

const FOLDER_COLUMNS = [{ label: "Folder", fieldName: "label" }];
const RESULT_COLUMNS = [
  { label: "Folder", fieldName: "folder" },
  {
    label: "Result",
    fieldName: "status",
    cellAttributes: { iconName: { fieldName: "icon" } }
  },
  { label: "Details", fieldName: "details", wrapText: true }
];

export default class FolderSharing extends LightningElement {
  actionOptions = ACTION_OPTIONS;
  typeOptions = TYPE_OPTIONS;
  levelOptions = LEVEL_OPTIONS;
  folderColumns = FOLDER_COLUMNS;
  resultColumns = RESULT_COLUMNS;

  step = "choose";
  action = SET;
  shareType = "group";
  level = "view";
  searchTerm = "";
  matches = [];
  searched = false;
  recipient;
  folders = [];
  filterText = "";
  selectedIds = [];
  isLoading = false;
  errorMessage = "";

  reviewRows = [];
  backupFileName = "";

  resultRows = [];
  runState = "running";
  stopRequested = false;

  // Counts searches, so a slow answer for earlier typing is ignored.
  searchNumber = 0;

  connectedCallback() {
    getFolders()
      .then((folders) => {
        this.folders = folders;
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

  get isGiving() {
    return this.action === SET;
  }

  get noMatches() {
    return this.searched && !this.recipient && this.matches.length === 0;
  }

  get pickedText() {
    return this.recipient
      ? `Selected: ${this.recipient.label}`
      : "Pick a name from the list that appears as you type.";
  }

  get shownFolders() {
    const wanted = this.filterText.toLowerCase();
    return this.folders.filter((folder) =>
      folder.label.toLowerCase().includes(wanted)
    );
  }

  get folderSummary() {
    return `Folders · ${this.selectedIds.length} selected`;
  }

  get reviewLabel() {
    return `Review changes (${this.selectedIds.length})`;
  }

  get reviewDisabled() {
    return this.isLoading || !this.recipient || this.selectedIds.length === 0;
  }

  get reviewTitle() {
    const type = labelFor(TYPE_OPTIONS, this.shareType).toLowerCase();
    const who = `${this.recipient.label} (${type})`;
    const count = plural(this.reviewRows.length);
    return this.isGiving
      ? `Give ${who} ${labelFor(LEVEL_OPTIONS, this.level)} access to ${count}`
      : `Remove access for ${who} from ${count}`;
  }

  get changeCount() {
    return this.reviewRows.filter((row) => row.willChange).length;
  }

  get confirmLabel() {
    return `Change ${plural(this.changeCount)}`;
  }

  get confirmDisabled() {
    return !this.backupFileName || this.changeCount === 0;
  }

  get isRunning() {
    return this.runState === "running";
  }

  get stopLabel() {
    return this.stopRequested
      ? "Stopping after this batch..."
      : "Stop after this batch";
  }

  get processedCount() {
    return (
      this.countStatus(CHANGED) +
      this.countStatus(SKIPPED) +
      this.countStatus(FAILED)
    );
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
      return `Changing sharing... ${this.processedCount} of ${this.resultRows.length} folders processed`;
    }
    const totals = `${this.countStatus(CHANGED)} changed, ${this.countStatus(FAILED)} failed`;
    return this.runState === "stopped"
      ? `Stopped. ${totals}, ${this.countStatus(STOPPED)} not changed`
      : `${totals}, ${this.countStatus(SKIPPED)} skipped`;
  }

  get subtext() {
    if (this.runState === "running") {
      return `Folders are changed ${BATCH_SIZE} at a time. Keep this page open until it finishes.`;
    }
    const done = `${this.processedCount} of ${this.resultRows.length} processed`;
    return this.runState === "stopped"
      ? `${done} before it stopped. The other folders are as they were.`
      : done;
  }

  handleActionChange(event) {
    this.action = event.detail.value;
  }

  handleTypeChange(event) {
    this.shareType = event.detail.value;
    this.clearRecipient("");
  }

  handleLevelChange(event) {
    this.level = event.detail.value;
  }

  handleSearch(event) {
    this.clearRecipient(event.detail.value);
    const searchTerm = this.searchTerm.trim();
    if (searchTerm.length < 2) {
      return;
    }
    const search = this.searchNumber;
    findRecipients({ shareType: this.shareType, searchTerm })
      .then((matches) => {
        if (search === this.searchNumber) {
          this.matches = matches;
          this.searched = true;
        }
      })
      .catch((error) => {
        if (search === this.searchNumber) {
          this.errorMessage = reduceError(error);
        }
      });
  }

  clearRecipient(searchTerm) {
    this.searchNumber += 1;
    this.searchTerm = searchTerm;
    this.recipient = undefined;
    this.matches = [];
    this.searched = false;
    this.errorMessage = "";
  }

  handlePick(event) {
    const id = event.target.value;
    this.recipient = this.matches.find((match) => match.value === id);
    this.searchTerm = this.recipient.label;
    this.matches = [];
  }

  handleFilter(event) {
    this.filterText = event.detail.value;
  }

  // The table only knows about the rows it shows, so keep the ticks on filtered-out folders.
  handleRowSelection(event) {
    const shown = new Set(this.shownFolders.map((folder) => folder.value));
    this.selectedIds = [
      ...this.selectedIds.filter((id) => !shown.has(id)),
      ...event.detail.selectedRows.map((row) => row.value)
    ];
  }

  // Reads the current sharing of every selected folder, then shows what would change.
  handleReview() {
    this.isLoading = true;
    this.errorMessage = "";
    const found = [];
    return runInBatches(this.selectedIds, BATCH_SIZE, {
      send: (folderIds) => getSharing({ folderIds }),
      record: (batch, entries) => found.push(...entries),
      fail: (batch, error) => {
        this.errorMessage = reduceError(error);
      }
    }).then(() => {
      this.isLoading = false;
      if (!this.errorMessage) {
        this.reviewRows = found.map((entry) => this.toReviewRow(entry));
        this.backupFileName = "";
        this.step = "review";
      }
    });
  }

  toReviewRow(entry) {
    const shares = entry.shares || [];
    const existing = shares.find(
      (share) =>
        share.sharedWithId === this.recipient.value &&
        share.shareType === this.shareType
    );
    const row = {
      id: entry.folderId,
      folder: this.folderName(entry.folderId),
      shares,
      readError: entry.errorMessage,
      willChange: false
    };
    if (entry.errorMessage) {
      return {
        ...row,
        now: "Unknown",
        after: "Unknown",
        what: entry.errorMessage
      };
    }
    const now = existing
      ? labelFor(LEVEL_OPTIONS, existing.accessType)
      : "None";
    if (!this.isGiving) {
      return existing
        ? {
            ...row,
            now,
            after: "None",
            what: "Share removed",
            willChange: true
          }
        : {
            ...row,
            now,
            after: now,
            what: "Not shared with them, will be skipped",
            skipReason: "Not shared with them"
          };
    }
    const after = labelFor(LEVEL_OPTIONS, this.level);
    if (now === after) {
      return {
        ...row,
        now,
        after,
        what: "No change, will be skipped",
        skipReason: `Already ${after}`
      };
    }
    const what = existing ? "Level changed" : "Share added";
    return { ...row, now, after, what, willChange: true };
  }

  handleBack() {
    this.step = "choose";
  }

  handleDownloadSharing() {
    const fileName = `folder-sharing-${today()}.csv`;
    const records = this.reviewRows.flatMap((row) => {
      if (row.readError) {
        return [[row.folder, row.id, "(could not be read)", "", ""]];
      }
      if (row.shares.length === 0) {
        return [[row.folder, row.id, "(none)", "", ""]];
      }
      return row.shares.map((share) => [
        row.folder,
        row.id,
        share.sharedWithName,
        labelFor(TYPE_OPTIONS, share.shareType),
        labelFor(LEVEL_OPTIONS, share.accessType)
      ]);
    });
    const header = ["Folder", "Folder id", "Shared with", "Type", "Access"];
    this.download(fileName, toCsv(header, records));
    this.backupFileName = fileName;
  }

  handleDownloadResults() {
    const records = this.resultRows.map((row) => [
      row.folder,
      row.id,
      row.status,
      row.details
    ]);
    this.download(
      `folder-sharing-results-${today()}.csv`,
      toCsv(["Folder", "Folder id", "Result", "Details"], records)
    );
  }

  handleConfirm() {
    this.resultRows = this.reviewRows.map((row) => {
      if (row.readError) {
        return toResultRow(row, FAILED, row.readError);
      }
      return row.willChange
        ? toResultRow(row, WAITING, "")
        : toResultRow(row, SKIPPED, row.skipReason);
    });
    this.stopRequested = false;
    this.errorMessage = "";
    this.runState = "running";
    this.step = "results";
    this.processRows();
  }

  // Sends the folders that need a change, in batches, until done or stopped.
  processRows() {
    const toChange = this.reviewRows.filter((row) => row.willChange);
    return runInBatches(toChange, BATCH_SIZE, {
      send: (batch) =>
        changeSharing({
          folderIds: batch.map((row) => row.id),
          changeJson: JSON.stringify({
            removing: !this.isGiving,
            shareType: this.shareType,
            recipientId: this.recipient.value,
            accessType: this.isGiving ? this.level : null
          })
        }),
      record: (batch, results) => {
        const byId = new Map(results.map((item) => [item.folderId, item]));
        this.updateRows(
          batch.map((row) => {
            const result = byId.get(row.id);
            return result
              ? toResultRow(row, result.status, result.message)
              : toResultRow(
                  row,
                  FAILED,
                  "No result came back for this folder."
                );
          })
        );
      },
      fail: (batch, error) => {
        const message = reduceError(error);
        this.updateRows(batch.map((row) => toResultRow(row, FAILED, message)));
        this.errorMessage = `Stopped because of an error: ${message}`;
      },
      shouldStop: () => this.stopRequested
    }).then(() => this.finish());
  }

  handleStop() {
    this.stopRequested = true;
  }

  handleDone() {
    this.step = "choose";
    this.selectedIds = [];
    this.reviewRows = [];
    this.resultRows = [];
    this.errorMessage = "";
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
    const match = this.folders.find((folder) => folder.value === folderId);
    return match ? match.label : "Unknown folder";
  }

  download(fileName, csv) {
    const link = this.template.querySelector('[data-id="csvLink"]');
    downloadCsv(link, fileName, csv);
  }
}

function toResultRow(row, status, details) {
  return {
    id: row.id,
    folder: row.folder,
    status,
    icon: STATUS_ICONS[status],
    details
  };
}

function labelFor(options, value) {
  const match = options.find((option) => option.value === value);
  return match ? match.label : value;
}

function plural(count) {
  return `${count} ${count === 1 ? "folder" : "folders"}`;
}
