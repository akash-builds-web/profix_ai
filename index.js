// Generic, deterministic decision pipeline. No case-specific rules live here.
import { normalizeDocs, classify } from './classify.js';
import { resolveAuthority } from './authority.js';
import { evalCondition } from './evaluate.js';
import { selectEvidence } from './evidence.js';
import { validateOutput } from './validate.js';

export function analyzeCase(body) {
  const input = typeof body === 'string' ? JSON.parse(body) : body;
  if (!input || typeof input !== 'object') throw new Error('invalid body');
  const docs = normalizeDocs(input.documents ?? input.docs ?? input.records);
  const knownIds = docs.map((d) => d.id);
  const question = String(input.question ?? '');
  const recs = classify(docs);
  const auth = resolveAuthority(recs, question);
  const trace = { caseId: input.caseId ?? input.case_id ?? null, classified: recs.map((r) => ({ id: r.id, kind: r.kind, status: r.status })), ignored: auth.ignored, notes: auth.notes, conditions: [] };

  let decision, evidence;
  if (!auth.policy) {
    decision = 'insufficient_info';
    evidence = (auth.policyConflict || auth.drafts.slice(0, 1)).slice(0, 5);
    if (!evidence.length) evidence = [knownIds[0]];
    trace.reason = auth.policyConflict ? 'conflicting final policies' : 'no authoritative final policy';
  } else {
    const results = auth.policy.conditions.map((c) => evalCondition(c, auth.facts));
    trace.conditions = results.map((r) => ({ field: r.field, op: r.op, expected: r.expected, status: r.status, evidence: r.alts[0] || r.conflict, reason: r.reason }));
    const unparsed = auth.policy.unparsed;
    if (results.some((r) => r.status === 'violated')) decision = 'ineligible';
    else if (!results.length || unparsed.length || results.some((r) => r.status !== 'satisfied')) decision = 'insufficient_info';
    else decision = 'eligible';
    if (unparsed.length) trace.unparsed = unparsed;
    evidence = selectEvidence(decision, results, auth.policy.ids, { ids: unparsed.map((u) => u.source) });
    if (decision === 'insufficient_info' && !evidence.length) evidence = auth.policy.ids;
  }
  evidence = [...new Set(evidence)].slice(0, 5);
  const out = { decision, evidence };
  const errs = validateOutput(out, knownIds);
  if (errs.length) { out.decision = 'insufficient_info'; out.evidence = [knownIds[0]]; trace.validation = errs; }
  return { ...out, trace };
}

export async function runDecisionEngine(body) {
  const { decision, evidence } = analyzeCase(body);
  return { decision, evidence };
}
