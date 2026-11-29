import {
  addColumn, addRow, cloneTable, editableColumns, emptyTable, norm,
  setCell, valueFor
} from './model.js';
import { parseCommand, parseFill, parseRows, resolveRow } from './parser.js';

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

function columnByName(data, name) {
  const column = data.columns.find(item => norm(item.name) === norm(name));
  if (!column) throw new Error(`Column “${name}” was not found.`);
  return column;
}

function changeCommand(data, target, raw) {
  const words = target.split(/\s+/);
  let selected;
  for (let at = 1; at < words.length; at++) {
    const rowName = words.slice(0, at).join(' ');
    const columnName = words.slice(at).join(' ');
    const row = resolveRow(data, rowName).row;
    const column = data.columns.find(item => norm(item.name) === norm(columnName));
    if (row && column) { selected = { row, column }; break; }
  }
  if (!selected) throw new Error('Row or column was not found or was ambiguous. Nothing changed.');
  const value = /^(?:empty|skip)$/i.test(raw) ? '' : raw;
  setCell(data, selected.row.id, selected.column.id, value);
  return { rowId: selected.row.id, columnId: selected.column.id };
}

function rowLabel(data, row) {
  const column = data.columns.find(item => item.kind === 'id' && row.cells[item.id])
    ?? data.columns.find(item => item.kind === 'text' && row.cells[item.id]);
  return column ? row.cells[column.id] : `row ${data.rows.findIndex(item => item.id === row.id) + 1}`;
}

export function execute(session, raw, options = {}) {
  const command = parseCommand(raw);
  if (command.type === 'undo') return undoChange(session);
  if (command.type === 'help') return { ok: true, session, help: true, message: 'Help opened.' };
  if (command.type === 'invalid') return { ok: false, session, message: 'Input not understood. Nothing changed.' };
  const data = cloneTable(session.data);
  try {
    if (command.type === 'addColumn') {
      const column = addColumn(data, command.name);
      return { ok: true, session: commitData(session, data), message: `Added column ${column.name} · Undo`, changed: [] };
    }
    if (command.type === 'missing') {
      const column = columnByName(data, command.column);
      const missing = data.rows.filter(row => !valueFor(data, row, column)).map(row => rowLabel(data, row));
      return { ok: true, session, message: `${column.name} missing: ${missing.join(', ') || 'none'}.` };
    }
    if (command.type === 'change') {
      const changed = changeCommand(data, command.target, command.value);
      return { ok: true, session: commitData(session, data), message: 'Changed one cell · Undo', changed: [changed] };
    }
    if (options.mode === 'fill') {
      const column = data.columns.find(item => item.id === options.columnId);
      if (!column) throw new Error('Choose a column to fill.');
      const changes = parseFill(data, column, command.body, options.startRow ?? 0);
      for (const change of changes) setCell(data, change.rowId, change.columnId, change.value);
      return { ok: true, session: commitData(session, data), message: `Filled ${changes.length} cell${changes.length === 1 ? '' : 's'} · Undo`, changed: changes };
    }
    const rows = parseRows(data, command.body);
    const changed = [];
    for (let index = 0; index < rows.length; index++) {
      const row = addRow(data);
      for (const column of editableColumns(data)) {
        const value = rows[index][column.id] ?? '';
        try {
          setCell(data, row.id, column.id, value);
        } catch (error) {
          throw new Error(`Row ${index + 1}, ${column.name}, “${value}”: ${error.message}`);
        }
        if (value) changed.push({ rowId: row.id, columnId: column.id });
      }
    }
    return { ok: true, session: commitData(session, data), message: `Added ${rows.length} row${rows.length === 1 ? '' : 's'} · Undo`, changed };
  } catch (error) {
    return { ok: false, session, message: `${error.message} Nothing changed.` };
  }
}
