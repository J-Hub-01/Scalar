import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, execute } from '../src/engine.js';
import { exampleTable } from '../src/example.js';
import { setupSpeech } from '../src/speech.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const science = data => data.columns.find(column => column.name === 'Science').id;
const rowValue = (data, name) => data.rows.find(row => row.cells.name.startsWith(name)).cells[science(data)];

function harness(phrases, automatic = true) {
  let session = createSession(exampleTable());
  const instances = [], messages = [], events = {};
  class Recognition { start() { instances.push(this); } stop() { this.onend(); } abort() {} }
  globalThis.window = { SpeechRecognition: Recognition };
  globalThis.document = { addEventListener() {} };
  const field = { value: '', focus() {}, addEventListener() {} };
  const button = { querySelector: () => null, addEventListener: (name, handler) => { events[name] = handler; } };
  const options = { mode: 'fill', columnId: science(session.data) };
  const speech = setupSpeech({ field, button, pause: 5, autoApply: () => automatic, pending: () => null,
    announce: message => messages.push(message),
    validateTranscript: text => {
      const result = execute(session, text, options);
      return result.ok ? result.changed.map(change => ({ ...change, value: result.session.data.rows.find(row => row.id === change.rowId)?.cells[change.columnId] })) : null;
    },
    onVoiceApply: details => {
      const result = execute(session, field.value, options);
      messages.push(`Heard: "${details.heard ?? field.value}". ${details.used ? `Used: "${details.used}". ` : ''}${result.message}`);
      if (result.ok) { session = result.session; field.value = ''; }
      return result.ok;
    } });
  events.click();
  const choices = Object.assign(phrases.map(transcript => ({ transcript })), { isFinal: true });
  instances[0].onresult({ resultIndex: 0, results: Object.assign([choices], { item: index => [choices][index] }) });
  return { field, instances, messages, speech, get session() { return session; } };
}

test('valid top alternative is unchanged and maxAlternatives is five', async () => {
  const app = harness(['Aman 16', 'Tara 19']);
  assert.equal(app.instances[0].maxAlternatives, 5);
  await wait(25);
  assert.equal(rowValue(app.session.data, 'Aman'), '16');
  assert.equal(rowValue(app.session.data, 'Tara'), undefined);
  assert.doesNotMatch(app.messages.at(-1), /Used:/);
});

test('one valid alternative with the same numbers applies and reports both transcripts', async () => {
  const app = harness(['A month 16th Ria 13', 'Aman 16 Ria 13']);
  await wait(25);
  assert.equal(rowValue(app.session.data, 'Aman'), '16');
  assert.equal(rowValue(app.session.data, 'Riya'), '13');
  assert.match(app.messages.at(-1), /Heard: "A month 16th Ria 13".*Used: "Aman 16 Ria 13"/);
  assert.equal(rowValue(execute(app.session, 'Undo').session.data, 'Aman'), undefined);
});

test('disagreeing valid alternatives reject the invalid top without changing the table', async () => {
  const app = harness(['A month 16', 'Aman 16', 'Tara 16']);
  await wait(25);
  assert.equal(rowValue(app.session.data, 'Aman'), undefined);
  assert.equal(rowValue(app.session.data, 'Tara'), undefined);
  assert.equal(app.field.value, 'A month 16');
});

test('alternative with different numbers does not replace the top', async () => {
  const app = harness(['A month 16', 'Aman 15']);
  await wait(25);
  assert.equal(rowValue(app.session.data, 'Aman'), undefined);
  assert.equal(app.field.value, 'A month 16');
});

test('a valid alternative with different numbers vetoes an otherwise usable alternative', async () => {
  const app = harness(['A month 16', 'Aman 16', 'Aman 15']);
  await wait(25);
  assert.equal(rowValue(app.session.data, 'Aman'), undefined);
  assert.equal(app.field.value, 'A month 16');
});

test('a single invalid alternative behaves as before', async () => {
  const app = harness(['A month 16']);
  await wait(25);
  assert.equal(rowValue(app.session.data, 'Aman'), undefined);
  assert.equal(app.field.value, 'A month 16');
});

test('manual Run after dictation can report the top and chosen transcript', () => {
  const app = harness(['A month 16th Ria 13', 'Aman 16 Ria 13'], false);
  assert.equal(app.field.value, 'Aman 16 Ria 13');
  assert.deepEqual(app.speech.transcriptInfo(), { heard: 'A month 16th Ria 13', used: 'Aman 16 Ria 13' });
});

test('ordinal marks work only in Fill Number columns, never as names or IDs', () => {
  const start = createSession(exampleTable());
  for (const [spoken, number] of [['16th', '16'], ['1st', '1'], ['2nd', '2'], ['3rd', '3']]) {
    const result = execute(start, `Aman ${spoken}`, { mode: 'fill', columnId: science(start.data) });
    assert.equal(result.ok, true, result.message);
    assert.equal(rowValue(result.session.data, 'Aman'), number);
  }
  const name = execute(start, 'Fill Name 16th');
  assert.equal(name.ok, false);
  const roll = start.data.columns.find(column => column.kind === 'id').id;
  assert.equal(execute(start, 'Aman 16th', { mode: 'fill', columnId: roll }).ok, false);
  assert.equal(execute(start, 'E25599 Jay 16th 12', { mode: 'rows' }).ok, false);
});
