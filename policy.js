// Step 3: turn policy text into generic conditions {field, keys, op, value, kind, mandatory}.
// Group condition (alternatives): {any:[cond,...]}.
import { keyTokens, clean } from './util.js';

const N = '(-?\\d+(?:\\.\\d+)?)';
const CMP = [
  ['gte', new RegExp(`(?:at least|a minimum of|minimum of|minimum|no less than|not less than|not below|>=|≥|min)\\s*(?:of\\s*)?${N}`)],
  ['lte', new RegExp(`(?:at most|a maximum of|maximum of|maximum|no more than|not more than|not above|not exceed(?:ing)?|up to|<=|≤|max)\\s*(?:of\\s*)?${N}`)],
  ['gt', new RegExp(`(?:more than|greater than|above|over|exceed(?:s|ing)?|higher than|>)\\s*${N}`)],
  ['lt', new RegExp(`(?:less than|fewer than|below|under|lower than|<)\\s*${N}`)],
  ['eq', new RegExp(`(?:exactly|equal to|equals|=)\\s*${N}`)],
];
const CATEG = /\b(branch|department|stream|course|program|programme|degree|category|batch|year|specialization|specialisation|school|college|semester)\b/;
const MODAL = /\b(?:must|should|need to|needs to|has to|have to|shall)\b/;
const STRONG = /\b(must|should|require[sd]?|at least|at most|minimum|maximum|only|eligible|no more than|no less than)\b/;
const SKIP = /\b(supersede[sd]?|replaces?|replaced|draft|effective|valid (?:from|until)|approved|issued|dated|version)\b/;

function cleanField(pre) {
  let s = pre.toLowerCase();
  for (let k = 0; k < 5; k++) {
    s = s.replace(/[:=,\s]+$/, '').replace(/\b(?:must be|should be|has to be|needs to be|need to be|to be|must|should|is|are|of|be|with)$/, '').trim();
  }
  const last = [...s.matchAll(/\b(?:requires?|must have|should have|have|has|having|with|hold|maintain|achieve|score|scored)\b/g)].pop();
  if (last) s = s.slice(last.index + last[0].length);
  s = s.trim();
  while (/^(?:a|an|the|their|his|her|minimum|maximum|min|max|students?|candidates?|applicants?)\b/.test(s)) s = s.replace(/^\w+\s*/, '');
  return clean(s);
}
const cond = (field, op, value, kind) => ({ field, keys: keyTokens(field), op, value, kind, mandatory: true });

