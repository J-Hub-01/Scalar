import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addColumn, addRow, emptyTable, moveColumn, retypeColumn, setCell, valueFor,
  renameColumn, deleteColumn, calculated
} from '../src/model.js';
import { execute, createSession } from '../src/engine.js';
import { parseNumber, parseRows } from '../src/parser.js';

function configured() {
  const data = emptyTable();
  const roll = addColumn(data, 'Roll No', 'id');
  const maths = addColumn(data, 'Maths', 'number');
  const science = addColumn(data, 'Science', 'number', 30);
  moveColumn(data, roll.id, -1);
  return { data, roll, maths, science };
}

test('blank table begins with automatic S.No and editable Name', () => {
  const data = emptyTable();
  assert.deepEqual(data.columns.map(column => [column.name, column.kind]), [['S.No', 'serial'], ['Name', 'text']]);
  assert.deepEqual(parseRows(data, 'Aman Rao, Neha Das'), [{ name: 'Aman Rao' }, { name: 'Neha Das' }]);
});

test('unseparated mixed ID, Text and Number values add two rows atomically', () => {
  const { data, roll, maths, science } = configured();
  let result = execute(createSession(data), 'E25543 Om 20 25 E25544 Neha Das 18 22');
  assert.equal(result.ok, true, result.message);
  assert.equal(result.session.data.rows.length, 2);
  assert.deepEqual(result.session.data.rows.map(row => [row.cells[roll.id], row.cells.name, row.cells[maths.id], row.cells[science.id]]), [
    ['E25543', 'Om', '20', '25'], ['E25544', 'Neha Das', '18', '22']
  ]);
  assert.equal(result.message, 'Added 2 rows · Undo');
  result = execute(result.session, 'E 25545 Tara 16 21');
  assert.equal(result.session.data.rows[2].cells[roll.id], 'E25545');
});

test('commas, full stops, newlines and next separate values while decimals stay intact', () => {
  const { data, maths } = configured();
  const result = execute(createSession(data), 'E1 Om, 15.5. 20\nE2 Neha next E3 Tara 12 13');
  assert.equal(result.ok, true, result.message);
  assert.equal(result.session.data.rows.length, 3);
  assert.equal(result.session.data.rows[0].cells[maths.id], '15.5');
  assert.equal(result.session.data.rows[1].cells[maths.id], undefined);
  const full = execute(createSession(data), 'E1 Om 15 20 next E2 Neha 18 22');
  assert.equal(full.ok, true, full.message);
});

test('adjacent Text columns ask for separators and Next Das is never silently dropped', () => {
  const data = emptyTable();
  addColumn(data, 'Remark', 'text');
  const before = createSession(data);
  const bad = execute(before, 'Om helpful');
  assert.equal(bad.ok, false);
  assert.equal(bad.session, before);
  assert.match(bad.message, /separator/i);
  const named = execute(createSession(), 'Next Das');
  assert.equal(named.ok, true);
  assert.equal(named.session.data.rows[0].cells.name, 'Next Das');
  const ambiguous = execute(createSession(), 'Om next Das');
  assert.equal(ambiguous.ok, false);
  assert.match(ambiguous.message, /comma or new line/);
});

test('skip and empty leave blank values; invalid value reports row and column without change', () => {
  const { data } = configured();
  const session = createSession(data);
  const valid = execute(session, 'E1 Om skip 20');
  assert.equal(valid.ok, true, valid.message);
  const invalid = execute(session, 'E1 Om 15 31');
  assert.equal(invalid.ok, false);
  assert.equal(invalid.session, session);
  assert.match(invalid.message, /Row 1, Science: “31” exceeds maximum 30/);
});

test('fill column matches exact or unique first word and can fill downward', () => {
  const { data, maths } = configured();
  execute(createSession(data), 'E1 Om empty 20 E2 Neha Das empty 21');
  addRow(data, { name: 'Om' });
  addRow(data, { name: 'Neha Das' });
  const session = createSession(data);
  const result = execute(session, 'Om 15, Neha 18', { mode: 'fill', columnId: maths.id });
  assert.equal(result.ok, true, result.message);
  assert.deepEqual(result.session.data.rows.map(row => row.cells[maths.id]), ['15', '18']);
  const down = execute(session, '15 18', { mode: 'fill', columnId: maths.id, startRow: 0 });
  assert.equal(down.ok, true, down.message);
});

