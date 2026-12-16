import { createElement } from "lwc";
import ReportMover from "c/reportMover";
import findReports from "@salesforce/apex/ReportFinderController.findReports";
import getFolders from "@salesforce/apex/ReportFinderController.getFolders";
import moveReports from "@salesforce/apex/ReportMoveController.moveReports";

jest.mock(
  "@salesforce/apex/ReportFinderController.findReports",
  () => ({ default: jest.fn() }),
  { virtual: true }
);
jest.mock(
  "@salesforce/apex/ReportFinderController.getFolders",
  () => ({ default: jest.fn() }),
  { virtual: true }
);
jest.mock(
  "@salesforce/apex/ReportMoveController.moveReports",
  () => ({ default: jest.fn() }),
  { virtual: true }
);

const FOLDERS = [
  { label: "Sales Reports", value: "from" },
  { label: "Archive", value: "to" },
  { label: "Public Reports", value: "public" }
];

function makeRows(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `id${i + 1}`,
    name: `Report ${i + 1}`,
    createdByName: "Pat Lee",
    createdByInactive: i === 0,
    lastRunDate: i === 1 ? "2025-03-03T10:00:00.000Z" : null
  }));
}

function flushPromises(rounds = 100) {
  return rounds === 0
    ? Promise.resolve()
    : Promise.resolve().then(() => flushPromises(rounds - 1));
}

// What the source and destination folders hold.
function folderContents(source, destination = []) {
  findReports.mockImplementation(({ filterJson }) =>
    Promise.resolve({
      rows: JSON.parse(filterJson).folderId === "from" ? source : destination,
      limitReached: false
    })
  );
}

function succeedExcept(failing = []) {
  moveReports.mockImplementation(({ reportIds }) =>
    Promise.resolve(
      reportIds.map((id) => ({
        id,
        success: !failing.includes(id),
        message: failing.includes(id) ? "No access." : "Moved"
      }))
    )
  );
}

async function mount() {
  const element = createElement("c-report-mover", { is: ReportMover });
  document.body.appendChild(element);
  await flushPromises();
  return element;
}

const byId = (element, id) =>
  element.shadowRoot.querySelector(`[data-id="${id}"]`);
const table = (element) =>
  element.shadowRoot.querySelector("lightning-datatable");

async function choose(element, id, value) {
  byId(element, id).dispatchEvent(
    new CustomEvent("change", { detail: { value } })
  );
  await flushPromises();
}

async function click(element, id) {
  byId(element, id).click();
  await flushPromises();
}

function watchDownloads(element) {
  const link = byId(element, "csvLink");
  const downloads = [];
  link.click = () => {
    downloads.push({
      fileName: link.download,
      csv: decodeURIComponent(link.href.split("utf-8,")[1])
    });
  };
  return downloads;
}

async function toReview(element) {
  await choose(element, "from", "from");
  await choose(element, "to", "to");
  await click(element, "review");
}

async function runMove(element) {
  await toReview(element);
  const downloads = watchDownloads(element);
  await click(element, "download");
  await click(element, "confirm");
  return downloads;
}

