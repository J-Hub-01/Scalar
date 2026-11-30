import test from 'node:test';
import assert from 'node:assert/strict';
import { addColumn, addRow, calculated, emptyTable, setCell } from '../src/model.js';
import { pasteBlock } from '../src/engine.js';
import { loadSessionReport, saveSession } from '../src/storage.js';

test('tab-separated paste fills a block atomically and can be undone', () => {
  const data = emptyTable();
  const score = addColumn(data, 'Score', 'number', 20);
  const first = addRow(data), second = addRow(data);
  const start = { rowId: first.id, columnId: 'name' };
  const session = { data, undo: [] };
  const good = pasteBlock(session, start, 'Om\t15\nNeha\t18');
  assert.equal(good.ok, true);
  assert.equal(good.session.data.rows[1].cells[score.id], '18');
  assert.equal(good.session.undo.length, 1);
  const bad = pasteBlock(session, start, 'Om\t15\nNeha\t25');
  assert.equal(bad.ok, false);
  assert.deepEqual(session.data, data);
  assert.equal(second.cells[score.id], undefined);
});

test('Number inclusion defaults to maximum presence; average and rank require all included values', () => {
  const data = emptyTable();
  const maths = addColumn(data, 'Maths', 'number', 20);
  const bonus = addColumn(data, 'Bonus', 'number');
  const science = addColumn(data, 'Science', 'number', 20);
  assert.equal(maths.includeInTotal, true);
  assert.equal(bonus.includeInTotal, false);
  const a = addRow(data), b = addRow(data);
  setCell(data, a.id, maths.id, 10);
  setCell(data, a.id, bonus.id, 100);
  setCell(data, b.id, maths.id, 9);
  setCell(data, b.id, science.id, 8);
  assert.equal(calculated(data).get(a.id).total, '10');
  assert.equal(calculated(data).get(a.id).average, 'Incomplete');
  assert.equal(calculated(data).get(a.id).rank, 'Incomplete');
  assert.equal(calculated(data).get(b.id).average, '8.5');
  assert.equal(calculated(data).get(b.id).rank, '1');
});

test('storage reports saving failure and preserves damaged raw data', () => {
  const items = new Map([['saymarks-table-v2', '{broken']]);
  const storage = {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value)
  };
  const report = loadSessionReport(storage);
  assert.equal(report.session, null);
  assert.equal(report.damaged, true);
  assert.equal(items.get('saymarks-table-v2-damaged'), '{broken');
  const failing = { setItem() { throw new Error('quota'); } };
  assert.equal(saveSession(failing, { data: emptyTable(), undo: [] }), false);
});
