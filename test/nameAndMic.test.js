import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, execute } from '../src/engine.js';
import { exampleTable } from '../src/example.js';
import { addRow } from '../src/model.js';
import { setupSpeech } from '../src/speech.js';

const science = data => data.columns.find(column => column.name === 'Science').id;
const value = (data, name) => data.rows.find(row => row.cells.name?.startsWith(name))?.cells[science(data)];
const fill = (session, text) => execute(session, text, { mode: 'fill', columnId: science(session.data) });

test('one close spoken name fills its row, reports correction, and Undo restores it', () => {
  const start = createSession(exampleTable());
  const applied = fill(start, 'Ria 12');
  assert.equal(applied.ok, true, applied.message);
  assert.equal(value(applied.session.data, 'Riya'), '12');
  assert.match(applied.message, /Heard.*Ria.*Riya Sen/i);
  assert.equal(value(execute(applied.session, 'Undo').session.data, 'Riya'), undefined);
  const exact = fill(start, 'Aman 16, Tara 19');
  assert.equal(exact.ok, true, exact.message);
  assert.equal(value(exact.session.data, 'Tara'), '19');
});

test('ambiguous and unrelated spoken names reject the entire Fill batch with suggestions', () => {
  const data = exampleTable();
  addRow(data, { name: 'Amar Singh' });
  const start = createSession(data);
  const ambiguous = fill(start, 'Amen 15, Tara 19');
  assert.equal(ambiguous.ok, false);
  assert.equal(ambiguous.session, start);
  assert.match(ambiguous.message, /Aman.*Amar|Amar.*Aman/i);
  const unrelated = fill(start, 'Zebulon 12');
  assert.equal(unrelated.ok, false);
  assert.equal(unrelated.session, start);
});

test('spoken correction applies to Change and Fill by name, but Add rows keeps new names', () => {
  const start = createSession(exampleTable());
  const changed = execute(start, 'Change Ria Science to 12');
  assert.equal(changed.ok, true, changed.message);
  assert.equal(value(changed.session.data, 'Riya'), '12');
  assert.match(changed.message, /Ria.*Riya Sen/i);
  const named = execute(start, 'Fill Science Ria 12');
  assert.equal(named.ok, true, named.message);
  assert.equal(value(named.session.data, 'Riya'), '12');
  const added = execute(start, 'E25599 Ria 12 13', { mode: 'rows' });
  assert.equal(added.ok, true, added.message);
  assert.equal(added.session.data.rows.at(-1).cells.name, 'Ria');
});

function mic() {
  const instances = [], events = {}, messages = [];
  class Recognition {
    start() { instances.push(this); }
    stop() { this.onend(); }
    abort() {}
  }
  globalThis.window = { SpeechRecognition: Recognition };
  globalThis.document = { addEventListener() {} };
  const field = { value: '', focus() {}, addEventListener() {} };
  const button = { querySelector: () => null, addEventListener: (name, handler) => { events[name] = handler; } };
  const speech = setupSpeech({ field, button, announce: message => messages.push(message), autoApply: () => true,
    onVoiceApply: () => false, pause: 5 });
  return { instances, events, messages, field, speech };
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('onend and nonfatal errors restart after 300 ms without losing the final phrase', async () => {
  const app = mic();
  app.events.click();
  app.instances[0].onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'Ria 12' }], { isFinal: true })] });
  app.instances[0].onerror({ error: 'network' });
  app.instances[0].onend();
  assert.equal(app.instances.length, 1);
  await wait(330);
  assert.equal(app.instances.length, 2);
  assert.equal(app.speech.listening(), true);
  assert.equal(app.field.value, 'Ria 12');
  app.instances[1].onerror({ error: 'no-speech' });
  app.instances[1].onend();
  await wait(330);
  assert.equal(app.instances.length, 3);
  app.speech.stop();
});

test('rapid restart cap and failed apply keep the mic state honest', async () => {
  const app = mic();
  app.events.click();
  app.instances[0].onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'Ria 99 apply now' }], { isFinal: true })] });
  assert.equal(app.speech.listening(), true);
  for (let index = 0; index < 6; index++) {
    app.instances.at(-1).onend();
    await wait(320);
  }
  assert.equal(app.speech.listening(), false);
  assert.equal(app.messages.at(-1), 'Mic stopped, press Live listen');
});

test('Stop during the 300 ms restart wait cancels the restart', async () => {
  const app = mic();
  app.events.click();
  app.instances[0].onend();
  app.instances[0].stop = () => {};
  app.speech.stop();
  await wait(330);
  assert.equal(app.speech.listening(), false);
  assert.equal(app.instances.length, 1);
  assert.equal(app.messages.at(-1), 'Listening stopped.');
});
