import { createElement } from "lwc";
import ReportDeleteFlow from "c/reportDeleteFlow";
import deleteReports from "@salesforce/apex/ReportDeleteController.deleteReports";

jest.mock(
  "@salesforce/apex/ReportDeleteController.deleteReports",
  () => ({ default: jest.fn() }),
  { virtual: true }
);

function makeRows(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `00O${String(i + 1).padStart(12, "0")}`,
    name: `Report ${i + 1}`,
    folderName: "Sales Reports",
    createdByLabel: i === 0 ? "Pat Lee (inactive)" : "Sam Patel",
    lastRunLabel: "Never run"
  }));
}

// Lets pending promise callbacks run, including long .then chains across batches.
function flushPromises(rounds = 100) {
  return rounds === 0
    ? Promise.resolve()
    : Promise.resolve().then(() => flushPromises(rounds - 1));
}

function mount(rows) {
  const element = createElement("c-report-delete-flow", {
    is: ReportDeleteFlow
  });
  element.rows = rows;
  document.body.appendChild(element);
  return element;
}

function byId(element, id) {
  return element.shadowRoot.querySelector(`[data-id="${id}"]`);
}

function table(element) {
  return element.shadowRoot.querySelector("lightning-datatable");
}

// Stands in for the browser's download: records what the link was set to.
function watchDownloads(element) {
  const link = byId(element, "csvLink");
  const downloads = [];
  link.click = () => {
    downloads.push({
      fileName: link.download,
      csv: decodeURIComponent(
        link.href.replace("data:text/csv;charset=utf-8,", "")
      )
    });
  };
  return downloads;
}

async function goToConfirm(element) {
  byId(element, "continue").click();
  await flushPromises();
}

async function confirmDelete(element) {
  byId(element, "download").click();
  await flushPromises();
  byId(element, "typed").dispatchEvent(
    new CustomEvent("change", { detail: { value: "DELETE" } })
  );
  await flushPromises();
  byId(element, "confirm").click();
  await flushPromises();
}

// Everything succeeds unless a report id is listed as failing.
function succeedExcept(failingIds = []) {
  deleteReports.mockImplementation(({ reportIds }) =>
    Promise.resolve(
      reportIds.map((id) => ({
        id,
        success: !failingIds.includes(id),
        message: failingIds.includes(id)
          ? "No access to the folder."
          : "Deleted"
      }))
    )
  );
}

