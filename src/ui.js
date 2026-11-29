import { execute, createSession } from './engine.js';
import { calculated, editableColumns, valueFor } from './model.js';
import { setupSpeech } from './speech.js';

const $ = id => document.getElementById(id);
const field = $('command');
let session = createSession();
let selected = null;
let changed = [];
let lastApplied = null;

function announce(message) { $('message').textContent = message; }

function mode() { return document.querySelector('input[name="mode"]:checked').value; }

function renderHint() {
  const columns = editableColumns(session.data);
  const selectedColumn = session.data.columns.find(column => column.id === $('fill-column').value);
  const order = columns.map(column => column.name).join(' → ') || 'none';
  $('next-hint').textContent = mode() === 'rows'
    ? `Column order: ${order}. Next value: ${columns[0]?.name || 'add a column'} in a new row.`
    : `Fill ${selectedColumn?.name || 'choose a column'} from ${selected ? `row ${session.data.rows.findIndex(row => row.id === selected.rowId) + 1}` : 'the first row'}.`;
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
  if (session.data.columns.some(column => column.id === previous)) select.value = previous;
  renderHint();
}

function renderTable() {
  const table = $('data-table');
  table.replaceChildren();
  const head = document.createElement('thead');
  const headerRow = document.createElement('tr');
  for (const column of session.data.columns) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = column.name;
    headerRow.append(th);
  }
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
      td.setAttribute('aria-label', `Row ${session.data.rows.indexOf(row) + 1}, ${column.name}, ${td.textContent || 'blank'}`);
      if (selected?.rowId === row.id && selected?.columnId === column.id) td.classList.add('selected');
      if (changed.some(item => item.rowId === row.id && item.columnId === column.id)) td.classList.add('changed');
      td.addEventListener('click', () => { selected = { rowId: row.id, columnId: column.id }; renderTable(); renderHint(); });
      tr.append(td);
    }
    body.append(tr);
  }
  table.append(body);
}

function apply() {
  if (speech.listening()) { speech.stop(); return; }
  if (field.value === lastApplied) { announce('This text was already applied. Edit it to apply another change.'); return; }
  const result = execute(session, field.value, {
    mode: mode() === 'fill' ? 'fill' : 'rows',
    columnId: $('fill-column').value,
    startRow: selected ? session.data.rows.findIndex(row => row.id === selected.rowId) : 0
  });
  if (result.help) { showHelp(); announce(result.message); return; }
  if (!result.ok) { announce(result.message); field.focus(); return; }
  session = result.session;
  changed = result.changed || [];
  lastApplied = field.value;
  renderColumnSelect();
  renderTable();
  announce(result.message);
  if (changed.length) {
    const last = changed.at(-1);
    document.querySelector(`[data-row-id="${last.rowId}"][data-column-id="${last.columnId}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  field.focus();
  field.select();
}

function showHelp() {
  $('help-panel').hidden = false;
  $('help-button').setAttribute('aria-expanded', 'true');
}

const speech = setupSpeech({ field, button: $('listen'), announce, onTextChange: () => { lastApplied = null; } });
field.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); apply(); }
});
$('apply').addEventListener('click', apply);
$('undo-text').addEventListener('click', () => speech.undoText());
$('undo-change').addEventListener('click', () => {
  const result = execute(session, 'Undo');
  session = result.session;
  changed = [];
  renderColumnSelect();
  renderTable();
  announce(result.message);
});
$('help-button').addEventListener('click', () => {
  const open = $('help-panel').hidden;
  $('help-panel').hidden = !open;
  $('help-button').setAttribute('aria-expanded', String(open));
});
for (const radio of document.querySelectorAll('input[name="mode"]')) radio.addEventListener('change', renderHint);
$('fill-column').addEventListener('change', renderHint);
renderColumnSelect();
renderTable();
