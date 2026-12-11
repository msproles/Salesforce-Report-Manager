import { createElement } from "lwc";
import ReportFinder from "c/reportFinder";
import findReports from "@salesforce/apex/ReportFinderController.findReports";
import getFolders from "@salesforce/apex/ReportFinderController.getFolders";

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

const FOLDERS = [
  { label: "Public Reports", value: "00D000000000001" },
  { label: "Sales Reports", value: "00l000000000001" }
];

const ROWS = [
  {
    id: "00O000000000001",
    name: "Old Pipeline",
    folderName: "Sales Reports",
    createdByName: "Pat Lee",
    createdByInactive: true,
    lastRunDate: "2025-03-03T10:00:00.000Z"
  },
  {
    id: "00O000000000002",
    name: "Never Run",
    folderName: "Service Reports",
    createdByName: "Sam Patel",
    createdByInactive: false,
    lastRunDate: null
  }
];

// Lets pending promise callbacks run, including the .then/.catch/.finally chains in the component.
function flushPromises(rounds = 10) {
  return rounds === 0
    ? Promise.resolve()
    : Promise.resolve().then(() => flushPromises(rounds - 1));
}

function mount() {
  const element = createElement("c-report-finder", { is: ReportFinder });
  document.body.appendChild(element);
  return element;
}

function byId(element, id) {
  return element.shadowRoot.querySelector(`[data-id="${id}"]`);
}

function change(element, id, detail) {
  byId(element, id).dispatchEvent(new CustomEvent("change", { detail }));
}

function select(element, selectedRows) {
  element.shadowRoot
    .querySelector("lightning-datatable")
    .dispatchEvent(
      new CustomEvent("rowselection", { detail: { selectedRows } })
    );
}

async function find(element) {
  byId(element, "find").click();
  await flushPromises();
}

