import { commitData, createSession, execute, pasteBlock, pendingEntry, undoChange } from './engine.js';
import {
  addColumn, addRow, calculated, cloneTable, deleteColumn, deleteRow,
  editableColumns, emptyTable, moveColumn, renameColumn, retypeColumn,
  setCell, sortRows, valueFor
} from './model.js';
import { setupSpeech, voiceResultMessage } from './speech.js';
import { splitTrigger } from './parser.js';
import { exportCsv, importCsv } from './csv.js';
import { loadSessionReport, saveSession } from './storage.js';
import { entryGuide, preferredFillColumn } from './hint.js';
import { exampleTable } from './example.js';

const $ = id => document.getElementById(id);
const field = $('command');
const storage = (() => { try { return localStorage; } catch { return null; } })();
const storageReport = storage ? loadSessionReport(storage) : { session: null, damaged: false };
let session = storageReport.session || createSession();
let selected = null;
let changed = [];
let editing = null;
let menuColumnId = null;
let lastApplied = null;

function announce(message) {
  const status = $('message');
  const marker = '· Undo';
  const at = message.indexOf(marker);
  if (at < 0) { status.textContent = message; return; }
  const undo = document.createElement('button');
  undo.type = 'button';
  undo.textContent = 'Undo';
  undo.addEventListener('click', () => $('undo-change').click());
  status.replaceChildren(
    document.createTextNode(`${message.slice(0, at).trimEnd()} · `),
    undo,
    document.createTextNode(message.slice(at + marker.length))
  );
}
function persist() { return !storage || saveSession(storage, session); }
function withSaveWarning(message, saved) { return saved ? message : `${message} Warning: this change could not be saved in this browser.`; }
function mode() { return document.querySelector('input[name="mode"]:checked').value; }
function cellNode(rowId, columnId) {
  return [...document.querySelectorAll('#data-table td[data-row-id]')].find(td =>
    Number(td.dataset.rowId) === rowId && td.dataset.columnId === columnId);
}

function selectCell(rowId, columnId, focus = true) {
  document.querySelector('#data-table td.selected')?.classList.remove('selected');
  const td = cellNode(rowId, columnId);
  if (!td) return;
  selected = { rowId, columnId };
  if (editableColumns(session.data).some(column => column.id === columnId)) $('fill-column').value = columnId;
  td.classList.add('selected');
  td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (focus) td.focus();
  renderHint();
}

function renderHint() {
  const guide = entryGuide(session.data, mode(), $('fill-column').value, selected);
  $('next-hint').textContent = guide.hint;
  field.placeholder = guide.placeholder;
  $('fill-column').hidden = mode() !== 'fill';
  document.querySelector('label[for="fill-column"]').hidden = mode() !== 'fill';
}

function renderColumnSelect() {
  const select = $('fill-column');
  const previous = select.value;
  select.replaceChildren();
  for (const column of editableColumns(session.data)) {
    const option = document.createElement('option');
    option.value = column.id;
    option.textContent = column.name;
    select.append(option);
  }
  if ([...select.options].some(option => option.value === previous)) select.value = previous;
  else select.value = preferredFillColumn(session.data) || '';
  renderHint();
}

function moveSelection(rowDelta, columnDelta) {
  if (!session.data.rows.length || !session.data.columns.length) return;
  const rowIndex = selected ? session.data.rows.findIndex(row => row.id === selected.rowId) : 0;
  const columnIndex = selected ? session.data.columns.findIndex(column => column.id === selected.columnId) : 0;
  const row = session.data.rows[Math.max(0, Math.min(session.data.rows.length - 1, rowIndex + rowDelta))];
  const column = session.data.columns[Math.max(0, Math.min(session.data.columns.length - 1, columnIndex + columnDelta))];
  selectCell(row.id, column.id);
}

function commit(data, message, highlights = [], focusTarget = null) {
  session = commitData(session, data);
  changed = highlights;
  const saved = persist();
  renderColumnSelect();
  renderTable();
  announce(withSaveWarning(message, saved));
  const target = focusTarget || highlights.at(-1);
  if (target) selectCell(target.rowId, target.columnId);
}

