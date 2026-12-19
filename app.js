// Frontend only collects the packet and displays the exact API result. It never decides eligibility.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const API = '/api/context-war';

const POL = ['D1', 'Final policy: Nexa requires a CGPA of at least 7.0 and zero active backlogs.'];
const DRAFT = ['D2', 'Draft policy: Nexa requires a CGPA of at least 7.5.'];
const CG = (v, id = 'D3') => [id, `Official record: Asha's CGPA is ${v}.`];
const BK = ['D5', 'Official record: Asha has zero active backlogs.'];
const NOISE = ['D4', 'Library fine of Rs 200 was paid by Asha.'];
const Q = 'Is Asha eligible for the Nexa placement drive?';
const SAMPLES = [
  { name: 'Demo: Nexa / Asha', want: 'eligible', docs: [POL, DRAFT, CG(7.2), NOISE, BK] },
  { name: 'Outdated stricter draft is ignored', want: 'eligible', docs: [DRAFT, POL, CG(7.0), BK] },
  { name: 'CGPA below minimum', want: 'ineligible', docs: [POL, CG(6.8), BK] },
  { name: 'Active backlog exists', want: 'ineligible', docs: [POL, CG(7.5), ['D5', 'Official record: Asha has 2 active backlogs.']] },
  { name: 'CGPA record missing', want: 'insufficient_info', docs: [POL, BK, NOISE] },
  { name: 'Official correction lowers CGPA', want: 'ineligible', docs: [POL, CG(7.2), BK, ['D6', "Registrar correction to D3: Asha's CGPA is 6.8."]] },
  { name: 'Correction chain, latest wins', want: 'eligible', docs: [POL, CG(7.2), BK, ['D6', "Registrar correction to D3: Asha's CGPA is 6.8."], ['D7', "Registrar correction to D6: Asha's CGPA is 7.1."]] },
  { name: 'Misleading WhatsApp message', want: 'eligible', docs: [POL, CG(7.2), BK, ['D8', 'WhatsApp forward: a friend says Asha CGPA is 5.0']] },
  { name: 'Equal-authority conflict', want: 'insufficient_info', docs: [POL, CG(7.2), CG(6.5, 'D6'), BK] },
  { name: 'One changed fact reverses answer', want: 'ineligible', docs: [POL, CG(6.9), BK] },
];
const mkDocs = (l) => l.map(([id, text]) => ({ id, text }));
const toText = (docs) => docs.map((d) => `${d.id}: ${d.text}`).join('\n');

// ---------- navigation
const titles = { dashboard: 'Dashboard', analyze: 'Analyze case', results: 'Results', documents: 'Documents', tests: 'Test center' };
function show() {
  const v = (location.hash || '#dashboard').slice(1);
  const name = titles[v] ? v : 'dashboard';
  document.querySelectorAll('.view').forEach((e) => e.classList.toggle('on', e.id === 'v-' + name));
  document.querySelectorAll('#nav a[data-v]').forEach((a) => a.classList.toggle('on', a.dataset.v === name));
  $('#title').textContent = titles[name];
  $('#side').classList.remove('open');
}
addEventListener('hashchange', show);
$('#menu').onclick = () => $('#side').classList.toggle('open');

// ---------- input parsing + validation
function parseDocs(raw) {
  raw = raw.trim();
  if (!raw) return [];
  if (raw[0] === '[' || raw[0] === '{') {
    const j = JSON.parse(raw);
    return Array.isArray(j) ? j : j.documents || [];
  }
  return raw.split('\n').filter((l) => l.trim()).map((l) => {
    const m = l.match(/^\s*([A-Za-z0-9_\-.]+)\s*[:\-]\s*(.*)$/);
    if (!m) throw new Error(`Line "${l.slice(0, 40)}" must start with an ID, like D1: text`);
    return { id: m[1], text: m[2] };
  });
}
function readForm() {
  let docs;
  try { docs = parseDocs($('#docs').value); } catch (e) { return { error: e.message }; }
  if (!$('#caseId').value.trim()) return { error: 'Enter a case ID.' };
  if (!$('#question').value.trim()) return { error: 'Enter the question to evaluate.' };
  if (!docs.length) return { error: 'Add at least one record.' };
  if (docs.length > 30) return { error: `A case holds up to 30 records. You have ${docs.length}.` };
  const ids = docs.map((d) => String(d.id ?? ''));
  if (ids.some((i) => !i)) return { error: 'Every record needs an ID.' };
  const dup = ids.find((x, i) => ids.indexOf(x) !== i);
  if (dup) return { error: `ID ${dup} appears twice. Each record needs a unique ID.` };
  return { body: { caseId: $('#caseId').value.trim(), question: $('#question').value.trim(), documents: docs } };
}
function validate() {
  const r = readForm();
  let n = 0; try { n = parseDocs($('#docs').value).length; } catch { /* shown on analyze */ }
  $('#count').textContent = `${n} / 30`;
  $('#err').textContent = '';
  $('#run').disabled = !!r.error && $('#docs').value.trim() === '';
}

