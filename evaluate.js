// Steps 4-5: map facts to conditions and evaluate each as satisfied / violated / unknown / conflict.
import { findNumber, findText, presence } from './util.js';

function test(op, val, exp) {
  switch (op) {
    case 'gte': return val >= exp;
    case 'gt': return val > exp;
    case 'lte': return val <= exp;
    case 'lt': return val < exp;
    case 'eq': return Math.abs(val - exp) < 1e-9;
    case 'in': return exp.some((e) => e.toLowerCase() === val);
    case 'not_in': return !exp.some((e) => e.toLowerCase() === val);
    default: return false;
  }
}
function extract(c, text) {
  if (c.kind === 'num') return findNumber(text, c.keys);
  if (c.kind === 'count') { const n = findNumber(text, c.keys); return n ?? presence(text, c.keys); }
  if (c.kind === 'state') return presence(text, c.keys);
  if (c.kind === 'text') return findText(text, c.keys);
  return null;
}
const later = (a, b) => (a.ts != null && b.ts != null && a.ts !== b.ts ? b.ts - a.ts : b.index - a.index);

export function evalCondition(c, facts) {
  if (c.any) {
    const rs = c.any.map((x) => evalCondition(x, facts));
    const sat = rs.filter((r) => r.status === 'satisfied');
    if (sat.length) return { status: 'satisfied', alts: sat.flatMap((r) => r.alts), conflict: [], sources: [c.source] };
    if (rs.every((r) => r.status === 'violated')) return { status: 'violated', alts: [[...new Set(rs.flatMap((r) => r.alts[0]))]], conflict: [], sources: [c.source] };
    return { status: 'unknown', alts: [], conflict: [...new Set(rs.flatMap((r) => r.conflict))], sources: [c.source], field: rs.map((r) => r.field).join(' | ') };
  }
  const cands = [];
  for (const f of facts) {
    const v = extract(c, f.text);
    if (v !== null && v !== undefined) cands.push({ f, v, ok: test(c.op, v, c.value) });
  }
  const base = { sources: [c.source], field: c.field, op: c.op, expected: c.value };
  if (!cands.length) return { ...base, status: 'unknown', alts: [], conflict: [], reason: 'no record proves this condition' };
  const top = Math.max(...cands.map((x) => x.f.rank));
  let pool = cands.filter((x) => x.f.rank === top);
  if (top === 2) pool = [pool.sort((a, b) => later(a.f, b.f)).reverse()[0]]; // latest correction wins
  const oks = pool.filter((x) => x.ok), bads = pool.filter((x) => !x.ok);
  const mk = (arr) => arr.map((x) => [c.source, x.f.id]);
  if (oks.length && bads.length) return { ...base, status: 'conflict', alts: [], conflict: pool.map((x) => x.f.id), reason: 'equal-authority records disagree' };
  if (oks.length) return { ...base, status: 'satisfied', alts: mk(oks), conflict: [], values: oks.map((x) => x.v) };
  return { ...base, status: 'violated', alts: [mk(bads)[0]], conflict: [], values: bads.map((x) => x.v) };
}
