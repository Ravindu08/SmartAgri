// CSV reading for the admin imports. Handles quoted fields ("Perera, Kamal"),
// doubled quotes, Windows line endings and Excel's byte-order mark.

// Returns [{ line, cells }], where `line` is the row's line number in the file.
// Blank lines are left out.
export function readCsv(text) {
  const src = String(text).replace(/^\uFEFF/, '');
  const rows = [];
  let cells = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let start = 1;

  const endRow = () => {
    cells.push(cell.trim());
    if (cells.some(Boolean)) rows.push({ line: start, cells });
    cells = [];
    cell = '';
  };

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\n') line++;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = '';
    } else if (c === ',') {
      cells.push(cell.trim());
      cell = '';
    } else if (c === '\n') {
      endRow();
      start = line;
    } else {
      cell += c;
    }
  }
  endRow();
  return rows;
}

// Reads the rows under the header with `toRecord`, which returns null for a row
// it cannot use. Those rows' line numbers are returned so they can be shown.
export function parseImport(text, toRecord) {
  const records = [];
  const rejected = [];
  for (const { line, cells } of readCsv(text).slice(1)) {
    const record = toRecord(cells);
    if (record) records.push(record);
    else rejected.push(line);
  }
  return { records, rejected };
}
