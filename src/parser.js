import { editableColumns, norm } from './model.js';

const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

export function parseNumber(raw, max) {
  const text = norm(raw);
  let value;
  if (/^\d+(?:\.\d+)?$/.test(text)) value = text;
  else {
    const parts = text.replaceAll('-', ' ').split(/\s+/);
    const point = parts.indexOf('point');
    const whole = point < 0 ? parts : parts.slice(0, point);
    const digits = point < 0 ? [] : parts.slice(point + 1);
    if (!whole.length || (point >= 0 && (!digits.length || digits.some(word => ONES[word] === undefined || ONES[word] > 9)))) return null;
    let number = 0;
    let group = 0;
    let previousTens = false;
    for (const word of whole) {
      if (word === 'and' && group > 0) continue;
      if (word === 'hundred' && group > 0) { group *= 100; previousTens = false; continue; }
      if (word === 'thousand' && group > 0) { number += group * 1000; group = 0; previousTens = false; continue; }
      if (TENS[word] !== undefined) { if (previousTens) return null; group += TENS[word]; previousTens = true; continue; }
      if (ONES[word] !== undefined) {
        if (previousTens && ONES[word] >= 10) return null;
        if (!previousTens && group > 0 && !whole.includes('hundred') && !whole.includes('thousand')) return null;
        group += ONES[word]; previousTens = false; continue;
      }
      return null;
    }
    number += group;
    value = point < 0 ? String(number) : `${number}.${digits.map(word => ONES[word]).join('')}`;
  }
  if (max !== undefined && Number(value) > Number(max)) return null;
  return value;
}

export const isBlankWord = word => /^(?:empty|skip)$/i.test(word);
const ordinal = word => /^(\d+)(?:st|nd|rd|th)$/i.exec(word)?.[1] ?? null;
const isId = word => /^(?=.*\d)[\p{L}\p{N}\/-]+$/u.test(word);
const isLetter = word => /^\p{L}$/u.test(word);

function splitParts(raw) {
  return String(raw).replace(/\r\n?/g, '\n').replace(/\bcomma\b/gi, ',').split(/(,|\n|\.(?=\s|$)|\bnext\b)/g).map(value => value.trim()).filter(Boolean);
}

function takeId(words, nextColumn) {
  if (isBlankWord(words[0])) return { value: '', count: 1 };
  if (nextColumn?.kind === 'text' && words.length === 1 && /\d\p{L}/u.test(words[0])) {
    return { error: `Glued ID, name and marks in “${words[0]}” are unclear. Say the values separately.` };
  }
  if (isLetter(words[0]) && /^\d+$/.test(words[1] ?? '')) {
    if (nextColumn?.kind !== 'text') return { error: 'A split ID needs a following Text column to mark its end.' };
    let count = 2;
    while (/^\d+$/.test(words[count] ?? '')) count++;
    return { value: words.slice(0, count).join(''), count };
  }
  // Recognizers often break one ID into pieces ("E25 550"). A following Text column marks its end.
  if (/^\p{L}*\d+$/u.test(words[0]) && nextColumn?.kind === 'text') {
    let count = 1;
    while (/^\d+$/.test(words[count] ?? '')) count++;
    return { value: words.slice(0, count).join(''), count };
  }
  if (isId(words[0])) return { value: words[0], count: 1 };
  return null;
}

const GLUED = /^(\p{L}{2,})(\d+(?:\.\d+)?)$/u;

// Finds up to two ways to cut a digit string into one value per column, each within its maximum.
function digitSplits(digits, columns, found = [], parts = []) {
  if (found.length > 1) return found;
  if (parts.length === columns.length) { if (!digits) found.push(parts); return found; }
  for (let length = 1; length <= digits.length; length++) {
    const part = digits.slice(0, length);
    if ((length > 1 && part[0] === '0') || Number(part) > Number(columns[parts.length].max)) continue;
    digitSplits(digits.slice(length), columns, found, [...parts, part]);
  }
  return found;
}

