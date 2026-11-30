import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, execute, pendingEntry } from '../src/engine.js';
import { exampleTable } from '../src/example.js';
import { setupSpeech } from '../src/speech.js';

const session = createSession(exampleTable());
const id = name => session.data.columns.find(item => item.name === name).id;
const last = result => ['Roll No', 'Name', 'Maths', 'Science'].map(name => result.session.data.rows.at(-1).cells[id(name)] ?? '');
const add = text => execute(session, text, { mode: 'rows' });

test('numbers glued by speech recognition are split only when one reading fits', () => {
  for (const text of ['E25555 Jay1816', 'E25555 Jay 1816', 'E25 555 Jay 18 16', 'E25,555 Jay 18 and 16', 'E 25555 Jay 18 comma 16']) {
    const result = add(text);
    assert.equal(result.ok, true, `${text}: ${result.message}`);
    assert.deepEqual(last(result), ['E25555', 'Jay', '18', '16'], text);
  }
  assert.match(add('E25555 Jay 1312').message, /Heard 1312, read as 13 and 12/);
  for (const text of ['E25555 Jay 115', 'E25555 Jay 120', 'E25555 Jay 9999', 'E25555 Jay 18 1612']) {
    const result = add(text);
    assert.equal(result.ok, false, text);
    assert.equal(result.session, session);
  }
});

test('Fill accepts a name glued to its mark', () => {
  const result = execute(session, 'Om15 Neha18', { mode: 'fill', columnId: id('Maths') });
  assert.equal(result.ok, true, result.message);
  assert.deepEqual(result.session.data.rows.slice(0, 2).map(row => row.cells[id('Maths')]), ['15', '18']);
});

test('unfinished entries wait and finished ones are ready', () => {
  const rows = { mode: 'rows' };
  const fill = { mode: 'fill', columnId: id('Maths') };
  assert.match(pendingEntry(session, 'E25555', rows), /Name, Maths, Science/);
  assert.match(pendingEntry(session, 'E25555 Jay 18', rows), /Science/);
  assert.equal(pendingEntry(session, 'E25555 Jay 18 16.', rows), null);
  assert.match(pendingEntry(session, 'Om', fill), /Om/);
  assert.match(pendingEntry(session, 'Fill Science Om', rows), /Science/);
  for (const text of ['Om 15', 'Om 15, Neha 18', 'Undo', 'Fill Science', 'nonsense']) assert.equal(pendingEntry(session, text, fill), null, text);
});

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function harness({ pending = () => null, succeed = () => true } = {}) {
  const listeners = {};
  const field = { value: '', focus() {}, select() {}, addEventListener: (type, run) => { listeners[type] = run; } };
  const button = { addEventListener: (type, run) => { listeners.click = run; }, querySelector: () => null };
  const applied = [];
  const instances = [];
  globalThis.window = { SpeechRecognition: class { start() { instances.push(this); } stop() { this.onend(); } abort() {} } };
  globalThis.document = { addEventListener() {} };
  setupSpeech({ field, button, announce() {}, autoApply: () => true, pending, pause: 10, insertPause: 10,
    onVoiceApply: () => { const ok = succeed(field.value); applied.push(field.value); if (ok) field.value = ''; return ok; } });
  const results = [];
  const hear = (text, isFinal = true) => { results.push(Object.assign([{ transcript: text }], { isFinal })); instances.at(-1).onresult({ results }); };
  return { field, listeners, applied, instances, hear };
}

test('each phrase applies after a pause while the microphone stays on', async () => {
  const mic = harness();
  mic.listeners.click();
  mic.hear('Om 15');
  await wait(30);
  mic.hear('Neha 18');
  await wait(30);
  assert.deepEqual(mic.applied, ['Om 15', 'Neha 18']);
  assert.equal(mic.instances.length, 1);
});

test('an unfinished phrase is held and joined with the next one', async () => {
  const mic = harness({ pending: text => text.split(' ').length < 4 ? 'Waiting' : null });
  mic.listeners.click();
  mic.hear('E1 Jay');
  await wait(30);
  assert.deepEqual(mic.applied, []);
  mic.hear('18 16');
  await wait(30);
  assert.deepEqual(mic.applied, ['E1 Jay 18 16']);
});

test('a failed phrase is replaced by the next one, and speech still in progress is not applied', async () => {
  const mic = harness({ succeed: text => text !== 'bad' });
  mic.listeners.click();
  mic.hear('bad');
  await wait(30);
  mic.hear('Om', false);
  await wait(30);
  assert.deepEqual(mic.applied, ['bad']);
  assert.equal(mic.field.value, 'Om');
});

test('inserted dictation applies by itself but typed letters do not', async () => {
  const mic = harness();
  mic.field.value = 'O';
  mic.listeners.input({ inputType: 'insertText', data: 'O' });
  await wait(30);
  assert.deepEqual(mic.applied, []);
  mic.field.value = 'Om 15';
  mic.listeners.input({ inputType: 'insertFromPaste' });
  await wait(30);
  assert.deepEqual(mic.applied, ['Om 15']);
});

test('cancel drops an unfinished phrase', async () => {
  const mic = harness({ pending: text => text.startsWith('E1') ? 'Waiting' : null });
  mic.listeners.click();
  mic.hear('E1 Jay');
  await wait(30);
  mic.hear('cancel');
  await wait(30);
  assert.deepEqual(mic.applied, []);
  assert.equal(mic.field.value, '');
  mic.hear('Om 15');
  await wait(30);
  assert.deepEqual(mic.applied, ['Om 15']);
});

test('a recognizer restart during the pause does not drop the next phrase', async () => {
  const mic = harness();
  mic.listeners.click();
  mic.hear('Om 15');
  mic.instances.at(-1).onend();
  await wait(330);
  const results = [Object.assign([{ transcript: 'Neha 18' }], { isFinal: true })];
  mic.instances.at(-1).onresult({ results });
  await wait(30);
  assert.deepEqual(mic.applied, ['Om 15', 'Neha 18']);
});