describe("c-report-delete-flow", () => {
  afterEach(() => {
    while (document.body.firstChild) {
      document.body.removeChild(document.body.firstChild);
    }
    jest.clearAllMocks();
  });

  describe("preview", () => {
    it("shows how many reports will be deleted and what they are", async () => {
      const element = mount(makeRows(3));
      await flushPromises();

      expect(byId(element, "previewTitle").textContent).toBe(
        "You are about to delete 3 reports"
      );
      expect(table(element).data).toHaveLength(3);
      expect(table(element).data[0].createdByLabel).toBe("Pat Lee (inactive)");
    });

    it("says 1 report, not 1 reports", async () => {
      const element = mount(makeRows(1));
      await flushPromises();
      expect(byId(element, "previewTitle").textContent).toBe(
        "You are about to delete 1 report"
      );
    });

    it("goes back to the list without deleting anything", async () => {
      const element = mount(makeRows(2));
      await flushPromises();
      const handler = jest.fn();
      element.addEventListener("cancel", handler);

      byId(element, "backToList").click();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(deleteReports).not.toHaveBeenCalled();
    });
  });

  describe("back up and confirm", () => {
    it("keeps the confirm button off until the CSV is downloaded and DELETE is typed", async () => {
      const element = mount(makeRows(3));
      await flushPromises();
      await goToConfirm(element);

      expect(byId(element, "confirm").disabled).toBe(true);
      expect(byId(element, "confirm").label).toBe("Delete 3 reports");

      // Typing DELETE alone is not enough.
      byId(element, "typed").dispatchEvent(
        new CustomEvent("change", { detail: { value: "DELETE" } })
      );
      await flushPromises();
      expect(byId(element, "confirm").disabled).toBe(true);

      // Downloading alone is not enough either.
      byId(element, "typed").dispatchEvent(
        new CustomEvent("change", { detail: { value: "" } })
      );
      watchDownloads(element);
      byId(element, "download").click();
      await flushPromises();
      expect(byId(element, "confirm").disabled).toBe(true);

      // Both together switch it on.
      byId(element, "typed").dispatchEvent(
        new CustomEvent("change", { detail: { value: "DELETE" } })
      );
      await flushPromises();
      expect(byId(element, "confirm").disabled).toBe(false);
    });

    it("needs the exact word, in capitals", async () => {
      const element = mount(makeRows(2));
      await flushPromises();
      await goToConfirm(element);
      watchDownloads(element);
      byId(element, "download").click();

      byId(element, "typed").dispatchEvent(
        new CustomEvent("change", { detail: { value: "delete" } })
      );
      await flushPromises();
      expect(byId(element, "confirm").disabled).toBe(true);
    });

    it("downloads a CSV backup of exactly the reports to delete", async () => {
      const element = mount(makeRows(2));
      await flushPromises();
      await goToConfirm(element);
      const downloads = watchDownloads(element);

      byId(element, "download").click();
      await flushPromises();

      expect(downloads).toHaveLength(1);
      expect(downloads[0].fileName).toMatch(
        /^report-backup-\d{4}-\d{2}-\d{2}\.csv$/
      );
      const lines = downloads[0].csv.replace("﻿", "").split("\r\n");
      expect(lines[0]).toBe('"Id","Name","Folder","Created by","Last run"');
      expect(lines).toHaveLength(3);
      expect(lines[1]).toContain('"Report 1"');
      expect(lines[1]).toContain('"Pat Lee (inactive)"');
      expect(byId(element, "downloaded").textContent).toContain(
        downloads[0].fileName
      );
    });

    it("protects the CSV from spreadsheet formulas and keeps quotes intact", async () => {
      const rows = makeRows(2);
      rows[0].name = '=HYPERLINK("http://example.com")';
      rows[1].name = 'The "big" one, copy';
      const element = mount(rows);
      await flushPromises();
      await goToConfirm(element);
      const downloads = watchDownloads(element);

      byId(element, "download").click();
      await flushPromises();

      const csv = downloads[0].csv;
      expect(csv).toContain(`"'=HYPERLINK(""http://example.com"")"`);
      expect(csv).toContain('"The ""big"" one, copy"');
    });

    it("goes back to the preview", async () => {
      const element = mount(makeRows(2));
      await flushPromises();
      await goToConfirm(element);
      byId(element, "back").click();
      await flushPromises();
      expect(byId(element, "previewTitle")).not.toBeNull();
    });
  });

  describe("deleting", () => {
    it("deletes in batches of 25 and then shows the totals", async () => {
      succeedExcept();
      const rows = makeRows(60);
      const element = mount(rows);
      await flushPromises();
      await goToConfirm(element);
      watchDownloads(element);
      await confirmDelete(element);

      expect(deleteReports).toHaveBeenCalledTimes(3);
      expect(
        deleteReports.mock.calls.map((c) => c[0].reportIds.length)
      ).toEqual([25, 25, 10]);
      expect(byId(element, "headline").textContent).toBe(
        "60 deleted, 0 failed"
      );
      expect(byId(element, "subtext").textContent).toBe("60 of 60 processed");
      expect(byId(element, "stop")).toBeNull();
      expect(table(element).data.every((r) => r.status === "Deleted")).toBe(
        true
      );
    });

    it("shows the reason for a failure and keeps going", async () => {
      const rows = makeRows(30);
      succeedExcept([rows[2].id]);
      const element = mount(rows);
      await flushPromises();
      await goToConfirm(element);
      watchDownloads(element);
      await confirmDelete(element);

      expect(byId(element, "headline").textContent).toBe(
        "29 deleted, 1 failed"
      );
      const failed = table(element).data.find((r) => r.id === rows[2].id);
      expect(failed.status).toBe("Failed");
      expect(failed.details).toBe("No access to the folder.");
      expect(failed.statusClass).toBe("slds-text-color_error");
    });

    it("marks a report with no result as failed", async () => {
      deleteReports.mockResolvedValue([]);
      const element = mount(makeRows(1));
      await flushPromises();
      await goToConfirm(element);
      watchDownloads(element);
      await confirmDelete(element);

      expect(table(element).data[0].status).toBe("Failed");
      expect(table(element).data[0].details).toBe(
        "No result came back for this report."
      );
    });

    it("stops after the current batch and lists what was not deleted", async () => {
      let release;
      deleteReports.mockImplementationOnce(
        ({ reportIds }) =>
          new Promise((resolve) => {
            release = () =>
              resolve(
                reportIds.map((id) => ({
                  id,
                  success: true,
                  message: "Deleted"
                }))
              );
          })
      );
      const element = mount(makeRows(60));
      await flushPromises();
      await goToConfirm(element);
      watchDownloads(element);
      await confirmDelete(element);

      // The first batch is in flight. Click Stop, then let it finish.
      expect(byId(element, "headline").textContent).toBe(
        "Deleting reports... 0 of 60 processed"
      );
      byId(element, "stop").click();
      await flushPromises();
      expect(byId(element, "stop").label).toBe("Stopping after this batch...");
      release();
      await flushPromises();

      expect(deleteReports).toHaveBeenCalledTimes(1);
      expect(byId(element, "headline").textContent).toBe(
        "Stopped. 25 deleted, 0 failed, 35 not deleted"
      );
      const statuses = table(element).data.map((r) => r.status);
      expect(
        statuses.filter((s) => s === "Not deleted (stopped)")
      ).toHaveLength(35);
      expect(byId(element, "subtext").textContent).toContain(
        "25 of 60 processed before it stopped"
      );
    });

    it("stops when the call itself fails, and says why", async () => {
      deleteReports.mockRejectedValue({
        body: { message: "Credential problem." }
      });
      const element = mount(makeRows(60));
      await flushPromises();
      await goToConfirm(element);
      watchDownloads(element);
      await confirmDelete(element);

      expect(deleteReports).toHaveBeenCalledTimes(1);
      expect(byId(element, "error").textContent).toBe(
        "Stopped because of an error: Credential problem."
      );
      expect(byId(element, "headline").textContent).toBe(
        "Stopped. 0 deleted, 25 failed, 35 not deleted"
      );
    });

    it("shows a progress bar that fills as batches finish", async () => {
      succeedExcept();
      const element = mount(makeRows(50));
      await flushPromises();
      await goToConfirm(element);
      watchDownloads(element);
      await confirmDelete(element);

      const bar = element.shadowRoot.querySelector(".slds-progress-bar__value");
      expect(bar.style.width).toBe("100%");
      expect(bar.className).toContain("slds-progress-bar__value_success");
    });
  });

  describe("results", () => {
    it("downloads a results CSV with each report's outcome", async () => {
      const rows = makeRows(2);
      succeedExcept([rows[1].id]);
      const element = mount(rows);
      await flushPromises();
      await goToConfirm(element);
      const downloads = watchDownloads(element);
      await confirmDelete(element);

      byId(element, "downloadResults").click();
      await flushPromises();

      const results = downloads[downloads.length - 1];
      expect(results.fileName).toMatch(/^report-delete-results-/);
      const lines = results.csv.replace("﻿", "").split("\r\n");
      expect(lines[0]).toBe('"Id","Name","Result","Details"');
      expect(lines[1]).toContain('"Deleted"');
      expect(lines[2]).toContain('"Failed","No access to the folder."');
    });

    it("tells the finder when the admin goes back", async () => {
      succeedExcept();
      const element = mount(makeRows(1));
      await flushPromises();
      await goToConfirm(element);
      watchDownloads(element);
      await confirmDelete(element);
      const handler = jest.fn();
      element.addEventListener("done", handler);

      byId(element, "done").click();

      expect(handler).toHaveBeenCalledTimes(1);
    });
  });
});