// Speech recognition can write "thirteen twelve" as 1312. Split it only when exactly one reading fits.
function splitGlued(words, pos, columns, index) {
  const word = words[pos];
  const column = columns[index];
  if (!/^\d{2,12}$/.test(word) || column.max === undefined || Number(word) <= Number(column.max)) return null;
  let end = index;
  while (columns[end]?.kind === 'number' && columns[end].max !== undefined) end++;
  let after = 0;
  while (words[pos + after + 1] !== undefined && parseNumber(words[pos + after + 1]) !== null) after++;
  const targets = columns.slice(index, end - after);
  if (targets.length < 2) return null;
  const splits = digitSplits(word, targets);
  if (splits.length > 1) return { error: `Heard “${word}” as one number, and it can be split in more than one way. Say “comma” between numbers.` };
  return splits.length ? { parts: splits[0] } : null;
}

function takeNumber(words, max, allowOrdinal = false) {
  if (isBlankWord(words[0])) return { value: '', count: 1 };
  if (/^absent$/i.test(words[0])) return { value: 'Absent', count: 1 };
  if (allowOrdinal && ordinal(words[0]) !== null) {
    const value = ordinal(words[0]);
    return max !== undefined && Number(value) > max
      ? { error: `“${words[0]}” exceeds maximum ${max}.` } : { value, count: 1 };
  }
  for (let count = Math.min(words.length, 8); count >= 1; count--) {
    const phrase = words.slice(0, count).join(' ');
    const value = parseNumber(phrase);
    if (value === null) continue;
    if (max !== undefined && Number(value) > max) {
      return { error: `“${phrase}” exceeds maximum ${max}.` };
    }
    return { value, count };
  }
  return null;
}

function isValueToken(word) {
  return isBlankWord(word) || parseNumber(word) !== null || ordinal(word) !== null || /^absent$/i.test(word) || isId(word);
}

function takeText(words, nextColumn, firstColumn, separated, preceded) {
  if (isBlankWord(words[0])) return { value: '', count: 1 };
  const boundary = nextColumn ?? (firstColumn?.kind === 'id' ? firstColumn : null);
  const specialAt = words.findIndex(isValueToken);
  if (specialAt === 0) {
    if (preceded && words.length === 1) return { value: words[0], count: 1 };
    return { error: `“${words[0]}” needs a separator before a Text value.` };
  }
  if (specialAt > 0) {
    if (boundary && isBlankWord(words[specialAt])) {
      return { value: words.slice(0, specialAt).join(' '), count: specialAt };
    }
    if (boundary?.kind === 'number' && (parseNumber(words[specialAt]) !== null || ordinal(words[specialAt]) !== null)) {
      return { value: words.slice(0, specialAt).join(' '), count: specialAt };
    }
    if (boundary?.kind === 'id' && isId(words[specialAt])) {
      return { value: words.slice(0, specialAt).join(' '), count: specialAt };
    }
    if (boundary?.kind === 'number' && /^absent$/i.test(words[specialAt])) {
      return { value: words.slice(0, specialAt).join(' '), count: specialAt };
    }
    return { error: `“${words[specialAt]}” cannot be part of ${nextColumn ? `a value for ${nextColumn.name}` : 'Text'} without a separator.` };
  }
  if (boundary?.kind === 'text') return separated ? { value: words.join(' '), count: words.length } : null;
  return { value: words.join(' '), count: words.length };
}

