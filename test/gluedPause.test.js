import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, execute, pendingEntry } from '../src/engine.js';
import { exampleTable } from '../src/example.js';
import { setupSpeech } from '../src/speech.js';

function table(maximum = 20) {
  const data = exampleTable();
  for (const column of data.columns.filter(item => ['Maths', 'Science'].includes(item.name))) column.max = maximum;
  return createSession(data);
}

function checkRow(result, values) {
  const row = result.session.data.rows.at(-1);
  assert.deepEqual(['Roll No', 'Name', 'Maths', 'Science'].map(name => {
    const column = result.session.data.columns.find(item => item.name === name);
    return row.cells[column.id] ?? '';
  }), values);
}

test('glued, digit-separated, and word-separated marks all complete the row', () => {
  for (const input of ['E25550 Jay 1312', 'E25550 Jay 13 12', 'E25550 Jay thirteen twelve']) {
    const session = table();
    assert.equal(pendingEntry(session, input, { mode: 'rows' }), null, input);
    const result = execute(session, input, { mode: 'rows' });
    assert.equal(result.ok, true, `${input}: ${result.message}`);
    checkRow(result, ['E25550', 'Jay', '13', '12']);
    if (input.endsWith('1312')) assert.match(result.message, /Heard 1312, read as 13 and 12/);
  }
});

test('max 100 still chooses only the valid 13 and 12 split', () => {
  const session = table(100);
  assert.equal(pendingEntry(session, 'E25550 Jay 1312', { mode: 'rows' }), null);
  const result = execute(session, 'E25550 Jay 1312', { mode: 'rows' });
  assert.equal(result.ok, true, result.message);
  checkRow(result, ['E25550', 'Jay', '13', '12']);
});

test('a completed glued phrase applies after the pause and the next phrase starts a new row', async () => {
  let session = table();
  const instances = [];
  const listeners = {};
  const field = { value: '', focus() {}, addEventListener: (name, handler) => { listeners[name] = handler; } };
  const button = { querySelector: () => null, addEventListener: (name, handler) => { listeners[name] = handler; } };
  globalThis.window = { SpeechRecognition: class {
    start() { instances.push(this); }
    stop() { this.onend(); }
    abort() {}
  } };
  globalThis.document = { addEventListener() {} };
  setupSpeech({ field, button, announce() {}, autoApply: () => true, pause: 10,
    pending: text => pendingEntry(session, text, { mode: 'rows' }),
    onVoiceApply: () => {
      const result = execute(session, field.value, { mode: 'rows' });
      if (result.ok) { session = result.session; field.value = ''; }
      return result.ok;
    } });
  listeners.click();
  const first = Object.assign([{ transcript: 'E25550 Jay 1312' }], { isFinal: true });
  instances[0].onresult({ results: [first] });
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(session.data.rows.length, 6);
  checkRow({ session }, ['E25550', 'Jay', '13', '12']);
  const second = Object.assign([{ transcript: 'E25551 Rae 14 15' }], { isFinal: true });
  instances[0].onresult({ results: [first, second] });
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(session.data.rows.length, 7);
  checkRow({ session }, ['E25551', 'Rae', '14', '15']);
});
