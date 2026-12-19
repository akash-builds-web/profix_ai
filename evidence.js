// Step 6: choose the smallest authoritative evidence set.
const uniq = (a) => [...new Set(a)];

export function minimalCover(items) {
  // items: array of alternatives-lists; choose one alt per item minimising the union.
  let best = null;
  const dfs = (i, acc) => {
    if (best && acc.size >= best.size && i < items.length) return;
    if (i === items.length) { if (!best || acc.size < best.size) best = new Set(acc); return; }
    for (const alt of items[i]) dfs(i + 1, new Set([...acc, ...alt]));
  };
  dfs(0, new Set());
  return best ? [...best] : [];
}

export function selectEvidence(decision, results, policyIds, extra = {}) {
  if (decision === 'ineligible') {
    const bad = results.filter((r) => r.status === 'violated').map((r) => r.alts[0]).sort((a, b) => a.length - b.length);
    return uniq(bad[0]);
  }
  if (decision === 'eligible') return minimalCover(results.map((r) => r.alts));
  const unk = results.filter((r) => r.status !== 'satisfied' && r.status !== 'violated');
  const ids = uniq([...unk.flatMap((r) => r.sources), ...unk.flatMap((r) => r.conflict), ...(extra.ids || [])]);
  return (ids.length ? ids : policyIds).slice(0, 5);
}
