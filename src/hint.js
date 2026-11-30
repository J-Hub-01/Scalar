import { editableColumns } from './model.js';

export function preferredFillColumn(data) {
  return data.columns.find(column => column.kind === 'number')?.id
    ?? editableColumns(data)[0]?.id;
}

function example(column) {
  if (column.kind === 'id') return 'E25543';
  if (column.kind === 'number') return column.max === undefined ? '15' : String(Math.min(15, column.max));
  return column.name.toLowerCase().includes('name') ? 'Om' : column.name;
}

export function entryGuide(data, mode, columnId, selected) {
  const columns = editableColumns(data);
  const order = columns.map(column => column.name).join(' → ') || 'none';
  if (mode === 'rows') {
    const empty = data.rows.findIndex(row => columns.every(column => !row.cells[column.id]));
    const rowNumber = empty < 0 ? data.rows.length + 1 : empty + 1;
    return {
      hint: `Column order: ${order}. Next value: row ${rowNumber}, ${columns[0]?.name || 'add a column'}.`,
      placeholder: columns.map(example).join(' ') || 'Add an editable column first'
    };
  }
  const column = columns.find(item => item.id === columnId);
  const selectedIndex = selected?.columnId === columnId
    ? data.rows.findIndex(row => row.id === selected.rowId && !row.cells[columnId]) : -1;
  const empty = data.rows.findIndex(row => !row.cells[columnId]);
  const rowNumber = (selectedIndex >= 0 ? selectedIndex : empty) + 1;
  return {
    hint: `Column order: ${order}. Next value: ${rowNumber > 0 ? `row ${rowNumber}` : 'no empty row'}, ${column?.name || 'choose a column'}.`,
    placeholder: column?.kind === 'number' ? 'Om, 15, Neha, 18' : `Om, ${example(column || { kind: 'text', name: 'value' })}`
  };
}
