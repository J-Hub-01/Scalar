import test from 'node:test';
import assert from 'node:assert/strict';
import { entryGuide } from '../src/hint.js';
import { addColumn, addRow, emptyTable, setCell } from '../src/model.js';

test('entry guide follows editable columns and the next empty row', () => {
  const data = emptyTable();
  const roll = addColumn(data, 'Roll No', 'id');
  const maths = addColumn(data, 'Maths', 'number', 20);
  const first = addRow(data);
  setCell(data, first.id, data.columns[1].id, 'Om');
  setCell(data, first.id, roll.id, 'E25543');
  setCell(data, first.id, maths.id, '15');
  const empty = addRow(data);
  const guide = entryGuide(data, 'rows');
  assert.match(guide.hint, /row 2.*Name/);
  assert.match(guide.hint, /Name → Roll No → Maths/);
  assert.match(guide.placeholder, /Roll No|E25543/);
  assert.doesNotMatch(guide.placeholder, /Maths|Roll No|Name/);
  const fill = entryGuide(data, 'fill', maths.id, { rowId: empty.id, columnId: maths.id });
  assert.match(fill.hint, /row 2.*Maths/);
});
