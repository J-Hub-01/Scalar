import { splitTrigger } from './parser.js';

export function setupSpeech({ field, button, announce, onTextChange = () => {}, onVoiceApply = () => false, autoApply = () => false, pending = () => null, pause = 1200, insertPause = 600 }) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let active = null;
  let lastValue = field.value;
  let insertion = null;
  let failed = null;
  let timer = null;
  const cancelTimer = () => { clearTimeout(timer); timer = null; };

  const join = (left, right) => `${left}${left && !/\s$/.test(left) && right ? ' ' : ''}${right}`;

  // Applies a finished phrase without stopping the microphone, so the next phrase can follow at once.
  function applyPhrase(attempt, recognition, seen) {
    if (active !== attempt || attempt.stopping || !autoApply()) return;
    const text = field.value.trim();
    if (!text) return;
    // A restarted recognizer numbers its results from zero again.
    const consumed = () => { attempt.skip = attempt.recognition === recognition ? seen : 0; };
    if (attempt.waiting && /(?:^|\s)(?:cancel|undo)[.!]?$/i.test(text)) {
      field.value = '';
      announce('Unfinished entry discarded. Nothing changed.');
    } else {
      const waiting = pending(text);
      attempt.waiting = Boolean(waiting);
      if (waiting) { announce(waiting); return; }
      failed = onVoiceApply({ live: true }) ? null : field.value;
    }
    attempt.waiting = false;
    consumed();
    attempt.before = attempt.completed = attempt.current = '';
    lastValue = field.value;
    insertion = null;
  }

  function finish(attempt, message) {
    if (active !== attempt) return;
    cancelTimer();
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
    if (attempt.stopping && (splitTrigger(field.value).apply || autoApply() && spoken && field.value !== failed)) {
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
      cancelTimer();
      const heard = Array.from(event.results).slice(attempt.skip).map(result => result[0]?.transcript || '').join(' ').trim();
      if (!heard && !attempt.current) return;
      attempt.current = heard;
      field.value = join(attempt.before, join(attempt.completed, attempt.current).trim());
      lastValue = field.value;
      onTextChange();
      if (!attempt.stopping && Array.from(event.results).at(-1)?.isFinal && splitTrigger(field.value).apply) {
        attempt.resume = true;
        stop();
      } else if (!attempt.stopping && autoApply() && Array.from(event.results).at(-1)?.isFinal) {
        const seen = event.results.length;
        timer = setTimeout(() => applyPhrase(attempt, recognition, seen), pause);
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
    attempt.skip = 0;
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
    // Text that already failed is replaced by the next phrase instead of being added to.
    const attempt = { before: field.value === failed ? '' : field.value, completed: '', current: '', stopping: false, recognition: null };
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
    cancelTimer();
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
    const triggered = splitTrigger(field.value).apply;
    if (insertion !== null && (triggered || autoApply())) {
      const dictated = field.value;
      timer = setTimeout(() => {
        if (field.value !== dictated) return;
        const waiting = !triggered && pending(dictated);
        if (waiting) { announce(waiting); return; }
        // A failed insert is selected so that dictating again replaces it.
        if (!onVoiceApply() && autoApply()) { failed = field.value; field.select?.(); }
        lastValue = field.value;
      }, triggered ? 0 : insertPause);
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
