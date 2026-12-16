import { createElement } from "lwc";
import FolderSharing from "c/folderSharing";
import getFolders from "@salesforce/apex/ReportSharingController.getFolders";
import findRecipients from "@salesforce/apex/ReportSharingController.findRecipients";
import getSharing from "@salesforce/apex/ReportSharingController.getSharing";
import changeSharing from "@salesforce/apex/ReportSharingController.changeSharing";

jest.mock(
  "@salesforce/apex/ReportSharingController.getFolders",
  () => ({ default: jest.fn() }),
  { virtual: true }
);
jest.mock(
  "@salesforce/apex/ReportSharingController.findRecipients",
  () => ({ default: jest.fn() }),
  { virtual: true }
);
jest.mock(
  "@salesforce/apex/ReportSharingController.getSharing",
  () => ({ default: jest.fn() }),
  { virtual: true }
);
jest.mock(
  "@salesforce/apex/ReportSharingController.changeSharing",
  () => ({ default: jest.fn() }),
  { virtual: true }
);

const MANAGERS = { value: "g1", label: "Sales Managers" };

function makeFolders(count) {
  return Array.from({ length: count }, (_, i) => ({
    value: `f${i + 1}`,
    label: `Folder ${i + 1}`
  }));
}

const share = (accessType) => ({
  shareId: "s1",
  shareType: "group",
  sharedWithId: "g1",
  sharedWithName: "Sales Managers",
  accessType
});

function flushPromises(rounds = 100) {
  return rounds === 0
    ? Promise.resolve()
    : Promise.resolve().then(() => flushPromises(rounds - 1));
}

// sharesById says what each folder is shared with now.
function currentSharing(sharesById = {}, errors = {}) {
  getSharing.mockImplementation(({ folderIds }) =>
    Promise.resolve(
      folderIds.map((folderId) => ({
        folderId,
        shares: sharesById[folderId] || [],
        errorMessage: errors[folderId]
      }))
    )
  );
}

function succeedExcept(failing = []) {
  changeSharing.mockImplementation(({ folderIds }) =>
    Promise.resolve(
      folderIds.map((folderId) => ({
        folderId,
        status: failing.includes(folderId) ? "Failed" : "Changed",
        message: failing.includes(folderId) ? "No access." : "Share added"
      }))
    )
  );
}

async function mount() {
  const element = createElement("c-folder-sharing", { is: FolderSharing });
  document.body.appendChild(element);
  await flushPromises();
  return element;
}

const byId = (element, id) =>
  element.shadowRoot.querySelector(`[data-id="${id}"]`);
const table = (element) =>
  element.shadowRoot.querySelector("lightning-datatable");
const rows = (element) =>
  Array.from(element.shadowRoot.querySelectorAll("tbody tr")).map((tr) =>
    Array.from(tr.querySelectorAll("td")).map((td) => td.textContent)
  );

async function change(element, id, value) {
  byId(element, id).dispatchEvent(
    new CustomEvent("change", { detail: { value } })
  );
  await flushPromises();
}

async function click(element, id) {
  byId(element, id).click();
  await flushPromises();
}

async function tick(element, ids) {
  table(element).dispatchEvent(
    new CustomEvent("rowselection", {
      detail: { selectedRows: ids.map((value) => ({ value })) }
    })
  );
  await flushPromises();
}

async function pickRecipient(element) {
  await change(element, "name", "Sal");
  element.shadowRoot.querySelector("lightning-button.match").click();
  await flushPromises();
}

