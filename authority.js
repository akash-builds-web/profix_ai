// Step 2: resolve authority - final over draft, official corrections over earlier records, ignore unofficial.
import { parsePolicy, condSignature } from './policy.js';

const COMMON = new Set(['Is', 'Does', 'Can', 'Will', 'Was', 'Did', 'Has', 'Are', 'Eligible', 'Student', 'Placement', 'Drive', 'Registrar', 'Official', 'Final', 'Draft', 'Policy', 'Correction', 'CGPA', 'The', 'What', 'Which', 'Who', 'Should', 'Could', 'Would', 'Please', 'Check', 'Whether']);
const order = (a, b) => (a.ts != null && b.ts != null && a.ts !== b.ts ? a.ts - b.ts : a.index - b.index);

function subjectNames(question, policyTexts) {
  const pol = new Set((policyTexts.join(' ').toLowerCase().match(/[a-z]+/g) || []));
  return [...new Set((question.match(/\b[A-Z][a-z]+\b/g) || []).filter((w) => !COMMON.has(w) && !pol.has(w.toLowerCase())))];
}
function aboutOther(text, names) {
  if (!names.length) return false;
  const mentioned = [...text.matchAll(/\b([A-Z][a-z]+)(?:'s| has| is| scored| secured| holds| earned| completed| cleared| got| have)\b/g)].map((m) => m[1]).filter((w) => !COMMON.has(w));
  return mentioned.length > 0 && !mentioned.some((w) => names.includes(w));
}

export function resolveAuthority(recs, question = '') {
  const byId = new Map(recs.map((r) => [r.id, r]));
  const notes = [];
  const ignored = [];
  const official = recs.filter((r) => {
    if (r.kind === 'unofficial') { ignored.push({ id: r.id, why: 'unofficial message' }); return false; }
    return true;
  });

  // --- replacement graph: official correction replaces the record(s) it references
  const replacedBy = new Map();
  const amendsPolicy = new Set();
  for (const c of official.filter((r) => r.kind === 'correction' && r.refs.length)) {
    for (const t of c.refs) {
      const cur = replacedBy.get(t);
      if (!cur || order(byId.get(cur), c) < 0) replacedBy.set(t, c.id);
      if (byId.get(t)?.kind === 'policy') amendsPolicy.add(c.id);
    }
  }
  const chainAfter = (id) => { const out = []; let cur = replacedBy.get(id); const seen = new Set(); while (cur && !seen.has(cur)) { out.push(cur); seen.add(cur); cur = replacedBy.get(cur); } return out; };

  // --- policy selection
  const policies = official.filter((r) => r.kind === 'policy');
  const superseded = new Set();
  for (const p of policies.filter((x) => x.status === 'final')) p.refs.forEach((id) => byId.get(id)?.kind === 'policy' && superseded.add(id));
  let candidates = policies.filter((p) => p.status === 'final' && !superseded.has(p.id));
  policies.filter((p) => p.status === 'draft').forEach((d) => ignored.push({ id: d.id, why: 'draft policy (not authoritative)' }));
  policies.filter((p) => superseded.has(p.id)).forEach((p) => ignored.push({ id: p.id, why: 'superseded policy' }));

  let policyConflict = null;
  if (candidates.length > 1) {
    const qw = (question.match(/\b[A-Za-z]{3,}\b/g) || []).map((w) => w.toLowerCase());
    const cap = (question.match(/\b[A-Z][a-z]{2,}\b/g) || []).filter((w) => !COMMON.has(w)).map((w) => w.toLowerCase());
    const score = (p) => cap.filter((w) => p.text.toLowerCase().includes(w)).length * 2 + qw.filter((w) => p.text.toLowerCase().includes(w)).length * 0.01;
    const sc = candidates.map((p) => [p, score(p)]).sort((a, b) => b[1] - a[1]);
    if (sc[0][1] > sc[1][1] && sc[0][1] >= 2) candidates = [sc[0][0]];
    else {
      const top = sc.filter((x) => x[1] === sc[0][1]).map((x) => x[0]).sort(order);
      const newest = top[top.length - 1];
      if (newest.replaceWords) candidates = [newest];
      else { policyConflict = top.map((p) => p.id); candidates = []; }
    }
  }

  let policy = null;
  if (candidates.length === 1) {
    const base = candidates[0];
    const layers = [base, ...chainAfter(base.id).map((id) => byId.get(id)).filter((r) => r.kind === 'correction')];
    const merged = new Map();
    const unparsed = [];
    for (const layer of layers) {
      const parsed = parsePolicy(layer.text, layer.id);
      unparsed.push(...parsed.unparsed);
      for (const cnd of parsed.conditions) merged.set(condSignature(cnd), cnd);
    }
    policy = { ids: layers.map((l) => l.id), conditions: [...merged.values()], unparsed };
    layers.slice(1).forEach((l) => notes.push(`${l.id} amends policy ${base.id}`));
  }

  // --- facts
  const policyTexts = policies.map((p) => p.text);
  const names = subjectNames(question, policyTexts);
  const facts = [];
  for (const r of official) {
    if (r.kind !== 'student' && !(r.kind === 'correction' && !amendsPolicy.has(r.id))) continue;
    if (replacedBy.has(r.id)) { ignored.push({ id: r.id, why: `replaced by official correction ${replacedBy.get(r.id)}` }); continue; }
    if (aboutOther(r.text, names)) { ignored.push({ id: r.id, why: 'about a different student' }); continue; }
    facts.push({ id: r.id, text: r.text, rank: r.kind === 'correction' ? 2 : 1, index: r.index, ts: r.ts });
  }
  return { policy, policyConflict, facts, ignored, notes, drafts: policies.filter((p) => p.status === 'draft').map((p) => p.id) };
}
