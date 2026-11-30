import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, execute, pendingEntry } from '../src/engine.js';
import { exampleTable } from '../src/example.js';
import * as speech from '../src/speech.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const result = (transcript, isFinal) => Object.assign([{ transcript }], { isFinal });
const chromeEvent = (items, resultIndex) => {
  const results = { length: items.length, item: index => items[index] };
  items.forEach((item, index) => { results[index] = item; });
  return { results, resultIndex };
};
const scienceId = data => data.columns.find(column => column.name === 'Science').id;
const mathsId = data => data.columns.find(column => column.name === 'Maths').id;
const cell = (data, name, columnId) => data.rows.find(row => row.cells.name?.startsWith(name))?.cells[columnId];

function microphone({ session = createSession(exampleTable()), mode = 'fill', columnId = scienceId(session.data), pause = 10, useDefault = false } = {}) {
  const instances = [], listeners = {}, messages = [], attempts = [];
  const field = { value: '', focus() {}, select() {}, addEventListener(name, handler) { listeners[name] = handler; } };
  const button = { querySelector() { return null; }, addEventListener(name, handler) { listeners[name] = handler; } };
  globalThis.window = { SpeechRecognition: class {
    start() { instances.push(this); }
    stop() { this.onend(); }
    abort() {}
  } };
  globalThis.document = { addEventListener() {} };
  speech.setupSpeech({ field, button, ...(useDefault ? {} : { pause }), autoApply: () => true,
    announce: message => messages.push(message),
    pending: text => pendingEntry(session, text, { mode, columnId }),
    onVoiceApply: options => {
      const heard = field.value;
      const applied = execute(session, heard, { mode, columnId });
      attempts.push({ heard, result: applied, options });
      messages.push(speech.voiceResultMessage(heard, applied.message));
      if (applied.ok) { session = applied.session; field.value = ''; }
      return applied.ok;
    } });
  return { field, listeners, messages, attempts, instances, get session() { return session; } };
}

test('Chrome cumulative results apply sequential final phrases once, after interim updates', async () => {
  const mic = microphone();
  mic.listeners.click();
  const interim = result('Aman six', false);
  mic.instances[0].onresult(chromeEvent([interim], 0));
  await wait(25);
  assert.equal(mic.attempts.length, 0);
  const first = result('Aman 16', true);
  mic.instances[0].onresult(chromeEvent([first], 0));
  await wait(25);
  assert.equal(cell(mic.session.data, 'Aman', scienceId(mic.session.data)), '16');
  assert.equal(mic.field.value, '');
  const second = result('Tara 19', true);
  mic.instances[0].onresult(chromeEvent([first, second], 1));
  await wait(25);
  assert.equal(cell(mic.session.data, 'Tara', scienceId(mic.session.data)), '19');
  assert.deepEqual(mic.attempts.map(item => item.heard), ['Aman 16', 'Tara 19']);
});

