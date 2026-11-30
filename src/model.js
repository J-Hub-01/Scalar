export const norm = value => String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
export const EDITABLE = new Set(['id', 'text', 'number']);
export const TYPES = new Set(['serial', 'id', 'text', 'number', 'total', 'average', 'rank']);

export function emptyTable() {
  return {
    version: 2,
    columns: [
      { id: 'serial', name: 'S.No', kind: 'serial' },
      { id: 'name', name: 'Name', kind: 'text' }
    ],
    rows: [],
    nextColumnId: 1,
    nextRowId: 1
  };
}

export const cloneTable = data => structuredClone(data);
export const editableColumns = data => data.columns.filter(column => EDITABLE.has(column.kind));
export const numberColumns = data => data.columns.filter(column => column.kind === 'number');

export function requireName(data, name, ignoreId = null) {
  const value = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!value) throw new Error('Column name is required.');
  if (data.columns.some(column => column.id !== ignoreId && norm(column.name) === norm(value))) {
    throw new Error(`Column “${value}” already exists.`);
  }
  return value;
}

export function validateColumn(column) {
  if (!TYPES.has(column.kind)) throw new Error('Choose a valid column type.');
  if (column.kind === 'number' && column.max !== undefined && column.max !== '') {
    const max = Number(column.max);
    if (!Number.isFinite(max) || max <= 0) throw new Error('Maximum must be above zero.');
    column.max = max;
  } else {
    delete column.max;
  }
  if (column.kind === 'number') column.includeInTotal = column.includeInTotal ?? column.max !== undefined;
  else delete column.includeInTotal;
}

export function addColumn(data, name, kind = 'text', max, includeInTotal) {
  if (data.columns.length >= 50) throw new Error('The table can have at most 50 columns.');
  const column = { id: `c${data.nextColumnId++}`, name: requireName(data, name), kind };
  if (max !== undefined) column.max = max;
  if (includeInTotal !== undefined) column.includeInTotal = includeInTotal;
  validateColumn(column);
  data.columns.push(column);
  return column;
}

export function addRow(data, values = {}) {
  if (data.rows.length >= 1000) throw new Error('The table can have at most 1000 rows.');
  const row = { id: data.nextRowId++, cells: {} };
  data.rows.push(row);
  try {
    for (const [columnId, value] of Object.entries(values)) setCell(data, row.id, columnId, value);
    return row;
  } catch (error) {
    data.rows.pop();
    data.nextRowId--;
    throw error;
  }
}

export function valueFor(data, row, column) {
  if (column.kind === 'serial') return String(data.rows.findIndex(item => item.id === row.id) + 1);
  if (['total', 'average', 'rank'].includes(column.kind)) return calculated(data).get(row.id)?.[column.kind] ?? '';
  return row.cells[column.id] ?? '';
}

export function normalizeValue(column, raw) {
  const value = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (value === '') return '';
  if (column.kind === 'id') {
    if (!/^[\p{L}\p{N}\/-]+$/u.test(value)) throw new Error('ID must contain only letters, digits, hyphens or slashes.');
    return value;
  }
  if (column.kind === 'text') return value;
  if (column.kind === 'number') {
    if (norm(value) === 'absent') return 'Absent';
    if (!/^\d+(?:\.\d+)?$/.test(value)) throw new Error('Number must be one complete non-negative value.');
    if (column.max !== undefined && Number(value) > column.max) throw new Error(`Number exceeds maximum ${column.max}.`);
    return value;
  }
  throw new Error(`${column.name} is read-only.`);
}

export function setCell(data, rowId, columnId, raw) {
  const row = data.rows.find(item => item.id === rowId);
  const column = data.columns.find(item => item.id === columnId);
  if (!row || !column) throw new Error('Cell does not exist.');
  const value = normalizeValue(column, raw);
  if (column.kind === 'id' && value && data.rows.some(item => item.id !== row.id && norm(item.cells[column.id]) === norm(value))) {
    throw new Error(`ID “${value}” already exists in ${column.name}.`);
  }
  if (value) row.cells[column.id] = value;
  else delete row.cells[column.id];
  return value;
}

