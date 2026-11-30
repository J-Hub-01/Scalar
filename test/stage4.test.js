import test from 'node:test';
import assert from 'node:assert/strict';
import { addColumn, addRow, emptyTable } from '../src/model.js';
import { exportCsv, importCsv, parseCsv } from '../src/csv.js';
import { loadSession, migrateOld, saveSession } from '../src/storage.js';
import { createSession } from '../src/engine.js';

function storage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

test('CSV round trip infers ID and Number types and keeps leading zeros', () => {
  const data = emptyTable();
  const id = addColumn(data, 'Roll No', 'id');
  const maths = addColumn(data, 'Maths', 'number', 30);
  addRow(data, { name: 'Om', [id.id]: 'E001', [maths.id]: '20.5' });
  addRow(data, { name: 'Neha', [id.id]: '00123', [maths.id]: '18' });
  const text = exportCsv(data);
  assert.match(text, /"Roll No"/);
  assert.doesNotMatch(text, /\[Number/);
  const restored = importCsv(text);
  assert.equal(restored.columns.find(column => column.name === 'Roll No').kind, 'id');
  assert.equal(restored.columns.find(column => column.name === 'Maths').kind, 'number');
  assert.equal(restored.columns.find(column => column.name === 'Maths').max, undefined);
  assert.equal(restored.rows[1].cells[restored.columns.find(column => column.name === 'Roll No').id], '00123');
});

test('CSV ignores blank rows and generic numeric or ID columns are typed', () => {
  const csv = 'Name,Code,Score\nOm,E001,20\n,,\nNeha,00123,18\n';
  const data = importCsv(csv);
  assert.equal(data.rows.length, 2);
  assert.equal(data.columns.find(column => column.name === 'Code').kind, 'id');
  assert.equal(data.columns.find(column => column.name === 'Score').kind, 'number');
  addRow(data);
  assert.equal(parseCsv(exportCsv(data)).length, 3);
});

test('CSV rejects duplicate IDs and malformed rows atomically', () => {
  assert.throws(() => importCsv('Name,Code [ID]\nOm,E001\nNeha,e001\n'), /CSV row 3/);
  assert.throws(() => importCsv('Name,Score\nOm,15,16\n'), /CSV row 2/);
});

test('old student draft migrates without losing Roll, Name and marks', () => {
  const old = {
    columns: [{ id: 'roll', name: 'Roll', kind: 'roll' }, { id: 'name', name: 'Name', kind: 'name' }, { id: 'c1', name: 'Maths', kind: 'subject', max: 20 }],
    students: [{ id: 1, roll: 7, name: 'Om', cells: { c1: '15' } }]
  };
  const data = migrateOld(old);
  assert.equal(data.columns[0].name, 'S.No');
  assert.equal(data.columns.find(column => column.name === 'Roll').kind, 'id');
  assert.equal(data.rows[0].cells[data.columns.find(column => column.name === 'Roll').id], '7');
  assert.equal(data.rows[0].cells[data.columns.find(column => column.name === 'Maths').id], '15');
  const local = storage();
  local.setItem('saymarks-class-v1', JSON.stringify(old));
  assert.equal(loadSession(local).data.rows.length, 1);
});

test('invalid saved data is rejected without throwing and undo survives valid reload', () => {
  const local = storage();
  local.setItem('saymarks-table-v2', '{broken');
  assert.equal(loadSession(local), null);
  const session = createSession();
  session.undo.push(emptyTable());
  assert.equal(saveSession(local, session), true);
  assert.equal(loadSession(local).undo.length, 1);
});