test('one final breath fills both rows with or without punctuation or number words', async () => {
  for (const text of ['Aman 16, Tara 19', 'Aman 16 Tara 19', 'Aman sixteen Tara nineteen', 'Aman 16 and Tara 19']) {
    const mic = microphone();
    mic.listeners.click();
    mic.instances[0].onresult(chromeEvent([result(text, true)], 0));
    await wait(25);
    assert.equal(mic.attempts.length, 1, text);
    assert.equal(mic.attempts[0].result.ok, true, text);
    assert.equal(cell(mic.session.data, 'Aman', scienceId(mic.session.data)), '16');
    assert.equal(cell(mic.session.data, 'Tara', scienceId(mic.session.data)), '19');
    assert.match(mic.messages.at(-1), /Heard: "Aman/);
  }
});

test('a final result beside an interim result waits for the interim to become final', async () => {
  const mic = microphone();
  mic.listeners.click();
  const first = result('Aman 16', true);
  mic.instances[0].onresult(chromeEvent([first, result('Tara nine', false)], 0));
  await wait(25);
  assert.equal(mic.attempts.length, 0);
  mic.instances[0].onresult(chromeEvent([first, result('Tara 19', true)], 1));
  await wait(25);
  assert.equal(mic.attempts.length, 1);
  assert.equal(cell(mic.session.data, 'Tara', scienceId(mic.session.data)), '19');
});

test('identical existing Fill value is skipped while the rest applies atomically', () => {
  const initial = createSession(exampleTable());
  const science = scienceId(initial.data);
  const first = execute(initial, 'Aman 16', { mode: 'fill', columnId: science });
  const second = execute(first.session, 'Aman 16, Tara 19', { mode: 'fill', columnId: science });
  assert.equal(second.ok, true, second.message);
  assert.equal(second.changed.length, 1);
  assert.equal(cell(second.session.data, 'Tara', science), '19');
  assert.match(second.message, /Aman already 16/);
  const conflict = execute(first.session, 'Aman 14, Tara 19', { mode: 'fill', columnId: science });
  assert.equal(conflict.ok, false);
  assert.equal(cell(conflict.session.data, 'Tara', science), undefined);
});

test('Add rows skips identical cells on an existing ID and fills its empty marks', () => {
  const base = createSession(exampleTable());
  const first = execute(base, 'E25545 Aman Shah 16 18', { mode: 'rows' });
  assert.equal(first.ok, true, first.message);
  assert.equal(first.session.data.rows.length, base.data.rows.length);
  assert.match(first.message, /already/);
  const second = execute(first.session, 'E25545 Aman Shah 16 18', { mode: 'rows' });
  assert.equal(second.ok, true, second.message);
  assert.equal(second.session.data.rows.length, base.data.rows.length);
  assert.equal(second.session.undo.length, first.session.undo.length);
  const conflict = execute(base, 'E25545 Other Name 16 18', { mode: 'rows' });
  assert.equal(conflict.ok, false);
  assert.deepEqual(conflict.session.data, base.data);
});

test('Chrome batch skips identical Aman value and still fills Tara', async () => {
  const base = createSession(exampleTable());
  const science = scienceId(base.data);
  const filled = execute(base, 'Aman 16', { mode: 'fill', columnId: science }).session;
  const mic = microphone({ session: filled });
  mic.listeners.click();
  mic.instances[0].onresult(chromeEvent([result('Aman 16, Tara 19', true)], 0));
  await wait(25);
  assert.equal(mic.attempts.length, 1);
  assert.equal(mic.attempts[0].result.ok, true);
  assert.equal(cell(mic.session.data, 'Tara', science), '19');
});

test('rejected phrase stays visible but the next Chrome final replaces it', async () => {
  const base = createSession(exampleTable());
  const science = scienceId(base.data);
  const filled = execute(base, 'Aman 14', { mode: 'fill', columnId: science }).session;
  const mic = microphone({ session: filled });
  mic.listeners.click();
  const bad = result('Aman 16, Tara 19', true);
  mic.instances[0].onresult(chromeEvent([bad], 0));
  await wait(25);
  assert.equal(mic.attempts.at(-1).result.ok, false);
  assert.equal(mic.field.value, 'Aman 16, Tara 19');
  assert.match(mic.messages.at(-1), /^Heard: "Aman 16, Tara 19"/);
  assert.equal(cell(mic.session.data, 'Tara', science), undefined);
  const good = result('Tara 19', true);
  mic.instances[0].onresult(chromeEvent([bad, good], 1));
  await wait(25);
  assert.equal(mic.attempts.at(-1).heard, 'Tara 19');
  assert.equal(cell(mic.session.data, 'Tara', science), '19');
});

test('recognition restart does not duplicate a processed final or lose the next', async () => {
  const mic = microphone();
  mic.listeners.click();
  mic.instances[0].onresult(chromeEvent([result('Aman 16', true)], 0));
  await wait(25);
  mic.instances[0].onend();
  await wait(330);
  assert.equal(mic.instances.length, 2);
  mic.instances[1].onresult(chromeEvent([result('Tara 19', true)], 0));
  await wait(25);
  assert.deepEqual(mic.attempts.map(item => item.heard), ['Aman 16', 'Tara 19']);
});

test('Add rows repairs bounded digit runs and rejects uncertain glued IDs unchanged', () => {
  for (const text of ['E25550 Jay 1312', 'E25550 Jay 13 12', 'E25550 Jay thirteen twelve']) {
    const base = createSession(exampleTable());
    const applied = execute(base, text, { mode: 'rows' });
    assert.equal(applied.ok, true, text);
    assert.equal(applied.session.data.rows.at(-1).cells[mathsId(base.data)], '13');
    assert.equal(applied.session.data.rows.at(-1).cells[scienceId(base.data)], '12');
  }
  const noMax = exampleTable();
  noMax.columns.filter(column => column.kind === 'number').forEach(column => { delete column.max; });
  const base = createSession(noMax);
  assert.notEqual(pendingEntry(base, 'E25550 Jay 1312', { mode: 'rows' }), null);
  for (const session of [base, createSession(exampleTable())]) {
    const glued = execute(session, 'E25B25J1214', { mode: 'rows' });
    assert.equal(glued.ok, false);
    assert.deepEqual(glued.session.data, session.data);
    assert.match(glued.message, /separat|glued|unclear/i);
  }
});

test('default voice pause applies complete final within half a second', async () => {
  const mic = microphone({ useDefault: true });
  mic.listeners.click();
  mic.instances[0].onresult(chromeEvent([result('Aman 16', true)], 0));
  await wait(480);
  assert.equal(mic.attempts.length, 1);
});
