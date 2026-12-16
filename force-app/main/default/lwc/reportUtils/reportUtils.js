// Small helpers shared by the Report Manager screens.

// Tells Excel the file is UTF-8, so names with accents show correctly.
const BOM = String.fromCharCode(0xfeff);

export function toCsv(header, records) {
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

// Saves the CSV using a hidden link that lives in the component's own template.
export function downloadCsv(link, fileName, csv) {
  link.href = `data:text/csv;charset=utf-8,${encodeURIComponent(BOM + csv)}`;
  link.download = fileName;
  link.click();
}

export function today() {
  return new Date().toISOString().slice(0, 10);
}

export function formatLastRun(value) {
  return value
    ? new Date(value).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric"
      })
    : "Never run";
}

export function reduceError(error) {
  return (
    error?.body?.message || error?.message || "Something went wrong. Try again."
  );
}