function finishEdit(save = true, focusTarget = null) {
  if (!editing) return true;
  const { input, rowId, columnId, original } = editing;
  if (save) {
    const data = cloneTable(session.data);
    try {
      const value = setCell(data, rowId, columnId, input.value);
      if (value !== original) {
        editing = null;
        commit(data, 'Changed one cell · Undo', [{ rowId, columnId }], focusTarget || { rowId, columnId });
        return true;
      }
    } catch (error) {
      announce(error.message);
      input.focus();
      return false;
    }
  }
  editing = null;
  renderTable();
  selectCell((focusTarget || { rowId, columnId }).rowId, (focusTarget || { rowId, columnId }).columnId);
  return true;
}

function beginEdit(td, initial = td.textContent, replace = false) {
  const rowId = Number(td.dataset.rowId);
  const columnId = td.dataset.columnId;
  const column = session.data.columns.find(item => item.id === columnId);
  if (!['id', 'text', 'number'].includes(column.kind)) return;
  if (editing && !finishEdit()) return;
  selectCell(rowId, columnId, false);
  const original = td.textContent;
  const input = document.createElement('input');
  input.type = 'text';
  input.value = initial;
  input.setAttribute('aria-label', `Edit row ${session.data.rows.findIndex(row => row.id === rowId) + 1}, ${column.name}`);
  td.replaceChildren(input);
  editing = { input, rowId, columnId, original };
  input.focus();
  if (!replace) input.select();
  input.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); finishEdit(false); }
    else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      const direction = event.key === 'Enter' ? [1, 0] : [0, event.shiftKey ? -1 : 1];
      const index = session.data.rows.findIndex(row => row.id === rowId);
      const columnIndex = session.data.columns.findIndex(item => item.id === columnId);
      const next = session.data.rows[Math.max(0, Math.min(session.data.rows.length - 1, index + direction[0]))];
      const nextColumn = session.data.columns[Math.max(0, Math.min(session.data.columns.length - 1, columnIndex + direction[1]))];
      finishEdit(true, { rowId: next.id, columnId: nextColumn.id });
    }
  });
  input.addEventListener('blur', () => { if (editing?.input === input) finishEdit(true); });
}

function onCellKey(event, td) {
  if (event.key === 'Enter') { event.preventDefault(); moveSelection(1, 0); return; }
  if (event.key === 'Tab') {
    const rowIndex = session.data.rows.findIndex(row => row.id === selected?.rowId);
    const columnIndex = session.data.columns.findIndex(column => column.id === selected?.columnId);
    const atStart = rowIndex === 0 && columnIndex === 0;
    const atEnd = rowIndex === session.data.rows.length - 1 && columnIndex === session.data.columns.length - 1;
    if (event.shiftKey && atStart || !event.shiftKey && atEnd) return;
    event.preventDefault();
    if (event.shiftKey && columnIndex === 0) selectCell(session.data.rows[rowIndex - 1].id, session.data.columns.at(-1).id);
    else if (!event.shiftKey && columnIndex === session.data.columns.length - 1) selectCell(session.data.rows[rowIndex + 1].id, session.data.columns[0].id);
    else moveSelection(0, event.shiftKey ? -1 : 1);
    return;
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    const data = cloneTable(session.data);
    try {
      const old = data.rows.find(row => row.id === selected.rowId).cells[selected.columnId] ?? '';
      setCell(data, selected.rowId, selected.columnId, '');
      if (old) commit(data, 'Cleared one cell · Undo', [{ ...selected }], selected);
      else announce('Nothing changed.');
    } catch { announce('Nothing changed.'); }
    return;
  }
  const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  if (arrows[event.key]) { event.preventDefault(); moveSelection(...arrows[event.key]); return; }
  if (event.key === 'F2') { event.preventDefault(); beginEdit(td); return; }
  if (event.key.length === 1 && !event.altKey && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    beginEdit(td, event.key, true);
  }
}