describe("c-report-finder", () => {
  beforeEach(() => {
    getFolders.mockResolvedValue(FOLDERS);
    findReports.mockResolvedValue({ rows: ROWS, limitReached: false });
  });

  afterEach(() => {
    while (document.body.firstChild) {
      document.body.removeChild(document.body.firstChild);
    }
    jest.clearAllMocks();
  });

  it("starts with 6 months, never run included, and no results", async () => {
    const element = mount();
    await flushPromises();

    expect(byId(element, "months").value).toBe("6");
    expect(byId(element, "neverRun").checked).toBe(true);
    expect(byId(element, "inactive").checked).toBe(false);
    expect(byId(element, "summary")).toBeNull();
    expect(findReports).not.toHaveBeenCalled();
  });

  it("puts All folders first, then the folders from the org", async () => {
    const element = mount();
    await flushPromises();

    const labels = byId(element, "folder").options.map((o) => o.label);
    expect(labels).toEqual(["All folders", "Public Reports", "Sales Reports"]);
  });

  it("shows an error if the folders cannot load", async () => {
    getFolders.mockRejectedValue({ body: { message: "No access" } });
    const element = mount();
    await flushPromises();

    expect(byId(element, "error").textContent).toBe("No access");
  });

  it("searches with the default filters", async () => {
    const element = mount();
    await flushPromises();
    await find(element);

    expect(findReports).toHaveBeenCalledWith({
      filter: {
        monthsNotRun: 6,
        includeNeverRun: true,
        createdByInactiveOnly: false,
        folderId: null
      }
    });
  });

  it("sends the chosen filters", async () => {
    const element = mount();
    await flushPromises();
    change(element, "months", { value: "12" });
    change(element, "folder", { value: "00l000000000001" });
    change(element, "neverRun", { checked: false });
    change(element, "inactive", { checked: true });
    await find(element);

    expect(findReports).toHaveBeenCalledWith({
      filter: {
        monthsNotRun: 12,
        includeNeverRun: false,
        createdByInactiveOnly: true,
        folderId: "00l000000000001"
      }
    });
  });

  it("sends no date filter for Any time", async () => {
    const element = mount();
    await flushPromises();
    change(element, "months", { value: "any" });
    await find(element);

    expect(findReports.mock.calls[0][0].filter.monthsNotRun).toBeNull();
  });

  it("uses the custom number of months", async () => {
    const element = mount();
    await flushPromises();
    change(element, "months", { value: "custom" });
    await flushPromises();
    change(element, "customMonths", { value: "18" });
    await find(element);

    expect(findReports.mock.calls[0][0].filter.monthsNotRun).toBe(18);
  });

  it("does not search when the custom months are not valid", async () => {
    const element = mount();
    await flushPromises();
    change(element, "months", { value: "custom" });
    await flushPromises();
    change(element, "customMonths", { value: "0" });
    await find(element);

    expect(findReports).not.toHaveBeenCalled();
    expect(byId(element, "customMonthsError").textContent).toBe(
      "Enter a whole number of months, 1 or more."
    );
  });

  it("shows the count and the rows with friendly text", async () => {
    const element = mount();
    await flushPromises();
    await find(element);

    expect(byId(element, "summary").textContent).toBe(
      "2 reports found · 0 selected"
    );
    const table = element.shadowRoot.querySelector("lightning-datatable");
    expect(table.data).toHaveLength(2);
    expect(table.data[0].url).toBe("/lightning/r/Report/00O000000000001/view");
    expect(table.data[0].createdByLabel).toBe("Pat Lee (inactive)");
    expect(table.data[1].createdByLabel).toBe("Sam Patel");
    expect(table.data[1].lastRunLabel).toBe("Never run");
  });

  it("says so when nothing matches", async () => {
    findReports.mockResolvedValue({ rows: [], limitReached: false });
    const element = mount();
    await flushPromises();
    await find(element);

    expect(byId(element, "empty").textContent).toBe(
      "No reports match these filters."
    );
    expect(element.shadowRoot.querySelector("lightning-datatable")).toBeNull();
  });

  it("warns when the search hit the row limit", async () => {
    findReports.mockResolvedValue({ rows: ROWS, limitReached: true });
    const element = mount();
    await flushPromises();
    await find(element);

    expect(byId(element, "limit").textContent).toContain("first 2000 reports");
  });

  it("shows the error message when the search fails", async () => {
    findReports.mockRejectedValue({
      body: { message: "Months must be 1 or more." }
    });
    const element = mount();
    await flushPromises();
    await find(element);

    expect(byId(element, "error").textContent).toBe(
      "Months must be 1 or more."
    );
    expect(element.shadowRoot.querySelector("lightning-datatable")).toBeNull();
  });

  it("keeps delete switched off until a report is selected", async () => {
    const element = mount();
    await flushPromises();
    await find(element);

    expect(byId(element, "delete").label).toBe("Delete selected (0)");
    expect(byId(element, "delete").disabled).toBe(true);
  });

  it("counts selected rows and switches delete on", async () => {
    const element = mount();
    await flushPromises();
    await find(element);

    select(element, [ROWS[0], ROWS[1]]);
    await flushPromises();

    expect(byId(element, "summary").textContent).toBe(
      "2 reports found · 2 selected"
    );
    expect(byId(element, "delete").label).toBe("Delete selected (2)");
    expect(byId(element, "delete").disabled).toBe(false);
  });

  it("opens the delete flow with only the selected reports", async () => {
    const element = mount();
    await flushPromises();
    await find(element);
    select(element, [ROWS[1]]);
    await flushPromises();
    byId(element, "delete").click();
    await flushPromises();

    const flow = element.shadowRoot.querySelector("c-report-delete-flow");
    expect(flow).not.toBeNull();
    expect(flow.rows.map((r) => r.id)).toEqual(["00O000000000002"]);
    expect(element.shadowRoot.querySelector("lightning-datatable")).toBeNull();
  });

  it("goes back to the same list and selection when the delete flow is cancelled", async () => {
    const element = mount();
    await flushPromises();
    await find(element);
    select(element, [ROWS[0]]);
    await flushPromises();
    byId(element, "delete").click();
    await flushPromises();

    element.shadowRoot
      .querySelector("c-report-delete-flow")
      .dispatchEvent(new CustomEvent("cancel"));
    await flushPromises();

    expect(element.shadowRoot.querySelector("c-report-delete-flow")).toBeNull();
    expect(byId(element, "summary").textContent).toBe(
      "2 reports found · 1 selected"
    );
    expect(findReports).toHaveBeenCalledTimes(1);
  });

  it("searches again when the delete flow is done", async () => {
    const element = mount();
    await flushPromises();
    await find(element);
    select(element, [ROWS[0]]);
    await flushPromises();
    byId(element, "delete").click();
    await flushPromises();

    findReports.mockResolvedValue({ rows: [ROWS[1]], limitReached: false });
    element.shadowRoot
      .querySelector("c-report-delete-flow")
      .dispatchEvent(new CustomEvent("done"));
    await flushPromises();

    expect(findReports).toHaveBeenCalledTimes(2);
    expect(element.shadowRoot.querySelector("c-report-delete-flow")).toBeNull();
    expect(byId(element, "summary").textContent).toBe(
      "1 report found · 0 selected"
    );
  });

  it("sorts never-run reports first, then by date, and reverses", async () => {
    const element = mount();
    await flushPromises();
    await find(element);

    const table = element.shadowRoot.querySelector("lightning-datatable");
    table.dispatchEvent(
      new CustomEvent("sort", {
        detail: { fieldName: "lastRunLabel", sortDirection: "asc" }
      })
    );
    await flushPromises();
    expect(table.data.map((r) => r.name)).toEqual([
      "Never Run",
      "Old Pipeline"
    ]);

    table.dispatchEvent(
      new CustomEvent("sort", {
        detail: { fieldName: "lastRunLabel", sortDirection: "desc" }
      })
    );
    await flushPromises();
    expect(table.data.map((r) => r.name)).toEqual([
      "Old Pipeline",
      "Never Run"
    ]);
  });

  it("sorts text columns without caring about case", async () => {
    findReports.mockResolvedValue({
      rows: [
        { ...ROWS[0], id: "1", name: "banana" },
        { ...ROWS[1], id: "2", name: "Apple" }
      ],
      limitReached: false
    });
    const element = mount();
    await flushPromises();
    await find(element);

    const table = element.shadowRoot.querySelector("lightning-datatable");
    table.dispatchEvent(
      new CustomEvent("sort", {
        detail: { fieldName: "url", sortDirection: "asc" }
      })
    );
    await flushPromises();
    expect(table.data.map((r) => r.name)).toEqual(["Apple", "banana"]);
  });

  it("puts everything back when Reset is clicked", async () => {
    const element = mount();
    await flushPromises();
    change(element, "months", { value: "any" });
    change(element, "inactive", { checked: true });
    await find(element);
    byId(element, "reset").click();
    await flushPromises();

    expect(byId(element, "months").value).toBe("6");
    expect(byId(element, "inactive").checked).toBe(false);
    expect(byId(element, "summary")).toBeNull();
  });
});