export function parseRows(data, raw) {
  const columns = editableColumns(data);
  if (!columns.length) throw new Error('Add an editable column first.');
  if (columns[0].kind === 'text' && /\bnext\b/.test(raw)) {
    throw new Error('“next” could be part of a Text name. Use a comma or new line to separate rows.');
  }
  const idThenText = columns.some((column, at) => column.kind === 'id' && columns[at + 1]?.kind === 'text');
  // "E25,550" is an ID that was formatted like a large number.
  const source = idThenText ? String(raw).replace(/(?<![\p{L}\p{N}])(\p{L}+\d+),(?=\d{3}(?!\d))/gu, '$1') : raw;
  const pieces = splitParts(source);
  if (!pieces.length) throw new Error('Enter row values.');
  const notes = [];
  const rows = [];
  let current = {};
  let index = 0;
  let touched = false;
  const finish = () => {
    if (touched) rows.push(current);
    current = {};
    index = 0;
    touched = false;
  };
  for (let pieceIndex = 0; pieceIndex < pieces.length; pieceIndex++) {
    const piece = pieces[pieceIndex];
    const separated = pieceIndex + 1 < pieces.length && [',', '.', '\n'].includes(pieces[pieceIndex + 1]);
    const preceded = pieceIndex > 0 && [',', '.', '\n'].includes(pieces[pieceIndex - 1]);
    if (piece === ', ' || piece === ',' || piece === '.' || piece === '\n') continue;
    if (piece === 'next') { if (!touched && !rows.length) throw new Error('“next” needs a row before it.'); if (touched) finish(); continue; }
    const words = piece.split(/\s+/).filter(Boolean);
    let pos = 0;
    while (pos < words.length) {
      if (index >= columns.length) finish();
      const column = columns[index];
      const nextColumn = columns[index + 1];
      if (column.kind === 'text' && nextColumn?.kind === 'number') {
        const at = words.findIndex((word, i) => i >= pos && GLUED.test(word));
        if (at >= 0) { const [, name, digits] = GLUED.exec(words[at]); words.splice(at, 1, name, digits); }
      }
      if (column.kind === 'number') {
        if (/^and$/i.test(words[pos]) && columns[index - 1]?.kind === 'number' && words[pos + 1] !== undefined) { pos++; continue; }
        const split = splitGlued(words, pos, columns, index);
        if (split?.error) throw new Error(`Row ${rows.length + 1}, ${column.name}: ${split.error}`);
        if (split) { notes.push(`Heard ${words[pos]}, read as ${split.parts.join(' and ')}`); words.splice(pos, 1, ...split.parts); }
      }
      const rest = words.slice(pos);
      const taken = column.kind === 'id' ? takeId(rest, nextColumn) : column.kind === 'number' ? takeNumber(rest, column.max) : takeText(rest, nextColumn, columns[0], separated, preceded);
      if (taken?.error) throw new Error(`Row ${rows.length + 1}, ${column.name}: ${taken.error}`);
      if (!taken || !taken.count) throw new Error(`Row ${rows.length + 1}, ${column.name}, “${rest.join(' ')}”: cannot read this value; use separators if values are adjacent text.`);
      current[column.id] = taken.value;
      touched = true;
      pos += taken.count;
      index++;
    }
    if (index >= columns.length) finish();
  }
  finish();
  if (!rows.length) throw new Error('No rows to add.');
  Object.defineProperty(rows, 'notes', { value: notes });
  return rows;
}

function distance(a, b) {
  const x = norm(a), y = norm(b);
  const matrix = Array.from({ length: x.length + 1 }, (_, i) => Array.from({ length: y.length + 1 }, (_, j) => i || j));
  for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) {
    matrix[i][j] = Math.min(matrix[i - 1][j] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
  }
  return matrix[x.length][y.length];
}

function spokenKey(value) {
  return norm(value).replace(/sh/g, 's').replace(/th/g, 't').replace(/ee/g, 'i')
    .replace(/y/g, 'i').replace(/v/g, 'w').replace(/(.)\1+/g, '$1');
}

function rowNames(data, row) {
  return data.columns.filter(column => ['id', 'text'].includes(column.kind) && row.cells[column.id])
    .flatMap(column => {
      const name = row.cells[column.id];
      return [name, name.split(' ')[0]];
    });
}

function displayName(data, row) {
  const column = data.columns.find(item => item.kind === 'text' && row.cells[item.id]);
  return column ? row.cells[column.id] : rowNames(data, row)[0];
}

export function resolveRow(data, input) {
  const wanted = norm(input);
  const candidates = data.rows.filter(row => rowNames(data, row).some(name => norm(name) === wanted));
  if (candidates.length === 1) return { row: candidates[0] };
  if (candidates.length > 1) return { error: `“${input}” matches more than one row.` };
  if (/\s.*\d/.test(input)) return { error: `Row “${input}” was not found. Nothing changed.` };
  const key = spokenKey(input);
  const kinds = /\d/.test(input) ? ['id'] : ['text'];
  const ranked = data.rows.map(row => {
    const names = data.columns.filter(column => kinds.includes(column.kind) && row.cells[column.id])
      .flatMap(column => [row.cells[column.id], row.cells[column.id].split(' ')[0]]);
    const score = Math.min(...names.map(name => {
      const other = spokenKey(name);
      return distance(key, other) / Math.max(key.length, other.length, 1);
    }));
    return { row, score };
  }).filter(item => item.score <= 0.5).sort((a, b) => a.score - b.score);
  const near = ranked.filter(item => item.score <= (ranked[0]?.score ?? 0) + 0.25);
  if (ranked[0]?.score <= 0.35 && near.length === 1) {
    return { row: ranked[0].row, correction: `Heard “${input}” → ${displayName(data, ranked[0].row)}` };
  }
  const suggestions = (near.length ? near : ranked).slice(0, 3).map(item => displayName(data, item.row));
  return { error: suggestions.length
    ? `Row “${input}” is unclear. Did you mean ${suggestions.map(name => `“${name}”`).join(' or ')}? Nothing changed.`
    : `Row “${input}” was not found. Nothing changed.` };
}