test('fill never overwrites or substitutes a near name, and rejects partial numbers', () => {
  const { data, maths } = configured();
  const row = addRow(data, { name: 'Raj' });
  setCell(data, row.id, maths.id, '10');
  const session = createSession(data);
  const wrongName = execute(session, 'Ram 15', { mode: 'fill', columnId: maths.id });
  assert.equal(wrongName.ok, false);
  assert.match(wrongName.message, /Did you mean “Raj”/);
  assert.equal(wrongName.session, session);
  const overwrite = execute(session, 'Raj 15', { mode: 'fill', columnId: maths.id });
  assert.equal(overwrite.ok, false);
  const partial = execute(createSession({ ...data, rows: [{ ...row, cells: { name: 'Raj' } }] }), 'Raj 15 and a half', { mode: 'fill', columnId: maths.id });
  assert.equal(partial.ok, false);
});

test('change command overwrites, missing reports blanks, undo restores', () => {
  const { data, maths } = configured();
  const row = addRow(data, { name: 'Om' });
  setCell(data, row.id, maths.id, '10');
  let session = createSession(data);
  const result = execute(session, 'Change Om Maths to 17');
  assert.equal(result.ok, true, result.message);
  session = result.session;
  assert.equal(session.data.rows[0].cells[maths.id], '17');
  assert.match(execute(session, 'Who is missing in Science').message, /Om/);
  session = execute(session, 'Undo').session;
  assert.equal(session.data.rows[0].cells[maths.id], '10');
});

test('Add column defaults to Text and unknown destructive text changes nothing', () => {
  const session = createSession();
  const added = execute(session, 'Add column Remarks');
  assert.equal(added.session.data.columns.at(-1).kind, 'text');
  for (const raw of ['Remove everything', 'Delete row one', 'Clear all']) {
    const result = execute(session, raw);
    assert.equal(result.ok, false);
    assert.equal(result.session, session);
  }
});

test('columns can be renamed, retyped if values fit, moved and deleted', () => {
  const data = emptyTable();
  const column = addColumn(data, 'Score');
  const row = addRow(data, { [column.id]: '15' });
  renameColumn(data, column.id, 'Maths');
  retypeColumn(data, column.id, 'number', 20);
  assert.equal(valueFor(data, row, data.columns.at(-1)), '15');
  moveColumn(data, column.id, -1);
  assert.equal(data.columns[1].id, column.id);
  assert.throws(() => retypeColumn(data, column.id, 'number', 10));
  deleteColumn(data, column.id);
  assert.equal(data.rows[0].cells[column.id], undefined);
});

test('IDs preserve leading zeros and remain unique; calculated columns derive values', () => {
  const data = emptyTable();
  const id = addColumn(data, 'Code', 'id');
  const number = addColumn(data, 'Score', 'number', undefined, true);
  const a = addRow(data, { [id.id]: 'E001', [number.id]: '20' });
  assert.throws(() => addRow(data, { [id.id]: 'e001' }));
  assert.equal(a.cells[id.id], 'E001');
  assert.equal(calculated(data).get(a.id).total, '20');
  assert.equal(parseNumber('fifteen and a half'), null);
});

test('adjacent Text values work with separators and serial cells stay read-only', () => {
  const data = emptyTable();
  const remark = addColumn(data, 'Remark', 'text');
  const result = execute(createSession(data), 'Next Das, ready');
  assert.equal(result.ok, true, result.message);
  assert.equal(result.session.data.rows[0].cells.name, 'Next Das');
  assert.equal(result.session.data.rows[0].cells[remark.id], 'ready');
  assert.throws(() => setCell(result.session.data, result.session.data.rows[0].id, 'serial', '9'), /read-only/);
});

test('Total, Average and Rank calculate from Number columns', () => {
  const data = emptyTable();
  const maths = addColumn(data, 'Maths', 'number', undefined, true);
  const science = addColumn(data, 'Science', 'number', undefined, true);
  const total = addColumn(data, 'Total', 'total');
  const average = addColumn(data, 'Average', 'average');
  const rank = addColumn(data, 'Rank', 'rank');
  const om = addRow(data, { name: 'Om', [maths.id]: '20', [science.id]: '30' });
  const neha = addRow(data, { name: 'Neha', [maths.id]: '18', [science.id]: '22' });
  assert.deepEqual([valueFor(data, om, total), valueFor(data, om, average), valueFor(data, om, rank)], ['50', '25', '1']);
  assert.deepEqual([valueFor(data, neha, total), valueFor(data, neha, rank)], ['40', '2']);
});
