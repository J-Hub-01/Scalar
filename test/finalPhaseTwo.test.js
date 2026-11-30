import test from 'node:test';
import assert from 'node:assert/strict';
import { addColumn, addRow, calculated, emptyTable, setCell } from '../src/model.js';

test('5: Average and Rank say Incomplete when any included value is missing', () => {
  const data = emptyTable();
  const maths = addColumn(data, 'Maths', 'number', 20);
  const science = addColumn(data, 'Science', 'number', 20);
  const row = addRow(data, { name: 'Aman', [maths.id]: '15' });
  assert.equal(calculated(data).get(row.id).average, 'Incomplete');
  assert.equal(calculated(data).get(row.id).rank, 'Incomplete');
  setCell(data, row.id, science.id, '18');
  assert.equal(calculated(data).get(row.id).average, '16.5');
  assert.equal(calculated(data).get(row.id).rank, '1');
});
