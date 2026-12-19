# AI usage disclosure

- Approach: Way 1, vibe coding with Claude (Anthropic) as the coding assistant.
- AI-assisted: the full codebase (decision engine, API handler, tests, dashboard UI, documentation) was generated with Claude from the Context War project breakdown PDF and its technical corrections, then run and tested.
- Pre-built components: none. No third-party runtime dependencies; Node.js built-ins only. Inter font is loaded from Google Fonts.
- Runtime AI: none. Decisions come from deterministic rules in `src/engine/`.

## Prompts used (summary)

1. Shared the project breakdown PDF and Problem 1 statement; asked for a working agent with a good UI, built phase by phase.
2. Asked for the files as separate folders instead of a zip.
3. Asked to build the remaining parts (UI, docs, README, config) in one go.
