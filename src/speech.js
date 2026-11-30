import { splitTrigger } from './parser.js';

export const voiceResultMessage = (raw, message) => `Heard: "${raw}". ${message}`;

export function setupSpeech({ field, button, announce, onTextChange = () => {}, onVoiceApply = () => false, autoApply = () => false, pending = () => null, pause = 350, insertPause = 350 }) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let active = null;
  let lastValue = field.value;
  let insertion = null;
  let failed = null;
  let timer = null;
  const cancelTimer = () => { clearTimeout(timer); timer = null; };

  const join = (left, right) => `${left}${left && !/\s$/.test(left) && right ? ' ' : ''}${right}`;

  // Applies a finished phrase without stopping the microphone, so the next phrase can follow at once.
  function applyPhrase(attempt) {
    if (active !== attempt || attempt.stopping || !autoApply()) return;
    const text = field.value.trim();
    if (!text) return;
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
    attempt.before = attempt.completed = attempt.current = '';
    lastValue = field.value;
    insertion = null;
  }

  function finish(attempt, message) {
    if (active !== attempt) return;
    cancelTimer();
    clearTimeout(attempt.restartTimer);
    const finalText = join(attempt.before, attempt.completed).trim();
    const shown = join(finalText, attempt.current).trim();
    field.value = shown;
    if (shown) insertion = attempt.before;
    active = null;
    (button.querySelector('.button-label') || button).textContent = 'Live listen';
    lastValue = field.value;
    field.focus();
    onTextChange();
    announce(message);
    // Only a deliberate stop may apply; listening resumes after a successful hands-free entry.
    if (attempt.stopping && (splitTrigger(finalText).apply || autoApply() && attempt.completed && finalText !== failed)) {
      insertion = null;
      field.value = finalText;
      const applied = onVoiceApply({ live: true });
      lastValue = field.value;
      if (applied && attempt.resume) toggle(true);
    }
  }

  function restart(attempt) {
    if (attempt.stopping || attempt.restartTimer) return;
    attempt.current = '';
    attempt.restartTimer = setTimeout(() => {
      attempt.restartTimer = null;
      if (active !== attempt || attempt.stopping) return;
      const now = Date.now();
      attempt.restarts = attempt.restarts.filter(time => now - time < 10000);
      if (attempt.restarts.length >= 5) { finish(attempt, 'Mic stopped, press Live listen'); return; }
      attempt.restarts.push(now);
      try { startSession(attempt); }
      catch (error) { finish(attempt, `Listening stopped: ${error.message || 'could not restart'}.`); }
    }, 300);
  }

  function startSession(attempt) {
    const recognition = new Recognition();
    attempt.recognition = recognition;
    recognition.lang = 'en-IN';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = event => {
      if (active !== attempt || attempt.recognition !== recognition) return;
      cancelTimer();
      const results = Array.from(event.results);
      let newFinal = '';
      const start = Math.max(event.resultIndex ?? 0, attempt.processed);
      for (let index = start; index < results.length; index++) {
        if (results[index].isFinal === false) continue;
        newFinal = join(newFinal, results[index][0]?.transcript?.trim() || '');
        attempt.processed = index + 1;
      }
      const interim = results.slice(attempt.processed).filter(result => result.isFinal === false)
        .map(result => result[0]?.transcript || '').join(' ').trim();
      if (!newFinal && !interim && !attempt.current) return;
      attempt.completed = join(attempt.completed, newFinal).trim();
      attempt.current = interim;
      field.value = join(attempt.before, join(attempt.completed, attempt.current).trim());
      lastValue = field.value;
      onTextChange();
      if (!attempt.stopping && newFinal && !interim && splitTrigger(field.value).apply) {
        failed = onVoiceApply({ live: true }) ? null : field.value;
        attempt.before = attempt.completed = attempt.current = '';
        lastValue = field.value;
        insertion = null;
      } else if (!attempt.stopping && autoApply() && newFinal && !interim) {
        timer = setTimeout(() => applyPhrase(attempt), pause);
      }
    };
    recognition.onerror = event => {
      if (active !== attempt || attempt.recognition !== recognition || attempt.stopping) return;
      if (['no-speech', 'aborted', 'network'].includes(event.error)) restart(attempt);
      else finish(attempt, `Listening stopped: ${event.error || 'recognition error'}.`);
    };
    recognition.onend = () => {
      if (active !== attempt || attempt.recognition !== recognition) return;
      if (attempt.stopping) finish(attempt, 'Listening stopped.');
      else restart(attempt);
    };
    attempt.processed = 0;
    recognition.start();
  }

  function stop() {
    if (!active || active.stopping) return;
    active.stopping = true;
    const waitingForRestart = Boolean(active.restartTimer);
    clearTimeout(active.restartTimer);
    active.restartTimer = null;
    if (waitingForRestart) { finish(active, 'Listening stopped.'); return; }
    try { active.recognition.stop(); }
    catch { finish(active, 'Listening stopped.'); }
  }

  function toggle(resuming = false) {
    if (active) { stop(); return; }
    if (!Recognition) { announce('Live listen is unsupported in this browser.'); return; }
    // Text that already failed is replaced by the next phrase instead of being added to.
    const attempt = { before: field.value === failed ? '' : field.value, completed: '', current: '', stopping: false, recognition: null, restartTimer: null, restarts: [] };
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
