# PROOFIX AI - Context War (Klymb AI Hackathon, Problem 1)

Agent for a fictional campus placement office. Given a case ID, a question and up to 30 short records, it decides whether a student qualifies and cites the smallest set of records (1 to 5) that proves the decision.

## API

`POST /api/context-war`

Request:
```json
{ "caseId": "C001", "question": "Is Asha eligible for the Nexa placement drive?",
  "documents": [ { "id": "D1", "text": "Final policy: Nexa requires a CGPA of at least 7.0 and zero active backlogs." } ] }
```
Response:
```json
{ "decision": "eligible", "evidence": ["D1", "D3", "D5"] }
```
`decision` is `eligible`, `ineligible` or `insufficient_info`. `evidence` holds 1 to 5 distinct IDs that exist in the request. See `examples/` for four full request/response pairs and `public/docs.html` for the API page.

## How it works

Deterministic, rule-based engine (no LLM at runtime), in `src/engine/`:

1. `classify.js` - policy, draft, final, student fact, official correction, unofficial message.
2. `authority.js` - final replaces draft; official correction replaces the record it references (chains use the latest); unofficial messages and other students' records are ignored.
3. `policy.js` - converts policy text into generic conditions (field, operator, value): numeric comparisons, counts, allowed values, required or forbidden states, OR groups. Nothing is hardcoded to CGPA or backlogs.
4. `evaluate.js` - each condition becomes satisfied, violated, unknown or conflict.
5. `evidence.js` - picks the smallest proving set (policy plus only the needed facts or corrections).
6. `validate.js` - enforces the output contract.

Decision rules: a proven disqualifier gives `ineligible`; all conditions proven gives `eligible`; otherwise `insufficient_info`. An unreadable mandatory policy clause also gives `insufficient_info` rather than a guess.

## Run and test

```bash
npm test                # 23 engine tests
npx vercel dev          # local site + API
```

Deploy: push to GitHub, import the repo in Vercel. `api/context-war.js` becomes the endpoint, `public/` is the dashboard.

## Structure

```
api/context-war.js   Vercel function
src/engine/          decision pipeline
public/              dashboard (index.html, style.css, app.js, docs.html)
tests/               engine tests and fixtures
examples/            request/response samples
```

The dashboard only collects the packet and shows the API result; it never decides eligibility. Add `?trace=1` to the endpoint to get an explanation used by the Results page.

## Limits

Policy text is parsed with rules, so unusual phrasings may return `insufficient_info`. Extend `src/engine/policy.js` for new patterns.
