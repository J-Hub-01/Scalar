import {
  addColumn, addRow, cloneTable, editableColumns, emptyTable, norm,
  setCell, valueFor
} from './model.js';
import { parseCommand, parseFill, parseNumber, parseRows, resolveRow, tidyFill } from './parser.js';

export function createSession(data = emptyTable()) {
  return { data, undo: [] };
}

export function commitData(session, data) {
  return { data, undo: [...session.undo.slice(-49), cloneTable(session.data)] };
}

export function undoChange(session) {
  if (!session.undo.length) return { ok: false, session, message: 'Nothing to undo.' };
  return {
    ok: true,
    session: { data: session.undo.at(-1), undo: session.undo.slice(0, -1) },
    message: 'Undid the last change.'
  };
}

export function pasteBlock(session, selected, text) {
  const data = cloneTable(session.data);
  const rowStart = data.rows.findIndex(row => row.id === selected?.rowId);
  const columnStart = data.columns.findIndex(column => column.id === selected?.columnId);
  if (rowStart < 0 || columnStart < 0) return { ok: false, session, message: 'Select a cell before pasting. Nothing changed.' };
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
  const changed = [];
  try {
    for (let r = 0; r < lines.length; r++) {
      const cells = lines[r].split('\t');
      const row = data.rows[rowStart + r] ?? addRow(data);
      for (let c = 0; c < cells.length; c++) {
        const column = data.columns[columnStart + c];
        if (!column) throw new Error(`Row ${r + 1}, column ${c + 1}: outside the table.`);
        try { setCell(data, row.id, column.id, cells[c]); }
        catch (error) { throw new Error(`Row ${r + 1}, ${column.name}, “${cells[c]}”: ${error.message}`); }
        changed.push({ rowId: row.id, columnId: column.id });
      }
    }
    return { ok: true, session: commitData(session, data), message: `Pasted ${changed.length} cells · Undo`, changed };
  } catch (error) {
    return { ok: false, session, message: /Nothing changed\./.test(error.message) ? error.message : `${error.message} Nothing changed.` };
  }
}

function columnByName(data, name) {
  const column = data.columns.find(item => norm(item.name) === norm(name));
  if (!column) throw new Error(`Column “${name}” was not found.`);
  return column;
}

function changeCommand(data, target, raw) {
  const words = target.split(/\s+/);
  let selected;
  let lookupError;
  for (let at = 1; at < words.length; at++) {
    const rowName = words.slice(0, at).join(' ');
    const columnName = words.slice(at).join(' ');
    const column = data.columns.find(item => norm(item.name) === norm(columnName));
    if (!column) continue;
    const result = resolveRow(data, rowName);
    if (result.row) { selected = { row: result.row, column, correction: result.correction }; break; }
    lookupError = result.error;
  }
  if (!selected) throw new Error(lookupError ?? 'Row or column was not found or was ambiguous. Nothing changed.');
  const value = /^(?:empty|skip)$/i.test(raw) ? '' : selected.column.kind === 'number'
    ? /^absent$/i.test(raw) ? 'Absent' : parseNumber(raw, selected.column.max)
    : raw;
  if (value === null) throw new Error(`“${raw}” is not one valid value for ${selected.column.name}.`);
  setCell(data, selected.row.id, selected.column.id, value);
  return { rowId: selected.row.id, columnId: selected.column.id, correction: selected.correction };
}

function rowLabel(data, row) {
  const column = data.columns.find(item => item.kind === 'id' && row.cells[item.id])
    ?? data.columns.find(item => item.kind === 'text' && row.cells[item.id]);
  return column ? row.cells[column.id] : `row ${data.rows.findIndex(item => item.id === row.id) + 1}`;
}

// Finds the longest column name at the start of "Fill <column> <values>".
function fillTarget(data, rest) {
  const columns = editableColumns(data).sort((a, b) => b.name.length - a.name.length);
  for (const column of columns) {
    const pattern = column.name.trim().split(/\s+/).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
    const match = new RegExp(`^${pattern}(?=$|[\\s,.:;])`, 'i').exec(rest);
    if (match) return { column, body: rest.slice(match[0].length).replace(/^[\s,.:;]+/, '') };
  }
  throw new Error(`Say “Fill” followed by one of: ${columns.map(column => column.name).join(', ')}.`);
}

