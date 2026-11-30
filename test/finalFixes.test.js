import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, execute } from '../src/engine.js';
import { exampleTable } from '../src/example.js';
import { addColumn, calculated, setCell } from '../src/model.js';
import * as hint from '../src/hint.js';
import { exportCsv, importCsv } from '../src/csv.js';

test('1: skip and empty after Text occupy Number cells', () => {
  const base = createSession(exampleTable());
  for (const [input, science] of [['E25548 Sara empty 13', '13'], ['E25548 Sara skip skip', '']]) {
    const result = execute(base, input);
    assert.equal(result.ok, true, result.message);
    const row = result.session.data.rows.at(-1);
    const columns = result.session.data.columns;
    assert.equal(row.cells[columns[2].id], 'Sara');
    assert.equal(row.cells[columns[3].id] ?? '', '');
    assert.equal(row.cells[columns[4].id] ?? '', science);
  }
});

test('2: Fill rejects duplicate named rows and accepts a split ID', () => {
  const data = exampleTable();
  const maths = data.columns.find(column => column.name === 'Maths');
  const session = createSession(data);
  const duplicate = execute(session, 'Om 15, Om 18', { mode: 'fill', columnId: maths.id });
  assert.equal(duplicate.ok, false);
  assert.deepEqual(duplicate.session.data, data);
  const split = execute(session, 'E 25543 15', { mode: 'fill', columnId: maths.id });
  assert.equal(split.ok, true, split.message);
  assert.equal(split.session.data.rows[0].cells[maths.id], '15');
});

test('3: Fill defaults to the first Number column and hint follows chosen empty cell', () => {
  const data = exampleTable();
  const maths = data.columns.find(column => column.name === 'Maths');
  assert.equal(hint.preferredFillColumn(data), maths.id);
  const selected = { rowId: data.rows[2].id, columnId: maths.id };
  assert.match(hint.entryGuide(data, 'fill', maths.id, selected).hint, /row 3, Maths/);
  setCell(data, data.rows[2].id, maths.id, '12');
  assert.match(hint.entryGuide(data, 'fill', maths.id, selected).hint, /row 1, Maths/);
});

test('4: CSV round trip restores maxima and calculated types with blank marks', () => {
  const data = exampleTable();
  addColumn(data, 'Total', 'total');
  addColumn(data, 'Average', 'average');
  addColumn(data, 'Rank', 'rank');
  const csv = exportCsv(data);
  assert.match(csv, /"Maths \(out of 20\)"/);
  const restored = importCsv(csv);
  assert.deepEqual(restored.columns.map(column => [column.name, column.kind, column.max]),
    data.columns.map(column => [column.name, column.kind, column.max]));
  assert.deepEqual(restored.rows.map(row => row.cells), data.rows.map((row, index) => {
    const cells = {};
    for (let at = 0; at < data.columns.length; at++) {
      const old = data.columns[at];
      const next = restored.columns[at];
      if (row.cells[old.id]) cells[next.id] = row.cells[old.id];
    }
    return cells;
  }));
  assert.deepEqual([...calculated(restored).values()], [...calculated(data).values()]);
  const imported = importCsv('Roll No,Name,Date,Code\n001,Ana,2026-11-30,A/1\n002,Bob,2026-11-30,A/1\n');
  assert.deepEqual(imported.columns.map(column => column.kind), ['serial', 'id', 'text', 'text', 'text']);
  assert.equal(imported.rows[0].cells[imported.columns[1].id], '001');
});