function renderTable() {
  const table = $('data-table');
  table.replaceChildren();
  const head = document.createElement('thead');
  const headerRow = document.createElement('tr');
  const frozenEditable = editableColumns(session.data)[0]?.id;
  for (const column of session.data.columns) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.dataset.kind = column.kind;
    if (column.kind === 'serial') th.classList.add('frozen-serial');
    if (column.id === frozenEditable) th.classList.add('frozen-first');
    const name = document.createElement('span');
    name.textContent = column.name;
    const type = document.createElement('small');
    type.textContent = column.kind === 'number' && column.max !== undefined ? `Number · max ${column.max}` : column.kind;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '⋯';
    button.setAttribute('aria-label', `${column.name} column menu`);
    button.addEventListener('click', () => openColumnMenu(column.id));
    th.append(name, type, button);
    headerRow.append(th);
  }
  const addHeader = document.createElement('th');
  const addButton = document.createElement('button');
  addButton.type = 'button';
  addButton.textContent = '+';
  addButton.setAttribute('aria-label', 'Add column after last header');
  addButton.addEventListener('click', () => openColumnMenu(null));
  addHeader.append(addButton);
  headerRow.append(addHeader);
  head.append(headerRow);
  table.append(head);
  const body = document.createElement('tbody');
  const scores = calculated(session.data);
  for (const row of session.data.rows) {
    const tr = document.createElement('tr');
    for (const column of session.data.columns) {
      const td = document.createElement('td');
      td.textContent = ['total', 'average', 'rank'].includes(column.kind) ? scores.get(row.id)[column.kind] : valueFor(session.data, row, column);
      td.tabIndex = 0;
      td.dataset.rowId = row.id;
      td.dataset.columnId = column.id;
      if (column.kind === 'serial') td.classList.add('frozen-serial');
      if (column.id === frozenEditable) td.classList.add('frozen-first');
      td.setAttribute('aria-label', `Row ${session.data.rows.indexOf(row) + 1}, ${column.name}, ${td.textContent || 'blank'}`);
      if (selected?.rowId === row.id && selected?.columnId === column.id) td.classList.add('selected');
      if (changed.some(item => item.rowId === row.id && item.columnId === column.id)) td.classList.add('changed');
      td.addEventListener('click', () => selectCell(row.id, column.id));
      td.addEventListener('dblclick', () => beginEdit(td));
      td.addEventListener('keydown', event => onCellKey(event, td));
      tr.append(td);
    }
    const actions = document.createElement('td');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg>';
    remove.setAttribute('aria-label', `Delete row ${session.data.rows.indexOf(row) + 1}`);
    remove.addEventListener('click', () => {
      const data = cloneTable(session.data);
      deleteRow(data, row.id);
      selected = null;
      commit(data, 'Deleted one row · Undo');
      $('add-row').focus();
    });
    actions.append(remove);
    tr.append(actions);
    body.append(tr);
  }
  table.append(body);
  $('empty-state').hidden = session.data.rows.length > 0;
}

$('data-table').addEventListener('pointerdown', event => {
  if (!editing) return;
  const td = event.target.closest('td[data-row-id]');
  if (!td || Number(td.dataset.rowId) === editing.rowId && td.dataset.columnId === editing.columnId) return;
  event.preventDefault();
  finishEdit(true, { rowId: Number(td.dataset.rowId), columnId: td.dataset.columnId });
});
$('data-table').addEventListener('paste', event => {
  const td = event.target.closest('td[data-row-id]');
  const text = event.clipboardData?.getData('text/plain') || '';
  if (!td || !/[\t\n]/.test(text)) return;
  event.preventDefault();
  if (editing) finishEdit(false);
  const result = pasteBlock(session, { rowId: Number(td.dataset.rowId), columnId: td.dataset.columnId }, text);
  if (!result.ok) { announce(result.message); return; }
  session = result.session;
  changed = result.changed;
  const saved = persist();
  renderColumnSelect();
  renderTable();
  announce(withSaveWarning(result.message, saved));
  const last = changed.at(-1);
  if (last) selectCell(last.rowId, last.columnId);
});

function openColumnMenu(columnId) {
  menuColumnId = columnId;
  const column = session.data.columns.find(item => item.id === columnId);
  $('column-menu').hidden = false;
  $('column-menu').dataset.mode = column ? 'edit' : 'add';
  $('column-name').value = column?.name || '';
  $('column-type').value = column?.kind || 'text';
  $('column-max').value = column?.max ?? '';
  $('column-include').checked = column?.includeInTotal ?? column?.max !== undefined;
  syncMaximum();
  $('column-name').focus();
}

