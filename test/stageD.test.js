import test from 'node:test';
import assert from 'node:assert/strict';
import { exampleTable } from '../src/example.js';
import { exportCsv, importCsv } from '../src/csv.js';
import { createSession, execute } from '../src/engine.js';

test('example class has five fictional students and blank Maths and Science marks', () => {
  const data = exampleTable();
  assert.deepEqual(data.columns.map(column => [column.name, column.kind]), [
    ['S.No', 'serial'], ['Roll No', 'id'], ['Name', 'text'], ['Maths', 'number'], ['Science', 'number']
  ]);
  assert.deepEqual(data.columns.slice(-2).map(column => column.max), [20, 20]);
  assert.equal(data.rows.length, 5);
  assert.ok(data.rows.every(row => row.cells[data.columns[3].id] === undefined && row.cells[data.columns[4].id] === undefined));
});

test('CSV carries maximum headers and infers ID and Number while retaining leading zeros and separators', () => {
  const data = exampleTable();
  const csv = exportCsv(data);
  assert.equal(csv.replace(/^\uFEFF/, '').split('\r\n')[0], '"S.No","Roll No","Name","Maths (out of 20)","Science (out of 20)"');
  const restored = importCsv('Roll No,Name,Maths\n001-2/3,Om,15\nE25543,Neha,18\n');
  assert.deepEqual(restored.columns.map(column => column.kind), ['serial', 'id', 'text', 'number']);
  assert.equal(restored.rows[0].cells[restored.columns[1].id], '001-2/3');
});

test('failed command gives one Nothing changed phrase', () => {
  const result = execute(createSession(), 'Change Unknown Maths to 15');
  assert.equal(result.ok, false);
  assert.equal(result.message.match(/Nothing changed\./g)?.length, 1);
});
