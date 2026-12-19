// Step 7: enforce the exact output contract.
export const DECISIONS = ['eligible', 'ineligible', 'insufficient_info'];

export function validateOutput(out, knownIds) {
  const errs = [];
  if (!out || typeof out !== 'object') return ['output must be an object'];
  if (!DECISIONS.includes(out.decision)) errs.push('invalid decision');
  const ev = out.evidence;
  if (!Array.isArray(ev) || ev.length < 1) errs.push('evidence must contain 1-5 ids');
  else {
    if (ev.length > 5) errs.push('more than five evidence ids');
    if (new Set(ev).size !== ev.length) errs.push('duplicate evidence ids');
    if (ev.some((id) => typeof id !== 'string' || !knownIds.includes(id))) errs.push('unknown evidence id');
  }
  return errs;
}