// Explains the likely mistake of speaking marks for existing rows while Add rows is selected.
function rowsHelp(data, body) {
  const words = body.split(/[\s,.:;]+/).filter(Boolean);
  const column = data.columns.find(item => item.kind === 'number');
  for (let count = Math.min(4, words.length - 1); column && count >= 1; count--) {
    const { row } = resolveRow(data, words.slice(0, count).join(' '));
    if (row) return `“${words.slice(0, count).join(' ')}” is already in the table. To enter marks, say “Fill ${column.name} ${words.slice(0, count).join(' ')} …” or choose Fill column.`;
  }
  return null;
}

// Says what is still expected when a speaker paused partway through an entry; null means ready to apply.
export function pendingEntry(session, raw, options = {}) {
  const text = String(raw ?? '').trim().replace(/[\s.,!?]+$/, '');
  if (!text) return null;
  if (/^(?:fill|change|add(?: a)?(?: new)? column)$/i.test(text) || /^(?:change\b.*\bto|add\b.*\bcolumn\b.*\bout of)$/i.test(text)) return 'Say the rest of the command.';
  const command = parseCommand(text);
  const data = session.data;
  let column = null;
  let body = command.body;
  if (command.type === 'fill') {
    try { ({ column, body } = fillTarget(data, command.rest)); }
    catch { return null; }
  } else if (command.type !== 'entry') return null;
  else if (options.mode === 'fill' && !command.rows) column = data.columns.find(item => item.id === options.columnId) ?? null;
  if (column) {
    const words = body.split(/[\s,.:;]+/).filter(Boolean);
    const last = words.at(-1);
    if (!last || parseNumber(last) !== null || column.kind === 'number' && /^\d+(?:st|nd|rd|th)$/i.test(last) || /^(?:absent|empty|skip)$/i.test(last)) return null;
    for (let count = Math.min(4, words.length); count >= 1; count--) {
      const name = words.slice(-count).join(' ');
      if (resolveRow(data, name).row) return `Waiting for the ${column.name} value for ${name}.`;
    }
    return null;
  }
  try {
    const last = parseRows(data, body).at(-1);
    const missing = editableColumns(data).filter(item => last[item.id] === undefined).map(item => item.name);
    return missing.length ? `Waiting for ${missing.join(', ')}. Say the rest, or “apply now” to leave it blank.` : null;
  } catch { return null; }
}

