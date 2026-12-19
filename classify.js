// Step 1: classify every record (policy / draft / final / student fact / correction / unofficial).
const UNOFF = /\b(unofficial|rumou?rs?|hearsay|whatsapp|forwarded|group chat|telegram|social media|unverified|not verified|classmate|friend|gossip|word of mouth|i heard|heard that|screenshot)\b/i;
const CORR = /\b(correction|corrected|amended|amendment|erratum|restated|revised)\b/i;

function parseTs(v) {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
}

export function normalizeDocs(documents) {
  if (!Array.isArray(documents) || documents.length === 0) throw new Error('documents must be a non-empty array');
  const seen = new Set();
  return documents.map((d, index) => {
    if (!d || typeof d !== 'object') throw new Error('each document must be an object');
    const id = d.id ?? d.docId ?? d.doc_id ?? d.documentId ?? d.document_id;
    if (id === undefined || id === null || String(id) === '') throw new Error('document without id');
    const sid = String(id);
    if (seen.has(sid)) throw new Error('duplicate document id ' + sid);
    seen.add(sid);
    const text = String(d.text ?? d.content ?? d.body ?? d.record ?? d.message ?? '');
    return { raw: d, id: sid, text, index };
  });
}

export function classify(docs) {
  const ids = docs.map((d) => d.id);
  return docs.map((d) => {
    const raw = d.raw;
    const meta = [raw.type, raw.kind, raw.category, raw.status, raw.source, raw.authority, raw.title, raw.label].filter(Boolean).join(' ').toLowerCase();
    const text = d.text;
    const colon = text.indexOf(':');
    const label = (colon > -1 && colon <= 70 ? text.slice(0, colon) : text.slice(0, 60)).toLowerCase();
    const both = meta + ' ' + label;

    const unofficial = raw.official === false || /\bunofficial\b/.test(meta) || (raw.official !== true && UNOFF.test(text));
    let kind;
    if (unofficial) kind = 'unofficial';
    else if (/\bpolic(y|ies)\b|\bdraft\b|\bfinal\b|criteria|eligibility rules|\brules\b/.test(both) && !CORR.test(both)) kind = 'policy';
    else if (CORR.test(text) || CORR.test(meta)) kind = 'correction';
    else if (/\b(requires?|eligibility criteria|eligible (?:if|only)|criteria)\b/i.test(text) && !/\b[A-Z][a-z]+(?:'s| has| is| scored)\b/.test(text.replace(/^[A-Z][a-z]+ requires/, ''))) kind = 'policy';
    else kind = 'student';

    let status = null;
    if (kind === 'policy') {
      if (/\bdraft\b/.test(both)) status = 'draft';
      else if (/\bfinal\b/.test(both)) status = 'final';
      else if (/\bnot (yet )?final\b|\bpending approval\b|\bproposed\b|\bsubject to change\b|\bdraft\b/i.test(text.slice(0, 100))) status = 'draft';
      else status = 'final';
    }
    const refs = ids.filter((o) => o !== d.id && new RegExp(`(?<![A-Za-z0-9])${o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`).test(text));
    const ts = parseTs(raw.date || raw.timestamp || raw.createdAt || raw.updatedAt) ?? parseTs((text.match(/\b\d{4}-\d{2}-\d{2}\b/) || [])[0]);
    const replaceWords = /\b(supersede[sd]?|replace[sd]?|overrides?|updated?|revised|new version|amends?)\b/i.test(text);
    return { id: d.id, text, index: d.index, kind, status, refs, ts, replaceWords, label };
  });
}