export function renameColumn(data, columnId, name) {
  const column = data.columns.find(item => item.id === columnId);
  if (!column) throw new Error('Column not found.');
  column.name = requireName(data, name, column.id);
}

export function retypeColumn(data, columnId, kind, max, includeInTotal) {
  const column = data.columns.find(item => item.id === columnId);
  if (!column) throw new Error('Column not found.');
  const replacement = { id: column.id, name: column.name, kind };
  if (max !== undefined) replacement.max = max;
  if (includeInTotal !== undefined) replacement.includeInTotal = includeInTotal;
  validateColumn(replacement);
  if (!EDITABLE.has(kind) && data.rows.some(row => row.cells[columnId])) throw new Error('Clear existing values before choosing a calculated or Serial type.');
  const trial = cloneTable(data);
  trial.columns[trial.columns.findIndex(item => item.id === columnId)] = replacement;
  if (EDITABLE.has(kind)) {
    for (const row of trial.rows) {
      const old = row.cells[columnId] ?? '';
      if (old) setCell(trial, row.id, columnId, old);
    }
  }
  Object.assign(data, trial);
}

export function moveColumn(data, columnId, direction) {
  const index = data.columns.findIndex(item => item.id === columnId);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= data.columns.length) throw new Error('Column cannot move further.');
  [data.columns[index], data.columns[target]] = [data.columns[target], data.columns[index]];
}

export function deleteColumn(data, columnId) {
  const index = data.columns.findIndex(item => item.id === columnId);
  if (index < 0) throw new Error('Column not found.');
  data.columns.splice(index, 1);
  for (const row of data.rows) delete row.cells[columnId];
}

export function deleteRow(data, rowId) {
  const index = data.rows.findIndex(row => row.id === rowId);
  if (index < 0) throw new Error('Row not found.');
  data.rows.splice(index, 1);
}

export function calculated(data) {
  const columns = numberColumns(data).filter(column => column.includeInTotal ?? column.max !== undefined);
  const scores = new Map();
  for (const row of data.rows) {
    const values = columns.map(column => row.cells[column.id]).filter(value => value !== undefined && value !== '' && value !== 'Absent');
    const total = values.length ? values.reduce((sum, value) => sum + Number(value), 0) : null;
    const complete = columns.length > 0 && values.length === columns.length;
    scores.set(row.id, {
      total: total === null ? '' : String(Number(total.toFixed(6))),
      average: !columns.length ? '' : !complete ? 'Incomplete' : String(Number((total / values.length).toFixed(2))),
      rank: !columns.length ? '' : !complete ? 'Incomplete' : ''
    });
  }
  const sorted = data.rows.filter(row => scores.get(row.id).average !== '' && scores.get(row.id).average !== 'Incomplete')
    .sort((a, b) => Number(scores.get(b.id).total) - Number(scores.get(a.id).total));
  sorted.forEach((row, index) => {
    const previous = sorted[index - 1];
    scores.get(row.id).rank = previous && scores.get(previous.id).total === scores.get(row.id).total ? scores.get(previous.id).rank : String(index + 1);
  });
  return scores;
}

export function sortRows(data, columnId, direction = 'asc') {
  const column = data.columns.find(item => item.id === columnId);
  if (!column) throw new Error('Column not found.');
  const values = new Map(data.rows.map(row => [row.id, valueFor(data, row, column)]));
  const factor = direction === 'desc' ? -1 : 1;
  data.rows.sort((left, right) => {
    const a = values.get(left.id), b = values.get(right.id);
    if (a === '') return b === '' ? 0 : 1;
    if (b === '') return -1;
    if (['number', 'serial', 'total', 'average', 'rank'].includes(column.kind)) return factor * (Number(a) - Number(b));
    return factor * a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  });
}
