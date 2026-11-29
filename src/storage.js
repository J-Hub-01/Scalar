import { addColumn, addRow, emptyTable, norm, TYPES, validateColumn } from './model.js';

export const STORAGE_KEY = 'saymarks-table-v2';
const OLD_KEY = 'saymarks-class-v1';

function validTable(data) {
  if (!data || data.version !== 2 || !Array.isArray(data.columns) || !Array.isArray(data.rows)
      || data.columns.length > 50 || data.rows.length > 1000
      || !Number.isSafeInteger(data.nextColumnId) || !Number.isSafeInteger(data.nextRowId)) return false;
  const columnIds = new Set();
  const names = new Set();
  for (const column of data.columns) {
    if (!column || typeof column.id !== 'string' || typeof column.name !== 'string' || !TYPES.has(column.kind)
        || columnIds.has(column.id) || names.has(norm(column.name))) return false;
    try { validateColumn({ ...column }); } catch { return false; }
    columnIds.add(column.id);
    names.add(norm(column.name));
  }
  const numberedColumnIds = [...columnIds].map(id => /^c(\d+)$/.exec(id)?.[1]).filter(Boolean).map(Number);
  if (data.nextColumnId <= Math.max(0, ...numberedColumnIds)) return false;
  const rowIds = new Set();
  const idValues = new Map(data.columns.filter(column => column.kind === 'id').map(column => [column.id, new Set()]));
  for (const row of data.rows) {
    if (!row || !Number.isSafeInteger(row.id) || row.id < 1 || rowIds.has(row.id)
        || !row.cells || typeof row.cells !== 'object') return false;
    rowIds.add(row.id);
    for (const [id, value] of Object.entries(row.cells)) {
      const column = data.columns.find(item => item.id === id);
      if (!column || !['id', 'text', 'number'].includes(column.kind) || typeof value !== 'string') return false;
      if (column.kind === 'number' && (value !== 'Absent' && !/^\d+(?:\.\d+)?$/.test(value) || column.max !== undefined && Number(value) > column.max)) return false;
      if (column.kind === 'id') {
        if (!/^[\p{L}\p{N}\/-]+$/u.test(value) || idValues.get(id).has(norm(value))) return false;
        idValues.get(id).add(norm(value));
      }
    }
  }
  if (data.nextRowId <= Math.max(0, ...rowIds)) return false;
  return true;
}

export function migrateOld(data) {
  if (!data || !Array.isArray(data.columns) || !Array.isArray(data.students)) return null;
  try {
    const next = emptyTable();
    next.columns = [];
    next.nextColumnId = 1;
    addColumn(next, 'S.No', 'serial');
    const mapping = new Map();
    for (const old of data.columns) {
      const values = data.students.map(student => old.kind === 'roll' ? String(student.roll ?? '')
        : old.kind === 'name' ? String(student.name ?? '') : String(student.cells?.[old.id] ?? ''));
      const kind = old.kind === 'roll' ? 'id' : old.kind === 'name' ? 'text'
        : old.kind === 'subject' ? values.some(value => value && !/^\d+(?:\.\d+)?$/.test(value)) ? 'text' : 'number'
        : ['total', 'average', 'rank'].includes(old.kind) ? old.kind : 'text';
      const column = addColumn(next, old.name, kind, kind === 'number' ? old.max : undefined);
      mapping.set(old.id, column);
    }
    for (const old of data.students) {
      const cells = {};
      for (const source of data.columns) {
        const column = mapping.get(source.id);
        if (!['id', 'text', 'number'].includes(column.kind)) continue;
        const value = source.kind === 'roll' ? String(old.roll ?? '')
          : source.kind === 'name' ? String(old.name ?? '') : String(old.cells?.[source.id] ?? '');
        cells[column.id] = value;
      }
      addRow(next, cells);
    }
    return next;
  } catch { return null; }
}

export function saveSession(storage, session) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(session));
    return true;
  } catch { return false; }
}

export function loadSessionReport(storage) {
  try {
    const current = storage.getItem(STORAGE_KEY);
    if (current) {
      try {
        const session = JSON.parse(current);
        if (!session || !validTable(session.data) || !Array.isArray(session.undo)
            || session.undo.length > 50 || !session.undo.every(validTable)) throw new Error('Invalid saved table');
        return { session, damaged: false };
      } catch {
        try { storage.setItem(`${STORAGE_KEY}-damaged`, current); } catch { /* Preserve the original key. */ }
        return { session: null, damaged: true };
      }
    }
    const old = storage.getItem(OLD_KEY);
    if (!old) return { session: null, damaged: false };
    const data = migrateOld(JSON.parse(old));
    if (!data) return { session: null, damaged: true };
    const session = { data, undo: [] };
    saveSession(storage, session);
    return { session, damaged: false };
  } catch { return { session: null, damaged: true }; }
}

export function loadSession(storage) { return loadSessionReport(storage).session; }
