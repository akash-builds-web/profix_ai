// Vercel Function: POST /api/context-war
import { runDecisionEngine, analyzeCase } from '../src/engine/index.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    // ?trace=1 is used only by the dashboard to explain a decision; the default response is the exact contract.
    const wantTrace = req.query && req.query.trace === '1';
    const result = wantTrace ? analyzeCase(req.body) : await runDecisionEngine(req.body);
    return res.status(200).json(result);
  } catch (error) {
    return res.status(400).json({ error: 'Invalid request' });
  }
}
