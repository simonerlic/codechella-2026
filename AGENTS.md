# AGENTS.md

You are working on **Plotting with Friends**. Read this file before any other work.

## Required reading (in order)

1. This file
2. `BOARD.md` — claim a card or stop
3. `docs/GLOSSARY.md` — canonical words
4. The doc for your area:
   - Behavior / copy / privacy → `docs/PRODUCT.md`
   - Schema / Imp runtime / auth / iMessage identity → `docs/ARCHITECTURE.md`
   - Any UI → `docs/VISUAL_IDENTITY.md`

Do not invent architecture, palette, product names, or tables. Change docs first (overseer), then code.

## Board protocol

`BOARD.md` is the only tracker. Do not add parallel TODO files, GitHub Projects, or extra markdown checklists.

1. Pick a card in `ready` whose `Area` matches your role and whose `Blocked by` is empty or `done`.
2. Set `Status: doing` and `Owner: <your agent id>` **in the same edit** as your first code change, preferably before it.
3. One card per agent. Do not touch files listed on someone else's `doing` card.
4. When implemented, set `Status: review`, fill **Done notes** on the card (what landed, what you did not do).
5. If you cannot finish: `Status: blocked`, name the blocker (card id or missing decision). Do not idle in `doing`.
6. Only the overseer moves `review` → `done`, splits cards, or adds cards.

No card → no code. "Small fix while I was here" still needs a card; ask the overseer to add one.

## Roles

| Role | Area | Directories |
|---|---|---|
| overseer | docs | `AGENTS.md`, `BOARD.md`, `docs/**`, `README.md` |
| convex | convex | `convex/**` |
| ios | ios | `App/**`, `Shared/**` (design system, Device Imp, host UI) |
| imessage | imessage | `MessagesExtension/**`, shared App Group bits with ios |
| reviewer | — | read-only; comments against docs + card DoD |

## Hard fails (reviewer rejects)

**Privacy**

- Raw EventKit events (titles, attendees, locations, notes) written to Convex, logs, analytics, or Thread text. Briefs are intervals + tags + optional notes only.
- Exact coordinates stored. Presence is a coarse geohash, overwrite-in-place, TTL. No location history table.
- Down without a visible, tappable off control and visible TTL.

**Visual identity**

- Non-zero corner radius, borders, shadows, materials/blur, default `List`/`Form` chrome, teardrop map pins. See `docs/VISUAL_IDENTITY.md` forbidden API list.

**Convex**

- `import { query, mutation, action } from "convex/server"` in app code — use `./_generated/server`.
- `import { internal } from "./_generated/server"` — `internal` comes from `./_generated/api`.
- `.filter()` as a substitute for `WHERE`. Index and `.withIndex`.
- Unbounded `.collect()` on a table that can grow. Paginate or `.take(n)`.
- `"use node"` in a module that also exports queries or mutations.

**Product**

- New surface (web, widget, SharePlay, Watch).
- Cloud LLM reading calendar. Foundation Models (or the manual grid) only.
- LLM picking times. The **solver** is the only slot picker; LLM tool calls that propose illegal slots must fail.
- Auth0 or Clerk. Auth is Sign in with Apple → Convex Auth.

**Process**

- Code without a `doing` card.
- Expanding a card's file list or DoD on your own.

## Stack defaults

- iOS 26, SwiftUI, Swift.
- Apple Foundation Models for on-device language (`SystemLanguageModel`). If unavailable, manual Brief. Do not add a cloud fallback for Device Imp.
- Convex for DB, auth, realtime, crons, `@convex-dev/agent` (Convoy Imp).
- Sign in with Apple. Session in keychain. Host + extension share via App Group.
- EventKit on-device. Core Location when-in-use only. MapKit with square Chips.

## Convex implementation notes

- All backend code under `convex/`.
- Schema fields and indexes are specified in `docs/ARCHITECTURE.md`. Do not add tables in passing.
- Auth checks: identity from Convex auth. Every document read/write that is not public-by-design must verify the caller is the owner or a Plot participant. Do not trust a client-supplied `userId` without matching identity.
- LLM keys for Convoy Imp live in Convex env (`GMI_API_KEY`), never in the iOS client.

## iOS implementation notes

- Design tokens in `Shared/Design/` from `docs/VISUAL_IDENTITY.md`. No extra colors.
- Device Imp in `Shared/Imp/`. Brief upload is a mutation of structured fields, not a JSON blob of events.
- `ConvexClientWithAuth`, one instance per process.
- Messages extension: smallest UI that can send a Plot and render a StatusSlab. No Imp setup in the extension.

## How the overseer runs implementation

1. Wave is unblocked when its `Blocked by` cards are `done`.
2. Spawn at most one agent per `doing` card; parallelize independent `ready` cards in the same wave.
3. After `review`, overseer (or a reviewer agent) checks DoD + hard fails, then `done` or bounce to `doing` with notes.
4. Doc drift: if code needs a schema/token/flow change, overseer edits the doc **and** the card, then the worker continues.

## When in doubt

Stop and set the card `blocked` with a question. Do not "just pick" a new enum, color, or table.
