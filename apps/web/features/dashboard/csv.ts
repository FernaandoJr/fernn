type Cell = string | number;
function escapeCell(value: Cell) {
  const text =
    typeof value === "string" && /^(?:[\t\n\r]|\s*[=+@-])/u.test(value)
      ? "'" + value
      : String(value);
  return '"' + text.replaceAll('"', '""') + '"';
}
export function asCsv(rows: Cell[][]) {
  return "\uFEFF" + rows.map((r) => r.map(escapeCell).join(",")).join("\r\n");
}
export function downloadCsv(name: string, rows: Cell[][]) {
  const url = URL.createObjectURL(new Blob([asCsv(rows)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
