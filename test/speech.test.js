import test from 'node:test';
import assert from 'node:assert/strict';
import { setupSpeech } from '../src/speech.js';

function setup() {
  const instances = [];
  class Recognition {
    constructor() { instances.push(this); }
    start() { this.started = true; }
    stop() { this.stopping = true; }
    abort() { this.aborted = true; }
  }
  const fieldEvents = new Map();
  const buttonEvents = new Map();
  const documentEvents = new Map();
  const field = { value: '', focus() {}, addEventListener: (name, handler) => fieldEvents.set(name, handler) };
  const label = { textContent: 'Live listen' };
  const button = { querySelector: () => label, addEventListener: (name, handler) => buttonEvents.set(name, handler) };
  globalThis.window = { SpeechRecognition: Recognition };
  globalThis.document = { addEventListener: (name, handler) => documentEvents.set(name, handler) };
  const messages = [];
  const speech = setupSpeech({ field, button, announce: message => messages.push(message) });
  return { speech, field, label, fieldEvents, buttonEvents, documentEvents, instances, messages };
}

test('Live listen continues after a pause and keeps final words delivered after Stop', async () => {
  const app = setup();
  app.buttonEvents.get('click')();
  const first = app.instances[0];
  first.onresult({ results: [[{ transcript: 'Om' }]] });
  first.onend();
  await new Promise(resolve => setTimeout(resolve, 330));
  assert.equal(app.instances.length, 2);
  assert.equal(app.speech.listening(), true);
  app.speech.stop();
  const second = app.instances[1];
  second.onresult({ results: [[{ transcript: 'fifteen' }]] });
  second.onend();
  assert.equal(app.field.value, 'Om fifteen');
  assert.equal(app.speech.listening(), false);
  assert.equal(app.label.textContent, 'Live listen');
  assert.equal(app.messages.at(-1), 'Listening stopped.');
  app.speech.undoText();
  assert.equal(app.field.value, '');
});

test('Undo text restores the latest paste or multi-character typing, not stale text', () => {
  const app = setup();
  app.field.value = 'typed';
  app.fieldEvents.get('input')({ inputType: 'insertText' });
  app.field.value = 'typed pasted';
  app.fieldEvents.get('input')({ inputType: 'insertFromPaste' });
  app.speech.undoText();
  assert.equal(app.field.value, 'typed');
  app.field.value = 'typed pasted';
  app.fieldEvents.get('input')({ inputType: 'insertFromPaste' });
  app.field.value = 'typed pasted more';
  app.fieldEvents.get('input')({ inputType: 'insertText' });
  app.speech.undoText();
  assert.equal(app.field.value, 'typed pasted');
});

test('manual input while listening stops recognition without erasing typed text', () => {
  const app = setup();
  app.buttonEvents.get('click')();
  app.field.value = 'Manually typed';
  app.fieldEvents.get('input')({ inputType: 'insertText' });
  assert.equal(app.instances[0].aborted, true);
  assert.equal(app.field.value, 'Manually typed');
  assert.equal(app.speech.listening(), false);
});

test('no-speech pauses restart listening until Stop; multi-character typing has one Undo text', async () => {
  const app = setup();
  app.buttonEvents.get('click')();
  app.instances[0].onerror({ error: 'no-speech' });
  app.instances[0].onend();
  await new Promise(resolve => setTimeout(resolve, 330));
  assert.equal(app.instances.length, 2);
  assert.equal(app.speech.listening(), true);
  app.speech.stop();
  app.instances[1].onend();
  assert.equal(app.speech.listening(), false);
  app.field.value = 'Neha';
  app.fieldEvents.get('input')({ inputType: 'insertText', data: 'Neha' });
  app.speech.undoText();
  assert.equal(app.field.value, '');
});
