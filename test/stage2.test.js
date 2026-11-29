import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addColumn, addRow, cloneTable, deleteColumn, deleteRow, emptyTable,
  moveColumn, retypeColumn, setCell, sortRows, valueFor
} from '../src/model.js';
import { commitData, createSession, undoChange } from '../src/engine.js';
import { loadSession, saveSession } from '../src/storage.js';

const fakeStorage = () => {
  const map = new Map();
  return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
};

test('+ Row adds a real empty row with automatic serial number', () => {
  const data = emptyTable();
  const row = addRow(data);
  assert.equal(data.rows.length, 1);
  assert.deepEqual(row.cells, {});
  assert.equal(valueFor(data, row, data.columns[0]), '1');
});

test('cell changes validate ID and Number, and one undo restores them', () => {
  const data = emptyTable();
  const id = addColumn(data, 'Roll No', 'id');
  const number = addColumn(data, 'Maths', 'number', 20);
  const first = addRow(data);
  const second = addRow(data);
  setCell(data, first.id, id.id, 'E001');
  assert.throws(() => setCell(data, second.id, id.id, 'e001'));
  assert.throws(() => setCell(data, first.id, number.id, '21'));
  const before = createSession(cloneTable(data));
  const edited = cloneTable(data);
  setCell(edited, first.id, number.id, '19');
  const saved = commitData(before, edited);
  assert.equal(undoChange(saved).session.data.rows[0].cells[number.id], undefined);
});

test('deleting rows and columns is undoable', () => {
  const data = emptyTable();
  const column = addColumn(data, 'Remark');
  const row = addRow(data, { [column.id]: 'Ready' });
  let session = createSession(data);
  let next = cloneTable(session.data);
  deleteRow(next, row.id);
  session = commitData(session, next);
  assert.equal(session.data.rows.length, 0);
  session = undoChange(session).session;
  assert.equal(session.data.rows.length, 1);
  next = cloneTable(session.data);
  deleteColumn(next, column.id);
  session = commitData(session, next);
  assert.equal(session.data.columns.length, 2);
  session = undoChange(session).session;
  assert.equal(session.data.rows[0].cells[column.id], 'Ready');
});

test('rename, type, move and sort columns; undo restores order', () => {
  const data = emptyTable();
  const score = addColumn(data, 'Score', 'number');
  addRow(data, { name: 'B', [score.id]: '2' });
  addRow(data, { name: 'A', [score.id]: '10' });
  let session = createSession(data);
  const next = cloneTable(data);
  moveColumn(next, score.id, -1);
  sortRows(next, score.id, 'desc');
  session = commitData(session, next);
  assert.deepEqual(session.data.rows.map(row => row.cells.name), ['A', 'B']);
  session = undoChange(session).session;
  assert.deepEqual(session.data.rows.map(row => row.cells.name), ['B', 'A']);
  retypeColumn(session.data, score.id, 'id');
  assert.equal(session.data.columns.at(-1).kind, 'id');
  assert.throws(() => retypeColumn(session.data, score.id, 'serial'), /Clear existing values/);
});

test('undo history survives saving and reload', () => {
  const storage = fakeStorage();
  let session = createSession();
  const next = cloneTable(session.data);
  addRow(next, { name: 'Om' });
  session = commitData(session, next);
  assert.equal(saveSession(storage, session), true);
  const restored = loadSession(storage);
  assert.equal(restored.undo.length, 1);
  assert.equal(undoChange(restored).session.data.rows.length, 0);
});