describe("c-report-mover", () => {
  beforeEach(() => {
    getFolders.mockResolvedValue(FOLDERS);
    folderContents(makeRows(3));
    succeedExcept();
  });

  afterEach(() => {
    while (document.body.firstChild) {
      document.body.removeChild(document.body.firstChild);
    }
    jest.clearAllMocks();
  });

  it("does not offer the source folder as the destination", async () => {
    const element = await mount();
    await choose(element, "from", "from");
    expect(byId(element, "to").options.map((o) => o.value)).toEqual([
      "to",
      "public"
    ]);
  });

  it("clears the destination if it becomes the source", async () => {
    const element = await mount();
    await choose(element, "to", "to");
    await choose(element, "from", "to");
    expect(byId(element, "to").value).toBeUndefined();
  });

  it("ticks every report in the source folder", async () => {
    const element = await mount();
    await choose(element, "from", "from");

    expect(table(element).selectedRows).toEqual(["id1", "id2", "id3"]);
    expect(byId(element, "summary").textContent).toBe(
      "3 reports in Sales Reports · 3 selected"
    );
    expect(byId(element, "review").disabled).toBe(true);
    await choose(element, "to", "to");
    expect(byId(element, "review").disabled).toBe(false);
  });

  it("turns Review off when nothing is ticked", async () => {
    const element = await mount();
    await choose(element, "from", "from");
    await choose(element, "to", "to");
    table(element).dispatchEvent(
      new CustomEvent("rowselection", { detail: { selectedRows: [] } })
    );
    await flushPromises();
    expect(byId(element, "review").disabled).toBe(true);
  });

  it("says when the folder is empty", async () => {
    folderContents([]);
    const element = await mount();
    await choose(element, "from", "from");
    expect(byId(element, "empty").textContent).toBe(
      "There are no reports in this folder."
    );
  });

  it("ignores a slow answer for a folder picked earlier", async () => {
    let releaseFirst;
    findReports
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            releaseFirst = resolve;
          })
      )
      .mockResolvedValueOnce({ rows: makeRows(1), limitReached: false });
    const element = await mount();
    await choose(element, "from", "from");
    await choose(element, "from", "public");
    releaseFirst({ rows: makeRows(3), limitReached: false });
    await flushPromises();
    expect(table(element).data).toHaveLength(1);
  });

  it("shows an error if the reports cannot load", async () => {
    findReports.mockRejectedValue({ body: { message: "Search failed." } });
    const element = await mount();
    await choose(element, "from", "from");
    expect(byId(element, "error").textContent).toBe("Search failed.");
  });

  it("shows an error if the folders cannot load", async () => {
    getFolders.mockRejectedValue({ message: "No folders." });
    const element = await mount();
    expect(byId(element, "error").textContent).toBe("No folders.");
  });

  it("warns about names that already exist in the destination", async () => {
    folderContents(makeRows(3), [{ id: "x", name: "REPORT 2" }]);
    const element = await mount();
    await toReview(element);

    expect(byId(element, "reviewTitle").textContent).toBe(
      "Move 3 reports from Sales Reports to Archive"
    );
    expect(byId(element, "duplicates").textContent).toContain(
      "1 name already exists in Archive."
    );
    expect(element.shadowRoot.querySelectorAll("lightning-badge")).toHaveLength(
      1
    );
  });

  it("keeps Move off until the list is downloaded, with the old dates in it", async () => {
    const element = await mount();
    await toReview(element);
    expect(byId(element, "confirm").disabled).toBe(true);

    const downloads = watchDownloads(element);
    await click(element, "download");

    expect(byId(element, "confirm").disabled).toBe(false);
    expect(downloads[0].fileName).toMatch(
      /^report-move-\d{4}-\d{2}-\d{2}\.csv$/
    );
    expect(downloads[0].csv).toContain('"Last run before move"');
    expect(downloads[0].csv).toContain("2025");
    expect(downloads[0].csv).toContain('"Pat Lee (inactive)"');
    expect(moveReports).not.toHaveBeenCalled();
  });

  it("goes back from review without moving", async () => {
    const element = await mount();
    await toReview(element);
    await click(element, "back");
    expect(table(element)).not.toBeNull();
    expect(moveReports).not.toHaveBeenCalled();
  });

  it("moves in batches of 10 to the chosen folder", async () => {
    folderContents(makeRows(23));
    const element = await mount();
    await runMove(element);

    expect(moveReports.mock.calls.map((c) => c[0].reportIds.length)).toEqual([
      10, 10, 3
    ]);
    expect(moveReports.mock.calls[0][0].targetFolderId).toBe("to");
    expect(byId(element, "headline").textContent).toBe("23 moved, 0 failed");
  });

  it("shows failures with their reason, and a results CSV", async () => {
    succeedExcept(["id2"]);
    const element = await mount();
    const downloads = await runMove(element);

    expect(byId(element, "headline").textContent).toBe("2 moved, 1 failed");
    const failed = table(element).data[1];
    expect(failed.status).toBe("Failed");
    expect(failed.details).toBe("No access.");
    await click(element, "downloadResults");
    expect(downloads[downloads.length - 1].csv).toContain(
      '"Failed","No access."'
    );
  });

  it("marks a report with no result as failed", async () => {
    moveReports.mockResolvedValue([]);
    const element = await mount();
    await runMove(element);
    expect(table(element).data[0].details).toBe(
      "No result came back for this report."
    );
  });

  it("stops after the current batch", async () => {
    folderContents(makeRows(25));
    let release;
    moveReports.mockImplementationOnce(
      ({ reportIds }) =>
        new Promise((resolve) => {
          release = () =>
            resolve(reportIds.map((id) => ({ id, success: true })));
        })
    );
    const element = await mount();
    await runMove(element);
    await click(element, "stop");
    expect(byId(element, "stop").label).toBe("Stopping after this batch...");
    release();
    await flushPromises();

    expect(moveReports).toHaveBeenCalledTimes(1);
    expect(byId(element, "headline").textContent).toBe(
      "Stopped. 10 moved, 0 failed, 15 not moved"
    );
  });

  it("stops when the call itself fails", async () => {
    folderContents(makeRows(15));
    moveReports.mockRejectedValue({ body: { message: "Credential problem." } });
    const element = await mount();
    await runMove(element);

    expect(moveReports).toHaveBeenCalledTimes(1);
    expect(byId(element, "error").textContent).toBe(
      "Stopped because of an error: Credential problem."
    );
    expect(byId(element, "headline").textContent).toBe(
      "Stopped. 0 moved, 10 failed, 5 not moved"
    );
  });

  it("reloads the source folder after going back", async () => {
    const element = await mount();
    await runMove(element);
    folderContents([]);
    await click(element, "done");
    expect(byId(element, "empty")).not.toBeNull();
  });
});