export function execute(session, raw, options = {}) {
  const command = parseCommand(raw);
  if (command.type === 'undo') return undoChange(session);
  if (command.type === 'help') return { ok: true, session, help: true, message: 'Help opened.' };
  if (command.type === 'invalid') return { ok: false, session, message: 'Input not understood. Nothing changed.' };
  const data = cloneTable(session.data);
  try {
    if (command.type === 'addColumn' || command.type === 'addCalculated') {
      const kind = command.type === 'addCalculated' ? command.kind : command.kind;
      const name = command.type === 'addCalculated' ? kind[0].toUpperCase() + kind.slice(1) : command.name;
      const max = command.max === undefined ? undefined : parseNumber(command.max);
      if (command.max !== undefined && (max === null || Number(max) <= 0)) throw new Error('Maximum must be a positive number.');
      const column = addColumn(data, name, kind, max);
      return { ok: true, session: commitData(session, data), message: `Added column ${column.name} · Undo`, changed: [] };
    }
    if (command.type === 'missing') {
      const column = columnByName(data, command.column);
      const missing = data.rows.filter(row => !valueFor(data, row, column)).map(row => rowLabel(data, row));
      return { ok: true, session, message: `${column.name} missing: ${missing.join(', ') || 'none'}.` };
    }
    if (command.type === 'change') {
      const changed = changeCommand(data, command.target, command.value);
      return { ok: true, session: commitData(session, data), message: `Changed one cell${changed.correction ? ` (${changed.correction})` : ''} · Undo`, changed: [changed] };
    }
    if (command.type === 'rowsMode') return { ok: true, session, mode: 'rows', message: 'Add rows selected. Speak values in column order.' };
    const target = command.type === 'fill' ? fillTarget(data, command.rest) : null;
    if (target && !target.body) {
      return { ok: true, session, mode: 'fill', columnId: target.column.id, message: `Filling ${target.column.name}. Say a name and a value.` };
    }
    if (target || (options.mode === 'fill' && !command.rows)) {
      const column = target?.column ?? data.columns.find(item => item.id === options.columnId);
      if (!column) throw new Error('Choose a column to fill.');
      const selectedIndex = options.selectedCell?.columnId === column.id
        ? data.rows.findIndex(row => row.id === options.selectedCell.rowId && !row.cells[column.id]) : -1;
      const firstEmpty = data.rows.findIndex(row => !row.cells[column.id]);
      const startRow = selectedIndex >= 0 ? selectedIndex : firstEmpty;
      const body = target?.body ?? command.body;
      const changes = parseFill(data, column, column.kind === 'number' ? tidyFill(data, body) : body, startRow);
      for (const change of changes) setCell(data, change.rowId, change.columnId, change.value);
      const skipped = changes.skipped.length ? ` (${changes.skipped.join('; ')})` : '';
      const corrections = changes.corrections.length ? ` (${changes.corrections.join('; ')})` : '';
      if (!changes.length) return { ok: true, session, mode: 'fill', columnId: column.id, message: `${changes.skipped.join('; ')}${corrections}.`, changed: [] };
      return { ok: true, session: commitData(session, data), mode: 'fill', columnId: column.id, message: `Filled ${changes.length} cell${changes.length === 1 ? '' : 's'}${corrections}${skipped} · Undo`, changed: changes };
    }
    let rows;
    try { rows = parseRows(data, command.body); }
    catch (error) {
      const order = editableColumns(data).map(column => column.name).join(', ');
      throw new Error(rowsHelp(data, command.body) ?? `${error.message} Expected order: ${order}.`);
    }
    const changed = [];
    const emptyRows = data.rows.filter(row => editableColumns(data).every(column => !row.cells[column.id]));
    const skipped = [];
    let emptyCursor = 0;
    let added = 0;
    let updated = 0;
    for (let index = 0; index < rows.length; index++) {
      const values = rows[index];
      const idColumn = editableColumns(data).find(column => column.kind === 'id' && values[column.id]);
      const textColumn = !idColumn && editableColumns(data).find(column => column.kind === 'text' && values[column.id]);
      const matches = idColumn ? data.rows.filter(row => norm(row.cells[idColumn.id]) === norm(values[idColumn.id]))
        : textColumn ? data.rows.filter(row => norm(row.cells[textColumn.id]) === norm(values[textColumn.id])) : [];
      if (matches.length > 1) throw new Error(`Row ${index + 1}: “${values[(idColumn ?? textColumn).id]}” matches more than one row.`);
      const existingRow = matches.length === 1 ? matches[0] : null;
      const row = existingRow ?? emptyRows[emptyCursor++] ?? addRow(data);
      if (!existingRow) added++;
      let rowChanged = false;
      for (const column of editableColumns(data)) {
        const value = values[column.id] ?? '';
        if (!value) continue;
        const existing = row.cells[column.id];
        if (existing) {
          if (existing !== value) throw new Error(`Row ${index + 1}, ${column.name}, “${value}”: already filled with “${existing}”.`);
          skipped.push(`${column.kind === 'number' ? row.cells.name?.split(' ')[0] ?? rowLabel(data, row) : rowLabel(data, row)} already ${existing}`);
          continue;
        }
        try {
          setCell(data, row.id, column.id, value);
        } catch (error) {
          throw new Error(`Row ${index + 1}, ${column.name}, “${value}”: ${error.message}`);
        }
        changed.push({ rowId: row.id, columnId: column.id });
        rowChanged = true;
      }
      if (existingRow && rowChanged) updated++;
    }
    const note = rows.notes.length ? ` (${rows.notes.join('; ')})` : '';
    const summary = [added && `Added ${added} row${added === 1 ? '' : 's'}`, updated && `Updated ${updated} row${updated === 1 ? '' : 's'}`].filter(Boolean).join('; ');
    const repeats = skipped.length ? ` (${skipped.join('; ')})` : '';
    if (!summary) return { ok: true, session, mode: 'rows', message: `Already entered${repeats}.`, changed: [] };
    return { ok: true, session: commitData(session, data), mode: 'rows', message: `${summary}${note}${repeats} · Undo`, changed };
  } catch (error) {
    return { ok: false, session, message: /Nothing changed\./.test(error.message) ? error.message : `${error.message} Nothing changed.` };
  }
}