function parseSimple(c) {
  let m = c.match(new RegExp(`\\b(minimum|maximum|min|max)\\s+([a-z][a-z \\-]*?)\\s*(?:of|is|:|=|score)?\\s*${N}`));
  if (m) return cond(clean(m[2]), m[1].startsWith('min') ? 'gte' : 'lte', parseFloat(m[3]), 'num');

  for (const [op, re] of CMP) {
    m = c.match(re);
    if (!m) continue;
    let field = cleanField(c.slice(0, m.index));
    if (!field) {
      const post = c.slice(m.index + m[0].length).replace(/^[\s%]*(?:\/\s*\d+)?/, '').trim().split(/[\s,]+/);
      const take = [];
      for (const w of post) { if (!w || /^(?:and|or|with|in|on|for)$/.test(w)) break; take.push(w); if (take.length === 2) break; }
      field = take.join(' ');
    }
    if (field && keyTokens(field).length) return cond(field, op, parseFloat(m[1]), 'num');
  }

  const listMarker = /one of|any of|among|either|from the following|allowed|permitted/.test(c);
  m = c.match(/^(.*?)\s*(must not be|should not be|cannot be|must be|should be|is|are|in|:|=)\s*(?:one of|any of|among|either|from the following)?\s*[\(\[]?(.+?)[\)\]]?$/);
  if (m) {
    const field = cleanField(m[1]);
    if ((listMarker || CATEG.test(field)) && field) {
      const values = m[3].split(/,|\bor\b|\band\b|\//).map((v) => clean(v)).filter(Boolean);
      if (values.length && values.every((v) => v.split(' ').length <= 4 && !/\d{2,}/.test(v))) {
        return cond(field, /not|cannot/.test(m[2]) ? 'not_in' : 'in', values, 'text');
      }
    }
  }

  m = c.match(/^(.*?)\s*(?:must be|should be|is|are|=|:)\s*(?:zero|0|nil|none)\b/);
  if (m && cleanField(m[1])) return cond(cleanField(m[1]), 'eq', 0, 'count');
  m = c.match(/\b(?:zero|no|nil|without any|without)\s+(.+)$/);
  if (m && keyTokens(m[1]).length) return cond(cleanField(m[1]) || clean(m[1]), 'eq', 0, 'count');

  m = c.match(/\b(?:must not|should not|cannot|can not|may not|must never|shall not)\s+(?:have|be|hold|carry|possess|face|owe)?\s*(?:an?\s+|any\s+|the\s+)?(.+)$/);
  if (m && keyTokens(m[1]).length) return cond(clean(m[1]), 'eq', 0, 'count');

  m = c.match(/\b(?:must|should|need to|needs to|has to|have to|shall)\s+(not\s+|never\s+)?(.+)$/);
  if (m) {
    const phrase = clean(m[2].replace(/^(?:be|have)\s+/, ''));
    if (keyTokens(phrase).length) return cond(phrase, 'eq', m[1] ? 0 : 1, 'state');
  }
  return null;
}

function parseClause(c) {
  c = c.replace(/^.*?\brequires?\b\s*/, '').trim();
  if (!c) return null;
  const listish = CATEG.test(c) && /\bor\b/.test(c) && !MODAL.test(c.split(/\bor\b/)[1] || '');
  if (/\bor\b/.test(c) && !listish) {
    const parts = c.split(/,?\s*\bor\b\s*/).map((p) => p.trim()).filter(Boolean);
    if (parts.length > 1) {
      const prefix = (parts[0].match(/^(.*?(?:must|should|need to|needs to|has to|have to|shall)\s+(?:not\s+)?(?:be|have|hold)?\s*)/) || [''])[0];
      const subs = parts.map((p, i) => {
        let s = parseSimple(p);
        if (!s && i > 0 && prefix) s = parseSimple(prefix + p);
        if (!s && i > 0 && p.split(' ').length <= 5 && !/\d/.test(p) && keyTokens(p).length) s = cond(p, 'eq', 1, 'state');
        return s;
      });
      if (subs.every(Boolean)) return { any: subs };
    }
  }
  return parseSimple(c);
}

export function parsePolicy(text, sourceId) {
  let body = text.replace(/\(\s*[A-Za-z]{1,3}-?\d+\s*\)/g, ' ');
  const lab = body.match(/^([^:]{0,70}):\s*/);
  if (lab && /policy|draft|final|criteria|rules|eligibility|correction|amend/i.test(lab[1])) body = body.slice(lab[0].length);
  const clauses = body
    .split(/(?<=[.!?])\s+(?=[A-Z])|[;\n]|,?\s+\band\b\s+/i)
    .map((s) => s.replace(/[.!?]+$/, '').trim().toLowerCase())
    .filter(Boolean);
  const conditions = [];
  const unparsed = [];
  for (const c of clauses) {
    const r = parseClause(c);
    if (r) conditions.push(r);
    else if (STRONG.test(c) && !SKIP.test(c)) unparsed.push(c);
  }
  const tag = (x) => (x.any ? { any: x.any.map(tag), source: sourceId } : { ...x, source: sourceId });
  return { conditions: conditions.map(tag), unparsed: unparsed.map((u) => ({ clause: u, source: sourceId })) };
}

export const condSignature = (c) => (c.any ? c.any.map(condSignature).sort().join('||') : [...c.keys].sort().join('|'));