async function toReview(element, ids) {
  await pickRecipient(element);
  await tick(element, ids);
  await click(element, "review");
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

async function run(element, ids) {
  await toReview(element, ids);
  const downloads = watchDownloads(element);
  await click(element, "download");
  await click(element, "confirm");
  return downloads;
}

describe("c-folder-sharing", () => {
  beforeEach(() => {
    getFolders.mockResolvedValue(makeFolders(3));
    findRecipients.mockResolvedValue([MANAGERS]);
    currentSharing();
    succeedExcept();
  });

  afterEach(() => {
    while (document.body.firstChild) {
      document.body.removeChild(document.body.firstChild);
    }
    jest.clearAllMocks();
  });

  it("starts with nothing ticked and Review off", async () => {
    const element = await mount();
    expect(table(element).selectedRows).toEqual([]);
    expect(byId(element, "review").disabled).toBe(true);
  });

  it("needs both a picked name and a folder before Review turns on", async () => {
    const element = await mount();
    await tick(element, ["f1"]);
    expect(byId(element, "review").disabled).toBe(true);
    await pickRecipient(element);
    expect(byId(element, "picked").textContent).toContain("Sales Managers");
    expect(byId(element, "review").disabled).toBe(false);
  });

  it("searches only from two letters, with the chosen type", async () => {
    const element = await mount();
    await change(element, "name", "S");
    expect(findRecipients).not.toHaveBeenCalled();
    await change(element, "type", "role");
    await change(element, "name", "CE");
    expect(findRecipients).toHaveBeenCalledWith({
      shareType: "role",
      searchTerm: "CE"
    });
  });

  it("says when no names match, and shows search errors", async () => {
    findRecipients.mockResolvedValueOnce([]);
    const element = await mount();
    await change(element, "name", "zz");
    expect(byId(element, "noMatches")).not.toBeNull();

    findRecipients.mockRejectedValueOnce({ message: "Search failed." });
    await change(element, "name", "zzz");
    expect(byId(element, "error").textContent).toBe("Search failed.");
  });

  it("forgets the picked name when the type changes", async () => {
    const element = await mount();
    await pickRecipient(element);
    await change(element, "type", "user");
    expect(byId(element, "picked").textContent).toContain("Pick a name");
  });

  it("keeps ticks on folders hidden by the filter", async () => {
    const element = await mount();
    await tick(element, ["f1"]);
    await change(element, "filter", "folder 2");
    expect(table(element).data).toHaveLength(1);
    await tick(element, ["f2"]);
    expect(byId(element, "summary").textContent).toBe("Folders · 2 selected");
  });

  it("hides the level when removing", async () => {
    const element = await mount();
    await change(element, "action", "remove");
    expect(byId(element, "level")).toBeNull();
  });

  it("reviews add, change and skip for each folder", async () => {
    currentSharing({ f2: [share("view")], f3: [share("edit")] });
    const element = await mount();
    await change(element, "level", "edit");
    await toReview(element, ["f1", "f2", "f3"]);

    expect(byId(element, "reviewTitle").textContent).toBe(
      "Give Sales Managers (public group) Edit access to 3 folders"
    );
    expect(rows(element)).toEqual([
      ["Folder 1", "None", "Edit", "Share added"],
      ["Folder 2", "View", "Edit", "Level changed"],
      ["Folder 3", "Edit", "Edit", "No change, will be skipped"]
    ]);
    expect(byId(element, "confirm").label).toBe("Change 2 folders");
    expect(changeSharing).not.toHaveBeenCalled();
  });

  it("reviews removals and unreadable folders", async () => {
    currentSharing({ f1: [share("view")] }, { f3: "Not allowed." });
    const element = await mount();
    await change(element, "action", "remove");
    await toReview(element, ["f1", "f2", "f3"]);

    expect(byId(element, "reviewTitle").textContent).toBe(
      "Remove access for Sales Managers (public group) from 3 folders"
    );
    expect(rows(element).map((r) => r[3])).toEqual([
      "Share removed",
      "Not shared with them, will be skipped",
      "Not allowed."
    ]);
    expect(byId(element, "confirm").label).toBe("Change 1 folder");
  });

  it("keeps the change button off until the current sharing is downloaded", async () => {
    currentSharing({ f2: [share("view")] }, { f3: "Not allowed." });
    const element = await mount();
    await change(element, "level", "manage");
    await toReview(element, ["f1", "f2", "f3"]);
    expect(byId(element, "confirm").disabled).toBe(true);

    const downloads = watchDownloads(element);
    await click(element, "download");

    expect(byId(element, "confirm").disabled).toBe(false);
    expect(downloads[0].csv).toContain('"Folder 1","f1","(none)"');
    expect(downloads[0].csv).toContain(
      '"Folder 2","f2","Sales Managers","Public group","View"'
    );
    expect(downloads[0].csv).toContain('"Folder 3","f3","(could not be read)"');
  });

  it("keeps the change button off when nothing would change", async () => {
    currentSharing({ f1: [share("view")] });
    const element = await mount();
    await toReview(element, ["f1"]);
    watchDownloads(element);
    await click(element, "download");
    expect(byId(element, "confirm").disabled).toBe(true);
    await click(element, "back");
    expect(table(element)).not.toBeNull();
  });

  it("stays on the first step if the sharing cannot be read", async () => {
    getSharing.mockRejectedValue({ body: { message: "Read failed." } });
    const element = await mount();
    await toReview(element, ["f1"]);
    expect(byId(element, "error").textContent).toBe("Read failed.");
    expect(byId(element, "reviewTitle")).toBeNull();
  });

  it("changes only what needs it, in batches of 10, and totals the results", async () => {
    getFolders.mockResolvedValue(makeFolders(24));
    currentSharing({ f1: [share("view")] });
    succeedExcept(["f5"]);
    const element = await mount();
    const ids = makeFolders(24).map((f) => f.value);
    const downloads = await run(element, ids);

    expect(getSharing).toHaveBeenCalledTimes(3);
    expect(changeSharing.mock.calls.map((c) => c[0].folderIds.length)).toEqual([
      10, 10, 3
    ]);
    expect(JSON.parse(changeSharing.mock.calls[0][0].changeJson)).toEqual({
      removing: false,
      shareType: "group",
      recipientId: "g1",
      accessType: "view"
    });
    // The ids are their own parameter, and the rest is JSON text: a nested object was lost on the way to Apex.
    expect(changeSharing.mock.calls[0][0].folderIds).toHaveLength(10);
    expect(byId(element, "headline").textContent).toBe(
      "22 changed, 1 failed, 1 skipped"
    );
    await click(element, "downloadResults");
    expect(downloads[downloads.length - 1].csv).toContain(
      '"Folder 5","f5","Failed","No access."'
    );
  });

  it("marks a folder with no result as failed", async () => {
    changeSharing.mockResolvedValue([]);
    const element = await mount();
    await run(element, ["f1"]);
    expect(table(element).data[0].details).toBe(
      "No result came back for this folder."
    );
  });

  it("stops after the current batch", async () => {
    getFolders.mockResolvedValue(makeFolders(15));
    let release;
    changeSharing.mockImplementationOnce(
      ({ folderIds }) =>
        new Promise((resolve) => {
          release = () =>
            resolve(
              folderIds.map((folderId) => ({
                folderId,
                status: "Changed"
              }))
            );
        })
    );
    const element = await mount();
    await run(
      element,
      makeFolders(15).map((f) => f.value)
    );
    await click(element, "stop");
    release();
    await flushPromises();

    expect(changeSharing).toHaveBeenCalledTimes(1);
    expect(byId(element, "headline").textContent).toBe(
      "Stopped. 10 changed, 0 failed, 5 not changed"
    );
  });

  it("stops when the call itself fails, then can start again", async () => {
    changeSharing.mockRejectedValue({
      body: { message: "Credential problem." }
    });
    const element = await mount();
    await run(element, ["f1"]);
    expect(byId(element, "error").textContent).toBe(
      "Stopped because of an error: Credential problem."
    );
    await click(element, "done");
    expect(byId(element, "summary").textContent).toBe("Folders · 0 selected");
  });

  it("shows an error if the folders cannot load", async () => {
    getFolders.mockRejectedValue({ message: "No folders." });
    const element = await mount();
    expect(byId(element, "error").textContent).toBe("No folders.");
  });
});
