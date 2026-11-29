import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, execute } from '../src/engine.js';
import { addColumn, emptyTable } from '../src/model.js';

function marks(max = 20) {
  const data = emptyTable();
  addColumn(data, 'Maths', 'number', max);
  return createSession(data);
}

test('bad values cannot be absorbed into Text or split around a maximum', () => {
  for (const [session, input] of [
    [marks(), 'Aman 25 18'],
    [createSession(), 'Aman absent'],
    [createSession(), 'Aman 1518'],
    [marks(), 'Aman twenty one 5']
  ]) {
    const result = execute(session, input);
    assert.equal(result.ok, false, `${input}: ${result.message}`);
    assert.equal(result.session, session, input);
    assert.equal(session.data.rows.length, 0, input);
    assert.match(result.message, /Nothing changed/i);
  }
});

test('unseparated Text stops before any number, number word, absent or ID-like token', () => {
  const session = createSession();
  for (const input of ['Aman 15', 'Aman twenty', 'Aman absent', 'Aman E25543']) {
    const result = execute(session, input);
    assert.equal(result.ok, false, input);
    assert.equal(result.session, session);
  }
});

test('unsupported command prefixes never become row text', () => {
  const session = createSession();
  for (const verb of ['add', 'delete', 'remove', 'rename', 'read', 'select', 'sort', 'clear', 'undo', 'change', 'show', 'help']) {
    const result = execute(session, `${verb} everything`);
    assert.equal(result.ok, false, verb);
    assert.equal(result.session, session, verb);
  }
  assert.equal(execute(session, 'Add column Remarks').ok, true);
});
