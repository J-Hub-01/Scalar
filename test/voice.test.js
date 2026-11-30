import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, execute } from '../src/engine.js';
import { exampleTable } from '../src/example.js';
import { splitTrigger } from '../src/parser.js';
import { setupSpeech } from '../src/speech.js';

const session = createSession(exampleTable());
const column = name => session.data.columns.find(item => item.name === name).id;
const marks = (result, name = 'Maths') => result.session.data.rows.map(row => row.cells[column(name)] ?? '');

test('Fill by voice works from Add rows and switches mode', () => {
  const result = execute(session, 'Fill Maths Om 15 and Neha 18.', { mode: 'rows' });
  assert.equal(result.ok, true, result.message);
  assert.deepEqual(marks(result).slice(0, 2), ['15', '18']);
  assert.equal(result.mode, 'fill');
  const select = execute(session, 'Fill Science.', { mode: 'rows' });
  assert.equal(select.columnId, column('Science'));
  assert.equal(select.session, session);
  assert.equal(execute(session, 'Add rows', { mode: 'fill' }).mode, 'rows');
});

test('dictation punctuation between names and values is accepted', () => {
  for (const text of ['Om: 15, Neha: 18', 'Om - 15; Neha - 18', 'Om = 15 and Neha = 18', '- Om 15\n- Neha 18', '1. Om 15\n2. Neha 18', 'Om fifteen, and Neha eighteen']) {
    const result = execute(session, text, { mode: 'fill', columnId: column('Maths') });
    assert.equal(result.ok, true, `${text}: ${result.message}`);
    assert.deepEqual(marks(result).slice(0, 3), ['15', '18', ''], text);
  }
});

test('partial or invalid values still change nothing', () => {
  for (const text of ['Om 15 and a half', 'Om 15 and 18 Neha', 'Om 25 and Neha 18', 'Om 15, Om 16', 'Om got 15', 'Fill Hindi Om 15']) {
    const result = execute(session, text, { mode: 'fill', columnId: column('Maths') });
    assert.equal(result.ok, false, text);
    assert.equal(result.session, session);
  }
});

test('speaking marks in Add rows explains how to fill them', () => {
  const result = execute(session, 'Om 15', { mode: 'rows' });
  assert.equal(result.ok, false);
  assert.match(result.message, /Fill Maths Om/);
});

test('apply now is recognised only at the end of real input', () => {
  assert.deepEqual(splitTrigger('Om 15, apply now.'), { text: 'Om 15', apply: true });
  assert.equal(splitTrigger('apply now').apply, false);
  assert.equal(splitTrigger('Om 15 apply').apply, false);
  assert.equal(splitTrigger('apply now Om 15').apply, false);
});

function setup() {
  const instances = [], events = {}, applied = [];
  class Recognition { constructor() { instances.push(this); } start() {} stop() {} abort() {} }
  const field = { value: '', focus() {}, addEventListener: (name, handler) => { events[name] = handler; } };
  const button = { querySelector: () => ({}), addEventListener: (name, handler) => { events[name] = handler; } };
  globalThis.window = { SpeechRecognition: Recognition };
  globalThis.document = { addEventListener() {} };
  let succeed = true;
  setupSpeech({ field, button, announce() {}, onVoiceApply: () => { applied.push(field.value); if (succeed) field.value = ''; return succeed; } });
  return { instances, events, field, applied, fail: () => { succeed = false; } };
}
const say = (recognition, transcript, isFinal) => recognition.onresult({ results: [Object.assign([{ transcript }], { isFinal })] });

test('a final spoken apply now applies once and keeps listening', async () => {
  const app = setup();
  app.events.click();
  say(app.instances[0], 'Om 15 apply now', false);
  assert.equal(app.applied.length, 0);
  say(app.instances[0], 'Om 15 apply now', true);
  app.instances[0].onend();
  await new Promise(resolve => setTimeout(resolve, 330));
  assert.deepEqual(app.applied, ['Om 15 apply now']);
  assert.equal(app.instances.length, 2);
});

test('a failed spoken apply keeps listening, and errors never apply', async () => {
  const app = setup();
  app.fail();
  app.events.click();
  say(app.instances[0], 'Om 99 apply now', true);
  assert.equal(app.instances.length, 1);
  assert.equal(app.field.value, 'Om 99 apply now');
  app.instances[0].onend();
  await new Promise(resolve => setTimeout(resolve, 330));
  assert.equal(app.instances.length, 2);
  const other = setup();
  other.events.click();
  say(other.instances[0], 'Om 15 apply now', false);
  other.instances[0].onerror({ error: 'network' });
  assert.equal(other.applied.length, 0);
});

test('dictated apply now applies, typed letters do not', async () => {
  const app = setup();
  for (const letter of 'Om 15 apply now') { app.field.value += letter; app.events.input({ inputType: 'insertText', data: letter }); }
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(app.applied.length, 0);
  app.field.value = 'Neha 18 apply now';
  app.events.input({ inputType: 'insertFromPaste' });
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(app.applied, ['Neha 18 apply now']);
});