export function parseFill(data, column, raw, startRow = 0) {
  if (!['id', 'text', 'number'].includes(column.kind)) throw new Error(`${column.name} is read-only.`);
  const pieces = splitParts(raw).filter(piece => ![',', '.', '\n', 'next'].includes(piece));
  if (!pieces.length) throw new Error('Enter values to fill.');
  if (pieces.length > 1 && pieces.some(piece => /^\d+\s+\d+$/.test(piece))) {
    throw new Error('A group of two numbers is ambiguous. Separate row names and values clearly.');
  }
  const groups = [];
  for (let index = 0; index < pieces.length; index++) {
    if (resolveRow(data, pieces[index]).row && index + 1 < pieces.length) {
      groups.push(`${pieces[index]} ${pieces[++index]}`);
    } else groups.push(pieces[index]);
  }
  const changes = [];
  const skipped = [];
  const corrections = [];
  const namedRows = new Set();
  let cursor = startRow;
  for (const piece of groups) {
    const words = piece.split(/\s+/).filter(Boolean).flatMap(word => {
      const glued = column.kind === 'number' && GLUED.exec(word);
      return glued && !resolveRow(data, word).row && resolveRow(data, glued[1]).row ? [glued[1], glued[2]] : [word];
    });
    let pos = 0;
    while (pos < words.length) {
      let found = null;
      let correction = null;
      let nameCount = 0;
      for (let count = words.length - pos - 1; count >= 1; count--) {
        const nameWords = words.slice(pos, pos + count);
        let result = resolveRow(data, nameWords.join(' '));
        if (!result.row && nameWords.length === 2 && isLetter(nameWords[0]) && /^\d+$/.test(nameWords[1])) {
          result = resolveRow(data, nameWords.join(''));
        }
        if (result.row) { found = result.row; correction = result.correction; nameCount = count; break; }
      }
      if (found) {
        if (correction) corrections.push(correction);
        if (namedRows.has(found.id)) throw new Error(`Row ${data.rows.findIndex(row => row.id === found.id) + 1}, ${column.name}: named twice in one batch.`);
        namedRows.add(found.id);
        cursor = data.rows.findIndex(row => row.id === found.id);
        pos += nameCount;
      }
      const rest = words.slice(pos);
      const taken = column.kind === 'number' ? takeNumber(rest, column.max, true) : column.kind === 'id' ? takeId(rest, null) : { value: rest.join(' '), count: rest.length };
      if (taken?.error) throw new Error(`Row ${cursor + 1}, ${column.name}: ${taken.error}`);
      if (!taken || !taken.count) {
        const name = words.slice(pos, -1).join(' ');
        const result = name ? resolveRow(data, name) : null;
        throw new Error(result?.error ?? `Row ${cursor + 1}, ${column.name}: invalid value “${rest.join(' ')}”.`);
      }
      if (cursor >= data.rows.length) throw new Error(`Row ${cursor + 1}, ${column.name}: no row exists.`);
      const row = data.rows[cursor];
      const existing = row.cells[column.id];
      if (existing && existing !== taken.value) throw new Error(`Row ${cursor + 1}, ${column.name}: already filled.${correction ? ` Did you mean “${displayName(data, row)}”?` : ''} Nothing changed.`);
      if (changes.some(change => change.rowId === row.id)) throw new Error(`Row ${cursor + 1}, ${column.name}: named twice in one batch.`);
      if (existing) {
        const nameColumn = data.columns.find(item => item.kind === 'text' && row.cells[item.id]);
        const name = nameColumn && row.cells[nameColumn.id];
        const first = name?.split(' ')[0];
        const unique = first && data.rows.filter(item => norm(item.cells[nameColumn.id]).split(' ')[0] === norm(first)).length === 1;
        skipped.push(`${name ? unique ? first : name : `row ${cursor + 1}`} already ${existing}`);
      } else changes.push({ rowId: row.id, columnId: column.id, value: taken.value });
      pos += taken.count;
      cursor++;
    }
  }
  Object.defineProperty(changes, 'skipped', { value: skipped });
  Object.defineProperty(changes, 'corrections', { value: [...new Set(corrections)] });
  return changes;
}