function closeColumnMenu() { $('column-menu').hidden = true; menuColumnId = null; }
function syncMaximum() {
  const isNumber = $('column-type').value === 'number';
  $('maximum-wrap').hidden = !isNumber;
  $('include-wrap').hidden = !isNumber;
  if (isNumber && !menuColumnId) $('column-include').checked = Boolean($('column-max').value);
}
function columnAction(operation) {
  const data = cloneTable(session.data);
  try {
    operation(data);
    commit(data, 'Updated column · Undo');
    closeColumnMenu();
    $('add-column').focus();
  } catch (error) { announce(error.message); }
}

function entryOptions() {
  return { mode: mode() === 'fill' ? 'fill' : 'rows', columnId: $('fill-column').value, selectedCell: selected };
}

function apply(options) {
  const live = options?.live === true;
  if (!live && speech.listening()) { speech.stop(); return false; }
  if (field.value === lastApplied) { announce('This text was already applied. Edit it to apply another change.'); return false; }
  const transcript = options?.heard ? options : speech.transcriptInfo();
  const heard = transcript?.heard ?? field.value;
  const used = transcript?.used;
  const reportTranscript = live || Boolean(used);
  const spoken = splitTrigger(field.value);
  if (spoken.apply) { field.value = spoken.text; speech.syncField(); }
  const result = execute(session, field.value, entryOptions());
  if (result.help) { showHelp(); announce(reportTranscript ? voiceResultMessage(heard, result.message, used) : result.message); field.value = ''; speech.syncField(); return true; }
  if (!result.ok) { announce(reportTranscript ? voiceResultMessage(heard, `${result.message} Say it again.`, used) : result.message); field.focus(); return false; }
  session = result.session;
  changed = result.changed || [];
  lastApplied = null;
  field.value = '';
  speech.syncField();
  const saved = persist();
  renderColumnSelect();
  if (result.mode) setMode(result.mode, result.columnId);
  renderTable();
  const message = withSaveWarning(result.message, saved);
  announce(reportTranscript ? voiceResultMessage(heard, message, used) : message);
  if (changed.length) selectCell(changed.at(-1).rowId, changed.at(-1).columnId, false);
  field.focus();
  return true;
}

function setMode(next, columnId) {
  document.querySelector(`input[name="mode"][value="${next}"]`).checked = true;
  if (columnId) $('fill-column').value = columnId;
  renderHint();
}

function showHelp() {
  $('help-panel').hidden = false;
  $('help-button').setAttribute('aria-expanded', 'true');
}

const speech = setupSpeech({ field, button: $('listen'), announce, onTextChange: () => { lastApplied = null; }, onVoiceApply: apply,
  validateTranscript: text => {
    const result = execute(session, splitTrigger(text).text, entryOptions());
    return result.ok ? (result.changed ?? []).map(change => ({ rowId: change.rowId, columnId: change.columnId,
      value: result.session.data.rows.find(row => row.id === change.rowId)?.cells[change.columnId] })) : null;
  }, autoApply: () => $('auto-apply').checked, pending: text => pendingEntry(session, text, entryOptions()) });
