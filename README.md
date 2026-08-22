# Plotting with Friends

Group chats are bad at picking a time. Each person gets an **Imp** — an agent that already knows their calendar and taste. You throw a **Plot** into iMessage. Imps talk. The bubble updates. You show up.

Two surfaces:

- **iOS app** — set up your Imp, give it calendar access, go **Down** (live map of friends who are free to hang), read Plots and Imp threads.
- **iMessage extension** — send a Plot into a group chat and watch live status.

Backend is [Convex](https://convex.dev) (database, auth, realtime, agents). On-device intelligence is [Apple Foundation Models](https://developer.apple.com/documentation/foundationmodels). Times are picked by a deterministic solver, not a model.

## Status

v1 board cards are implemented (see `BOARD.md`). Host + Messages extension build on Xcode 27 beta. Convex schema and functions typecheck; tests are `npm test`.

Still needed on a human machine:

- `npx convex login` then a named cloud project (this repo was pushed to anonymous local `http://127.0.0.1:3212`)
- Apple Developer team for Sign in with Apple
- `GMI_API_KEY` in Convex env for Convoy Imp (tick still runs the solver without it). Optional `GMI_MODEL` (default `openai/gpt-5.6-luna`). Do not use gpt-4o-mini.

## For agents

Start at [`AGENTS.md`](AGENTS.md). Claim a card on [`BOARD.md`](BOARD.md). Do not invent architecture or UI.

| Doc | What it freezes |
|---|---|
| [`docs/GLOSSARY.md`](docs/GLOSSARY.md) | Words and enums |
| [`docs/PRODUCT.md`](docs/PRODUCT.md) | Flows, privacy, copy |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Stack, schema, Imp runtime, auth, iMessage identity |
| [`docs/VISUAL_IDENTITY.md`](docs/VISUAL_IDENTITY.md) | Signal: square, no borders, tokens |

## For humans

Wave 1 will add the Xcode project and `convex/`. Until then there is nothing to run.

Intended layout:

```
App/                  host (SwiftUI)
MessagesExtension/    iMessage
Shared/               design system, Device Imp, Convex client
convex/               backend
```

## License

TBD.
