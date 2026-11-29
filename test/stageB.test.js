import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, execute } from '../src/engine.js';
import { addColumn, addRow, calculated, emptyTable } from '../src/model.js';

function table() {
  const data = emptyTable();
  const maths = addColumn(data, 'Maths', 'number', 20);
  return { data, maths };
}

test('Change accepts number words and numbered column commands', () => {
  const { data, maths } = table();
  const row = addRow(data, { name: 'Om' });
  const changed = execute(createSession(data), 'Change Om Maths to fifteen');
  assert.equal(changed.ok, true, changed.message);
  assert.equal(changed.session.data.rows[0].cells[maths.id], '15');
  for (const command of ['Add column Science out of twenty', 'Add column Biology number', 'Add total column', 'Add average column', 'Add rank column']) {
    const result = execute(createSession(), command);
    assert.equal(result.ok, true, `${command}: ${result.message}`);
    assert.notEqual(result.session.data.columns.at(-1).kind, 'text', command);
  }
  assert.equal(row.cells.name, 'Om');
});

test('Number stores Absent and excludes it from calculations', () => {
  const { data, maths } = table();
  const science = addColumn(data, 'Science', 'number', 20);
  const result = execute(createSession(data), 'Om absent 15');
  assert.equal(result.ok, true, result.message);
  const row = result.session.data.rows[0];
  assert.equal(row.cells[maths.id], 'Absent');
  assert.equal(row.cells[science.id], '15');
  assert.equal(calculated(result.session.data).get(row.id).total, '15');
});

test('ID accepts hyphen and slash; split digit chunks join only before Text', () => {
  const data = emptyTable();
  const id = addColumn(data, 'Roll No', 'id');
  const joined = execute(createSession(data), 'Om E 255 43');
  assert.equal(joined.ok, false, 'ID after Text is ambiguous without a following Text column');
  const arranged = emptyTable();
  arranged.columns = [arranged.columns[0]];
  arranged.nextColumnId = 1;
  const code = addColumn(arranged, 'Roll No', 'id');
  addColumn(arranged, 'Name', 'text');
  const result = execute(createSession(arranged), 'E 255 43 Om');
  assert.equal(result.ok, true, result.message);
  assert.equal(result.session.data.rows[0].cells[code.id], 'E25543');
  for (const value of ['E-25543', 'E/25543']) {
    const next = execute(createSession(arranged), `${value} Om`);
    assert.equal(next.ok, true, `${value}: ${next.message}`);
    assert.equal(next.session.data.rows[0].cells[code.id], value);
  }
  const ambiguous = emptyTable();
  ambiguous.columns = [ambiguous.columns[0]];
  const otherId = addColumn(ambiguous, 'Roll No', 'id');
  addColumn(ambiguous, 'Maths', 'number');
  const bad = execute(createSession(ambiguous), 'E 255 43 20');
  assert.equal(bad.ok, false);
  assert.equal(bad.session.data.rows.length, 0);
  assert.ok(otherId.id);
  assert.ok(id.id);
});

test('Fill column accepts comma-separated name and value groups and rejects two-number groups', () => {
  const { data, maths } = table();
  addRow(data, { name: 'Om' });
  addRow(data, { name: 'Neha' });
  const session = createSession(data);
  const result = execute(session, 'Om, 15, Neha, 18', { mode: 'fill', columnId: maths.id });
  assert.equal(result.ok, true, result.message);
  assert.deepEqual(result.session.data.rows.map(row => row.cells[maths.id]), ['15', '18']);
  const bad = execute(session, '1 15, Neha 18', { mode: 'fill', columnId: maths.id });
  assert.equal(bad.ok, false);
  assert.match(bad.message, /separate|two numbers|ambiguous/i);
});

test('Add rows reuses completely empty rows and Fill starts at selected or first empty cell', () => {
  const { data, maths } = table();
  addRow(data);
  addRow(data);
  const added = execute(createSession(data), 'Om 15 Neha 18');
  assert.equal(added.ok, true, added.message);
  assert.equal(added.session.data.rows.length, 2);
  const more = addRow(added.session.data, { name: 'Tara' });
  const first = execute(createSession(added.session.data), '19', { mode: 'fill', columnId: maths.id });
  assert.equal(first.ok, true, first.message);
  assert.equal(first.session.data.rows[2].cells[maths.id], '19');
  const selected = execute(createSession(added.session.data), '17', { mode: 'fill', columnId: maths.id, selectedCell: { rowId: more.id, columnId: maths.id } });
  assert.equal(selected.ok, true, selected.message);
  assert.equal(selected.session.data.rows[2].cells[maths.id], '17');
});