const TRIGGER = /(?:^|[\s,.;:]+)apply\s+now[\s.!?]*$/i;

export function splitTrigger(raw) {
  const text = String(raw ?? '');
  const body = text.replace(TRIGGER, '').trim();
  return TRIGGER.test(text) && body ? { text: body, apply: true } : { text, apply: false };
}

const isSpokenValue = word => /^(?:absent|empty|skip)$/i.test(word) || parseNumber(word) !== null || ordinal(word) !== null;

// Removes punctuation and joining words that dictation tools commonly add between name and mark.
export function tidyFill(data, raw) {
  let text = String(raw).replace(/\r\n?/g, '\n');
  const lines = text.split('\n').filter(line => line.trim());
  const marker = /^\s*(?:[-•*]|\d+[.)])\s+(?=\p{L})/u;
  if (lines.length > 1 && lines.every(line => marker.test(line))) text = lines.map(line => line.replace(marker, '')).join('\n');
  text = text.replace(/;/g, ',').replace(/(?:\s*[:=]\s*|\s+[-–—]\s+)([\p{L}\p{N}.]+)/gu,
    (match, word) => isSpokenValue(word.replace(/\.$/, '')) ? ` ${word}` : match);
  return text.replace(/\s+and\s+/gi, (match, offset, whole) => {
    const before = whole.slice(0, offset).trim().split(/\s+/).at(-1) ?? '';
    if (!before.endsWith(',') && !isSpokenValue(before.replace(/[.,]$/, ''))) return match;
    const after = whole.slice(offset + match.length).split(/[,.\n]/)[0].trim().split(/\s+/);
    return after.some((_, index) => resolveRow(data, after.slice(0, index + 1).join(' ')).row) ? ', ' : match;
  });
}

export function parseCommand(raw) {
  const text = String(raw ?? '').trim().replace(/[.!?]+$/, '').trim();
  let match;
  if (/^undo(?:\s+(?:that|last|last change|change))?$/i.test(text)) return { type: 'undo' };
  if ((match = /^fill\s+(?:column\s+)?([\s\S]+)$/i.exec(text))) return { type: 'fill', rest: match[1] };
  if (/^add\s+rows?$/i.test(text)) return { type: 'rowsMode' };
  if ((match = /^add\s+rows?\b[\s,:]+([\s\S]+)$/i.exec(text))) return { type: 'entry', body: match[1], rows: true };
  if (/^help$/i.test(text)) return { type: 'help' };
  if ((match = /^who\s+is\s+missing\s+in\s+(.+)$/i.exec(text))) return { type: 'missing', column: match[1] };
  if ((match = /^add\s+(total|average|rank)\s+column$/i.exec(text))) return { type: 'addCalculated', kind: match[1].toLowerCase() };
  if ((match = /^add\s+(?:a\s+)?(?:new\s+)?column\s+(.+?)\s+out\s+of\s+(.+)$/i.exec(text))) return { type: 'addColumn', name: match[1], kind: 'number', max: match[2] };
  if ((match = /^add\s+(?:a\s+)?(?:new\s+)?column\s+(.+?)\s+number$/i.exec(text))) return { type: 'addColumn', name: match[1], kind: 'number' };
  if ((match = /^add\s+(?:a\s+)?(?:new\s+)?column\s+(.+)$/i.exec(text))) return { type: 'addColumn', name: match[1], kind: 'text' };
  if ((match = /^change\s+(.+?)\s+to\s+(.+)$/i.exec(text))) return { type: 'change', target: match[1], value: match[2] };
  if (/^(?:add|delete|remove|rename|read|select|sort|clear|undo|change|show|help|erase|move)\b/i.test(text)) return { type: 'invalid' };
  return { type: 'entry', body: text };
}
