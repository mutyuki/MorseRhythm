# MorseRhythm Agent Guide

## Read first

Read `README.md`, `docs/handoff.md`, and all documents linked from `docs/design/README.md` before implementation. The design documents are the source of truth. `references/prototype/` contains historical reference code, not the new application.

## Product boundaries

- Build the cooperative Morse rhythm boss battle in `docs/design/game-rules.md`.
- Implement logic first, following L-00 through L-12 and their dependencies in `docs/design/logic-plan.md`.
- Maintain a working minimal debug UI so the owner can manually test every completed stage.
- Plan final UI tasks only after the logic completion gate passes.
- Do not implement a sound editor, synth editing UI, song selection, or legacy scrolling-note game mode.
- Do not add settings UI for content, count-in, timing windows, or balance data. Keep those values configurable in files/data.
- Preserve extension boundaries for per-player questions and host-side playback of player input without implementing those future features ahead of scope.

## Architecture

- Keep Domain and Application independent of Svelte, DOM, WebSocket, AudioContext, rendering libraries, and wall-clock globals.
- Hono lives only in the `apps/server` adapter layer; domain, application, protocol, and server-runtime must not import it.
- Inject clocks, randomness, transport, audio, and input adapters through explicit ports.
- Make the server authoritative for scores, eligible participants, damage, HP, and phase transitions.
- Connect debug and final UI through the same GameClient API and read-only views. Do not score or mutate HP in UI components.
- Keep assets, colors, layout, and animation outside game rules. Animation completion must not determine score or victory.
- Record input occurrence time locally; do not score by network arrival time.

## Decisions and verification

- Q-01 through Q-03 are answered. Do not reopen them as unresolved questions.
- Ask the owner about new unresolved product behavior; do not silently turn assumptions into defaults.
- Historical five-round selection and song-mode helpers are reference-only. The new battle has a configurable maximum of 20 rounds.
- Use type-safe, accessible code and Ultracite/Biome conventions when establishing the new workspace.
- Run checks appropriate to each change. Record manual steps, expected results, and unverified devices.
- CI must pass on the PR before merge; do not merge a red PR.
- pnpm scripts are the source of truth; Taskfile.yml is an optional wrapper, and CI calls pnpm directly.
- Report completed task IDs, contract changes, checks, debug UI startup instructions, and remaining work. Passing reference tests does not mean the cooperative game is implemented.

## Communication

Use polite Japanese unless requested otherwise. Keep this AGENTS.md in English. Keep repository instructions self-contained; do not depend on personal files outside this repository.