field.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); apply(); }
});
$('apply').addEventListener('click', apply);
$('undo-text').addEventListener('click', () => speech.undoText());
$('undo-change').addEventListener('click', () => {
  const result = undoChange(session);
  session = result.session;
  changed = [];
  const saved = persist();
  renderColumnSelect();
  renderTable();
  announce(withSaveWarning(result.message, saved));
  $('undo-change').focus();
});
$('add-row').addEventListener('click', () => {
  const data = cloneTable(session.data);
  const row = addRow(data);
  const column = editableColumns(data)[0];
  commit(data, 'Added one row · Undo', [], column ? { rowId: row.id, columnId: column.id } : null);
});
$('load-example').addEventListener('click', () => {
  $('fill-column').value = '';
  commit(exampleTable(), 'Loaded example class · Undo');
  setMode('fill', session.data.columns.find(column => column.name === 'Maths')?.id);
  $('sample-fill').hidden = false;
  $('load-example').blur();
  field.focus();
});
$('empty-import').addEventListener('click', () => $('import-file').click());
$('empty-add-row').addEventListener('click', () => $('add-row').click());
$('sample-fill').addEventListener('click', () => {
  field.value = 'Om 15, Neha 18';
  speech.syncField();
  document.querySelector('input[name="mode"][value="fill"]').checked = true;
  $('fill-column').value = session.data.columns.find(column => column.name === 'Maths')?.id || preferredFillColumn(session.data) || '';
  renderHint();
  field.focus();
});
$('add-column').addEventListener('click', () => openColumnMenu(null));
$('column-type').addEventListener('change', syncMaximum);
$('column-max').addEventListener('input', () => { if (!menuColumnId) $('column-include').checked = Boolean($('column-max').value); });
$('column-add').addEventListener('click', () => columnAction(data => addColumn(data, $('column-name').value, $('column-type').value, $('column-max').value || undefined, $('column-type').value === 'number' ? $('column-include').checked : undefined)));
$('column-save').addEventListener('click', () => columnAction(data => {
  renameColumn(data, menuColumnId, $('column-name').value);
  retypeColumn(data, menuColumnId, $('column-type').value, $('column-max').value || undefined, $('column-type').value === 'number' ? $('column-include').checked : undefined);
}));
$('column-menu').addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.target.tagName === 'BUTTON') return;
  event.preventDefault();
  $('column-menu').dataset.mode === 'add' ? $('column-add').click() : $('column-save').click();
});
$('column-left').addEventListener('click', () => columnAction(data => moveColumn(data, menuColumnId, -1)));
$('column-right').addEventListener('click', () => columnAction(data => moveColumn(data, menuColumnId, 1)));
$('column-sort-asc').addEventListener('click', () => columnAction(data => sortRows(data, menuColumnId, 'asc')));
$('column-sort-desc').addEventListener('click', () => columnAction(data => sortRows(data, menuColumnId, 'desc')));
$('column-delete').addEventListener('click', () => columnAction(data => deleteColumn(data, menuColumnId)));
$('column-cancel').addEventListener('click', closeColumnMenu);
$('import-button').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const data = importCsv(await file.text());
    $('fill-column').value = '';
    commit(data, `Imported ${data.rows.length} rows · Undo`);
    $('import-button').focus();
  } catch (error) { announce(`Import failed: ${error.message}`); }
  event.target.value = '';
});
$('download').addEventListener('click', () => {
  const blob = new Blob([exportCsv(session.data)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'saymarks.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  announce('CSV downloaded.');
  $('download').focus();
});
$('clear-table').addEventListener('click', () => {
  if (!window.confirm('Clear the entire table? You can undo this change.')) return;
  $('fill-column').value = '';
  commit(emptyTable(), 'Cleared table · Undo');
  $('sample-fill').hidden = true;
  $('clear-table').focus();
});
$('help-button').addEventListener('click', () => {
  const open = $('help-panel').hidden;
  $('help-panel').hidden = !open;
  $('help-button').setAttribute('aria-expanded', String(open));
});
for (const radio of document.querySelectorAll('input[name="mode"]')) radio.addEventListener('change', renderHint);
$('fill-column').addEventListener('change', renderHint);
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (!$('column-menu').hidden) { closeColumnMenu(); $('add-column').focus(); }
  else if (!$('help-panel').hidden) { $('help-panel').hidden = true; $('help-button').setAttribute('aria-expanded', 'false'); $('help-button').focus(); }
});
document.addEventListener('click', event => {
  if (!$('column-menu').hidden && !event.target.closest('#column-menu') && !event.target.closest('th button') && event.target !== $('add-column')) closeColumnMenu();
  if (!$('help-panel').hidden && !event.target.closest('#help-panel') && !event.target.closest('#help-button')) {
    $('help-panel').hidden = true;
    $('help-button').setAttribute('aria-expanded', 'false');
  }
});
renderColumnSelect();
renderTable();
if (storageReport.damaged) announce('Saved data was damaged. A copy was kept in this browser; starting a blank table.');