// ---------- API
async function callApi(body) {
  const res = await fetch(API + '?trace=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(res.status === 400 ? 'The API rejected the packet. Check the IDs and record text.' : `API error ${res.status}`);
  return res.json();
}
let last = null; const recent = [];

async function analyze() {
  const f = readForm();
  if (f.error) { $('#err').textContent = f.error; return; }
  $('#run').disabled = true;
  const steps = ['Reading records', 'Resolving policy', 'Checking conditions', 'Selecting evidence'];
  $('#steps').innerHTML = steps.map((s) => `<li>${s}</li>`).join('');
  const lis = [...document.querySelectorAll('#steps li')]; let i = 0;
  const tick = setInterval(() => { lis.forEach((l, k) => l.classList.toggle('on', k <= i)); i = Math.min(i + 1, lis.length - 1); }, 250);
  try {
    const out = await callApi(f.body);
    last = { body: f.body, out };
    recent.unshift({ id: f.body.caseId, q: f.body.question, d: out.decision });
    renderResult(); renderDocs(); renderRecent();
    location.hash = '#results';
  } catch (e) { $('#err').textContent = e.message; }
  finally { clearInterval(tick); $('#steps').innerHTML = ''; $('#run').disabled = false; }
}

// ---------- rendering
const LABEL = { eligible: 'Eligible', ineligible: 'Ineligible', insufficient_info: 'Insufficient info' };
function role(kind, status) {
  if (kind === 'policy') return 'Policy requirement';
  if (kind === 'correction') return 'Official correction that replaces an earlier record';
  return 'Student fact used to check a condition';
}
function renderResult() {
  if (!last) return;
  const { body, out } = last;
  const cls = Object.fromEntries((out.trace?.classified || []).map((c) => [c.id, c]));
  const text = Object.fromEntries(body.documents.map((d) => [String(d.id), d.text ?? d.content ?? '']));
  const reason = out.trace?.reason || (out.trace?.unparsed?.length ? 'A policy clause could not be read reliably.' : '');
  const notUsed = (out.trace?.ignored || []).map((x) => `<li><b>${esc(x.id)}</b> - ${esc(x.why)}</li>`).join('');
  const clean = { decision: out.decision, evidence: out.evidence };
  $('#result').innerHTML = `
    <div class="banner ${out.decision}"><h2>${LABEL[out.decision]}</h2><div>Case ${esc(body.caseId)}. ${esc(summary(out))} ${esc(reason)}</div></div>
    <h3>Evidence (${out.evidence.length} of 5 allowed)</h3>
    <div class="chain">${out.evidence.map((id) => { const c = cls[id] || {}; return `
      <div class="ev"><div class="id">${esc(id)}</div><div class="body"><span class="chip ${c.kind || ''}">${esc(c.kind || 'record')}${c.status ? ' ' + esc(c.status) : ''}</span><div>${esc(text[id] || '')}</div><div class="why">${esc(role(c.kind))}</div></div></div>`; }).join('')}</div>
    ${notUsed ? `<details class="card"><summary>Records not used (${(out.trace.ignored || []).length})</summary><ul>${notUsed}</ul></details>` : ''}
    <div class="card"><h3>API response</h3><pre id="json">${esc(JSON.stringify(clean, null, 2))}</pre>
      <div class="row" style="margin-top:12px"><button class="btn sec" id="copy">Copy JSON</button><a class="btn" href="#analyze" style="text-decoration:none">Analyze another case</a></div></div>`;
  $('#copy').onclick = async (e) => { await navigator.clipboard.writeText($('#json').textContent); e.target.textContent = 'Copied'; };
}
function summary(out) {
  const n = out.evidence.length;
  if (out.decision === 'eligible') return `Every mandatory condition is proven by ${n} current official record${n > 1 ? 's' : ''}.`;
  if (out.decision === 'ineligible') return 'An official record proves a disqualifying condition.';
  return 'The records do not prove the outcome.';
}
function renderDocs() {
  if (!last) return;
  const cls = Object.fromEntries((last.out.trace?.classified || []).map((c) => [c.id, c]));
  const ign = Object.fromEntries((last.out.trace?.ignored || []).map((x) => [x.id, x.why]));
  const q = $('#q').value.toLowerCase(), f = $('#f').value;
  const rows = last.body.documents.filter((d) => (!f || cls[d.id]?.kind === f) && (!q || (d.text || '').toLowerCase().includes(q)));
  $('#dt').innerHTML = rows.length ? rows.map((d) => { const c = cls[d.id] || {}; return `<tr><td><b>${esc(d.id)}</b></td><td><span class="chip ${c.kind}">${esc(c.kind || '')}</span></td><td>${esc(ign[d.id] || (last.out.evidence.includes(d.id) ? 'cited' : 'read'))}</td><td>${esc(d.text || '')}</td></tr>`; }).join('') : '<tr><td colspan="4" class="hint">No records match.</td></tr>';
}
function renderRecent() {
  $('#recent').innerHTML = recent.slice(0, 6).map((r) => `<div class="row" style="padding:8px 0;border-bottom:1px solid var(--line)"><b>${esc(r.id)}</b><span style="flex:1;color:var(--muted)">${esc(r.q)}</span><span class="chip">${LABEL[r.d]}</span></div>`).join('') || '<div class="empty">No cases yet.</div>';
}

// ---------- tests
function validEv(ev, ids) { return Array.isArray(ev) && ev.length >= 1 && ev.length <= 5 && new Set(ev).size === ev.length && ev.every((e) => ids.includes(e)); }
async function runTests() {
  $('#runTests').disabled = true; let pass = 0; const rows = [];
  for (const t of SAMPLES) {
    const docs = mkDocs(t.docs); let r = '', ok = false, ev = '', valid = false, actual = 'error';
    try {
      const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ caseId: t.name, question: Q, documents: docs }) });
      const o = await res.json(); actual = o.decision; ev = (o.evidence || []).join(', ');
      valid = validEv(o.evidence, docs.map((d) => d.id)); ok = actual === t.want && valid;
    } catch { /* counted as fail */ }
    if (ok) pass++;
    rows.push(`<tr><td>${esc(t.name)}</td><td>${t.want}</td><td>${esc(actual)}</td><td>${esc(ev)}</td><td>${valid ? 'yes' : 'no'}</td><td class="${ok ? 'pass' : 'fail'}">${ok ? 'Pass' : 'Fail'}</td></tr>`);
    $('#tt').innerHTML = rows.join('');
  }
  $('#tsum').textContent = `${SAMPLES.length} tests, ${pass} passed, ${SAMPLES.length - pass} failed`;
  $('#runTests').disabled = false;
}

// ---------- wiring
function loadDemo() { $('#docs').value = toText(mkDocs(SAMPLES[0].docs)); $('#caseId').value = 'C001'; $('#question').value = Q; validate(); }
$('#load').onclick = loadDemo;
$('#demo').onclick = () => { loadDemo(); location.hash = '#analyze'; setTimeout(analyze, 50); };
$('#run').onclick = analyze;
$('#docs').oninput = validate; $('#caseId').oninput = $('#question').oninput = validate;
$('#q').oninput = $('#f').onchange = renderDocs;
$('#runTests').onclick = runTests;
(async () => {
  try {
    const r = await fetch(API, { method: 'GET' });
    $('#dot').className = 'dot ' + (r.status === 405 ? 'ok' : 'bad');
    $('#stat').textContent = r.status === 405 ? 'API online' : 'API unreachable';
  } catch { $('#dot').className = 'dot bad'; $('#stat').textContent = 'API unreachable'; }
})();
show(); validate();
