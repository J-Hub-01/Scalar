import {
  addColumn, addRow, calculated, editableColumns, emptyTable,
  norm, valueFor
} from './model.js';

const dangerous = /^[\s\u0000-\u001f]*[=+@-]/;

export function csvCell(value) {
  const text = String(value ?? '');
  const safe = dangerous.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function exportCsv(data) {
  const scores = calculated(data);
  const rows = [data.columns.map(column => column.kind === 'number' && column.max !== undefined
    ? `${column.name} (out of ${column.max})` : column.name)];
  for (const row of data.rows) {
    if (!editableColumns(data).some(column => row.cells[column.id])) continue;
    rows.push(data.columns.map(column => ['total', 'average', 'rank'].includes(column.kind)
      ? scores.get(row.id)[column.kind]
      : valueFor(data, row, column)));
  }
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function parseCsv(text) {
  const input = String(text).replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let afterQuote = false;
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (quoted) {
      if (char === '"') {
        if (input[index + 1] === '"') { cell += '"'; index++; }
        else { quoted = false; afterQuote = true; }
      } else cell += char;
    } else if (afterQuote) {
      if (char === ',') { row.push(cell); cell = ''; afterQuote = false; }
      else if (char === '\r' || char === '\n') {
        row.push(cell); rows.push(row); row = []; cell = ''; afterQuote = false;
        if (char === '\r' && input[index + 1] === '\n') index++;
      } else if (char !== ' ' && char !== '\t') throw new Error(`Malformed CSV near character ${index + 1}.`);
    } else if (char === '"') {
      if (cell) throw new Error(`Malformed CSV near character ${index + 1}.`);
      quoted = true;
    } else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\r' || char === '\n') {
      row.push(cell); rows.push(row); row = []; cell = '';
      if (char === '\r' && input[index + 1] === '\n') index++;
    } else cell += char;
  }
  if (quoted) throw new Error('Malformed CSV: unclosed quote.');
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function decodeHeader(header, values) {
  const annotated = /^(.*?) \[(Serial|ID|Text|Number|Total|Average|Rank)(?::([\d.]+))?\]$/i.exec(header.trim());
  if (annotated) return { name: annotated[1], kind: annotated[2].toLowerCase(), max: annotated[3] };
  const maximum = /^(.*?)\s*\(out of ([\d.]+)\)$/i.exec(header.trim());
  if (maximum) return { name: maximum[1].trim(), kind: 'number', max: maximum[2] };
  const name = header.trim();
  if (!name) throw new Error('CSV has an empty column name.');
  const lower = norm(name);
  if (['s.no', 's no', 'serial', 'serial no'].includes(lower)) return { name, kind: 'serial' };
  if (['total', 'average', 'rank'].includes(lower)) return { name, kind: lower };
  const nonblank = values.filter(Boolean);
  if (/\b(?:roll|id|code)\b/i.test(name)
      && new Set(nonblank.map(norm)).size === nonblank.length
      && nonblank.every(value => /^[\p{L}\p{N}\/-]+$/u.test(value))) return { name, kind: 'id' };
  if (nonblank.length && nonblank.every(value => value === 'Absent' || /^\d+(?:\.\d+)?$/.test(value))) return { name, kind: 'number' };
  return { name, kind: 'text' };
}

export function importCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) throw new Error('CSV is empty.');
  const headers = rows[0];
  if (!headers.length || headers.length > 50) throw new Error('CSV needs 1 to 50 columns.');
  const nonblank = rows.slice(1).filter(row => row.some(value => value.trim() !== ''));
  if (nonblank.length > 1000) throw new Error('CSV has more than 1000 rows.');
  const descriptions = headers.map((header, index) => decodeHeader(header, nonblank.map(row => row[index] ?? '')));
  if (new Set(descriptions.map(column => norm(column.name))).size !== descriptions.length) throw new Error('CSV has duplicate column names.');
  const data = emptyTable();
  data.columns = [];
  data.nextColumnId = 1;
  if (!descriptions.some(column => column.kind === 'serial')) {
    addColumn(data, 'S.No', 'serial');
  }
  const mapping = descriptions.map(column => addColumn(data, column.name, column.kind, column.max));
  for (let index = 0; index < nonblank.length; index++) {
    const values = nonblank[index];
    if (values.length !== headers.length) throw new Error(`CSV row ${index + 2} has ${values.length} cells; expected ${headers.length}.`);
    const cells = {};
    for (let at = 0; at < mapping.length; at++) {
      if (['serial', 'total', 'average', 'rank'].includes(mapping[at].kind)) continue;
      cells[mapping[at].id] = values[at];
    }
    try { addRow(data, cells); }
    catch (error) { throw new Error(`CSV row ${index + 2}: ${error.message}`); }
  }
  return data;
}
