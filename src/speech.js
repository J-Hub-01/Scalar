import { splitTrigger } from './parser.js';

export function setupSpeech({ field, button, announce, onTextChange = () => {}, onVoiceApply = () => false }) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let active = null;
  let lastValue = field.value;
  let insertion = null;

  const join = (left, right) => `${left}${left && !/\s$/.test(left) && right ? ' ' : ''}${right}`;

  function finish(attempt, message) {
    if (active !== attempt) return;
    const spoken = join(attempt.completed, attempt.current).trim();
    field.value = join(attempt.before, spoken);
    if (spoken) insertion = attempt.before;
    active = null;
    (button.querySelector('.button-label') || button).textContent = 'Live listen';
    lastValue = field.value;
    field.focus();
    onTextChange();
    announce(message);
    // Only a deliberate stop may apply; listening resumes after a successful hands-free entry.
    if (attempt.stopping && splitTrigger(field.value).apply) {
      insertion = null;
      const applied = onVoiceApply();
      lastValue = field.value;
      if (applied && attempt.resume) toggle(true);
    }
  }

  function startSession(attempt) {
    const recognition = new Recognition();
    attempt.recognition = recognition;
    recognition.lang = 'en-IN';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = event => {
      if (active !== attempt) return;
      attempt.current = Array.from(event.results).map(result => result[0]?.transcript || '').join(' ').trim();
      field.value = join(attempt.before, join(attempt.completed, attempt.current).trim());
      lastValue = field.value;
      onTextChange();
      if (!attempt.stopping && Array.from(event.results).at(-1)?.isFinal && splitTrigger(field.value).apply) {
        attempt.resume = true;
        stop();
      }
    };
    recognition.onerror = event => {
      if (active !== attempt || event.error === 'no-speech') return;
      finish(attempt, `Listening stopped: ${event.error || 'recognition error'}.`);
    };
    recognition.onend = () => {
      if (active !== attempt) return;
      attempt.completed = join(attempt.completed, attempt.current).trim();
      attempt.current = '';
      if (attempt.stopping) finish(attempt, 'Listening stopped.');
      else {
        try { startSession(attempt); }
        catch (error) { finish(attempt, `Listening stopped: ${error.message || 'could not restart'}.`); }
      }
    };
    recognition.start();
  }

  function stop() {
    if (!active || active.stopping) return;
    active.stopping = true;
    try { active.recognition.stop(); }
    catch { finish(active, 'Listening stopped.'); }
  }

  function toggle(resuming = false) {
    if (active) { stop(); return; }
    if (!Recognition) { announce('Live listen is unsupported in this browser.'); return; }
    const attempt = { before: field.value, completed: '', current: '', stopping: false, recognition: null };
    active = attempt;
    try {
      startSession(attempt);
      (button.querySelector('.button-label') || button).textContent = 'Stop listening';
      if (resuming !== true) announce('Listening started.');
    } catch (error) {
      finish(attempt, `Listening stopped: ${error.message || 'could not start'}.`);
    }
  }

  field.addEventListener('input', event => {
    if (active) {
      const attempt = active;
      active = null;
      try { attempt.recognition.abort(); } catch {}
      (button.querySelector('.button-label') || button).textContent = 'Live listen';
      announce('Listening stopped: other input detected.');
    }
    if (event.inputType === 'insertFromPaste' || event.inputType === 'insertReplacementText' || event.inputType === 'insertText' && (event.data?.length > 1 || field.value.length - lastValue.length > 1)) insertion = lastValue;
    else insertion = null;
    lastValue = field.value;
    onTextChange();
    // Dictation tools insert text in one step. Typing it letter by letter never applies.
    if (insertion !== null && splitTrigger(field.value).apply) {
      const dictated = field.value;
      setTimeout(() => {
        if (field.value !== dictated) return;
        onVoiceApply();
        lastValue = field.value;
      }, 0);
    }
  });
  document.addEventListener('keydown', event => {
    if (event.altKey && event.code === 'KeyM' && !event.repeat) { event.preventDefault(); toggle(); }
    if (event.key === 'Escape' && active) { event.preventDefault(); stop(); }
  });
  if (!Recognition) button.title = 'Speech recognition is unsupported.';
  button.addEventListener('click', toggle);

  return {
    listening: () => !!active,
    stop,
    syncField() { lastValue = field.value; insertion = null; },
    undoText() {
      if (insertion === null) { announce('No dictated or pasted insertion to undo.'); return; }
      field.value = insertion;
      insertion = null;
      lastValue = field.value;
      onTextChange();
      field.focus();
      announce('Undid the latest text insertion.');
    }
  };
}
