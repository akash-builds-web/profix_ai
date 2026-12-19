// Small text helpers shared by the engine modules (dependency-free).
export const NUM_WORDS = { zero: 0, nil: 0, none: 0, no: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const NW = Object.keys(NUM_WORDS).join('|');
const NUM = `(-?\\d+(?:\\.\\d+)?|${NW})`;

export const STOP = new Set(['a', 'an', 'the', 'of', 'is', 'are', 'was', 'has', 'have', 'had', 'with', 'and', 'or', 'to', 'in', 'on', 'for', 'at', 'be', 'must', 'should', 'active', 'current', 'currently', 'pending', 'open', 'outstanding', 'ongoing', 'student', 'students', 'minimum', 'maximum', 'min', 'max', 'their', 'his', 'her', 'she', 'he', 'they', 'this', 'that', 'any', 'all', 'total', 'overall', 'not', 'no', 'having']);

export function stem(w) {
  w = w.toLowerCase();
  if (w.length > 3 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}
export function words(s) { return (String(s).toLowerCase().match(/[a-z][a-z0-9\-]*/g) || []); }
export function keyTokens(field) {
  return [...new Set(words(field).filter((w) => !STOP.has(w)).map(stem))];
}
export function toNum(s) {
  s = String(s).toLowerCase();
  return s in NUM_WORDS ? NUM_WORDS[s] : parseFloat(s);
}
export function clean(s) { return String(s).replace(/\s+/g, ' ').trim(); }

// Find the span of a field's key tokens inside a record; null unless ALL keys appear.
export function locate(text, keys) {
  const ws = [];
  const re = /[A-Za-z][A-Za-z0-9\-]*/g;
  let m;
  while ((m = re.exec(text))) ws.push({ s: stem(m[0]), i: m.index, e: m.index + m[0].length });
  const hits = ws.filter((w) => keys.includes(w.s));
  if (!keys.length || !keys.every((k) => hits.some((h) => h.s === k))) return null;
  return { first: hits[0], last: hits[hits.length - 1] };
}

export function findNumber(text, keys) {
  const loc = locate(text, keys);
  if (!loc) return null;
  const after = text.slice(loc.last.e);
  let m = after.match(new RegExp(`^[\\s:=\\-–,(]*(?:(?:is|are|was|of|at|stands at|stood at|scored|equals?|equal to|currently|now|has|have|stands)\\s+){0,3}${NUM}\\b`, 'i'));
  if (m) return toNum(m[1]);
  const before = text.slice(0, loc.first.i);
  m = before.match(new RegExp(`${NUM}\\s+(?:(?:active|current|pending|open|outstanding|ongoing)\\s+)*$`, 'i'));
  if (m) return toNum(m[1]);
  return null;
}

// 1 if the record asserts the state, 0 if it negates it, null if keys absent.
export function presence(text, keys) {
  const loc = locate(text, keys);
  if (!loc) return null;
  const win = text.slice(Math.max(0, loc.first.i - 30), loc.last.e);
  if (/\b(no|not|never|without|none|nil|hasn't|haven't|isn't|aren't|didn't|doesn't|cannot)\b|n't\b/i.test(win)) return 0;
  const after = text.slice(loc.last.e, loc.last.e + 20);
  if (/^\W*(?:not|no|pending|incomplete|false|nil|none)\b/i.test(after)) return 0;
  return 1;
}

export function findText(text, keys) {
  const loc = locate(text, keys);
  if (!loc) return null;
  const after = text.slice(loc.last.e);
  const m = after.match(/^\s*(?:is|are|=|:|of|in|-)\s*([A-Za-z0-9][A-Za-z0-9 \-&\/.]*?)(?=[,;]|\.\s|\.$|\s+and\b|$)/i);
  return m ? clean(m[1]).toLowerCase() : null;
}
