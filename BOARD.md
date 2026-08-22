# Board

The only work tracker. Protocol is in `AGENTS.md`. Docs: `docs/GLOSSARY.md`, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/VISUAL_IDENTITY.md`.

## How to use

Statuses: `backlog` | `ready` | `doing` | `blocked` | `review` | `done`

- Agents claim `ready` cards by setting `doing` + `Owner` before coding.
- One `doing` card per agent. Do not edit files owned by another `doing` card.
- Finish → `review` + **Done notes**. Overseer → `done`.
- Stuck → `blocked` and name the blocker.
- Overseer only: add/split cards, change DoD, move `review` → `done`.

## Index

| ID | Title | Status | Owner | Area | Blocked by |
|---|---|---|---|---|---|
| PWF-001 | Agent-ops docs | done | overseer | docs | — |
| PWF-010 | Convex project + schema + indexes | doing | convex-010 | convex | PWF-001 |
| PWF-011 | Convex Auth + Sign in with Apple | backlog | unassigned | convex | PWF-010 |
| PWF-012 | Xcode workspace: host + extension + App Group | doing | ios-012 | ios | PWF-001 |
| PWF-013 | Signal design system (tokens + core components) | doing | ios-013 | ios | — |
| PWF-020 | Imp setup flow | backlog | unassigned | ios | PWF-011, PWF-013 |
| PWF-021 | Device Imp: Foundation Models + EventKit → Brief | backlog | unassigned | ios | PWF-010, PWF-020 |
| PWF-022 | Manual Brief fallback grid | backlog | unassigned | ios | PWF-020 |
| PWF-023 | Imp thread list + transcript view | backlog | unassigned | ios | PWF-013, PWF-042 |
| PWF-030 | Down toggle + presence + TTL cron | backlog | unassigned | convex | PWF-010, PWF-011 |
| PWF-031 | Friends-Down map | backlog | unassigned | ios | PWF-013, PWF-030 |
| PWF-040 | Create/join Plot + participant bind | backlog | unassigned | convex | PWF-011 |
| PWF-041 | Deterministic slot solver | backlog | unassigned | convex | PWF-010 |
| PWF-042 | Convoy Imp + agent thread per Plot | backlog | unassigned | convex | PWF-040, PWF-041 |
| PWF-043 | Lock / cancel + status subscribe | backlog | unassigned | convex | PWF-042 |
| PWF-044 | Host Plots tab + Plot detail | backlog | unassigned | ios | PWF-013, PWF-040, PWF-043 |
| PWF-050 | iMessage compose + send Plot bubble | backlog | unassigned | imessage | PWF-012, PWF-040 |
| PWF-051 | iMessage live layout | backlog | unassigned | imessage | PWF-050, PWF-043 |
| PWF-052 | Bind iMessage participant ↔ user | backlog | unassigned | imessage | PWF-050, PWF-011 |
| PWF-053 | Template layout fallback (no app) | backlog | unassigned | imessage | PWF-050 |

Wave 1 in parallel now: **PWF-010** (convex), **PWF-012** (ios workspace), **PWF-013** (Signal tokens; unblocked by overseer — writes only `Shared/Design/**`, 012 must not touch that tree). Overseer flips PWF-011 → `ready` when 010 is `done`. PWF-041 can start when 010 is `done`.

---

## Cards

### PWF-001 — Agent-ops docs

- Status: done
- Owner: overseer
- Area: docs
- Blocked by: —
- Files: `AGENTS.md`, `BOARD.md`, `README.md`, `docs/GLOSSARY.md`, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/VISUAL_IDENTITY.md`
- DoD: All seven files exist. Glossary, product, architecture, visual identity, agent rules, and this board agree on names, enums, stack, and Wave 1–5 cards.
- Done notes: Initial docs landed 2026-08-22. No application code.

---

### PWF-010 — Convex project + schema + indexes

- Status: doing
- Owner: convex-010
- Area: convex
- Blocked by: PWF-001
- Files: `package.json`, `convex/schema.ts`, `convex/convex.config.ts`, `convex/tsconfig.json`, other empty-or-stub modules as needed to deploy schema
- DoD:
  - `npx convex dev` (or `--once`) deploys a schema matching `docs/ARCHITECTURE.md`: `users`, `briefs`, `plots`, `plotParticipants`, `friendships`, `presence` with the listed indexes.
  - Enums use `v.literal`.
  - No UI. No seed of PII.
  - `npx tsc --noEmit` clean in the convex project.
- Notes: Do not install Auth0. Agent component install may wait for PWF-042 but `convex.config.ts` can already register it if that makes 042 smaller.

---

### PWF-011 — Convex Auth + Sign in with Apple

- Status: backlog
- Owner: unassigned
- Area: convex
- Blocked by: PWF-010
- Files: `convex/auth.ts`, `convex/auth.config.ts`, `convex/http.ts` (if adapter required), `convex/users.ts`, `Shared/Convex/AppleAuthProvider.swift` (coordinate with ios on path; if Xcode project is not up yet, put provider under `Shared/Convex/` anyway)
- DoD:
  - Sign in with Apple yields a Convex Auth session (`ConvexClientWithAuth`).
  - First session creates `users` keyed by `authSubject`. Client never passes identity `userId`.
  - Auth0/Clerk not added.
  - `users.getMe` returns the caller only.
- Notes: Architecture allows an HTTP adapter if Swift cannot talk to Convex Auth Apple directly. Session must still be Convex Auth.

---

### PWF-012 — Xcode workspace: host + extension + App Group

- Status: doing
- Owner: ios-012
- Area: ios
- Blocked by: PWF-001
- Files: `PlottingWithFriends.xcodeproj` (or workspace), `App/`, `MessagesExtension/`, `Shared/`, App Group entitlements, `Dev/Env.swift`, `Prod/Env.swift`
- DoD:
  - iOS 26 SwiftUI host target + Messages extension target.
  - Shared framework/folder visible to both.
  - App Group `group.plottingwithfriends` (adjust if bundle id demands a prefix; document the final id in this card's Done notes).
  - Keychain access group shared.
  - Convex SPM: `https://github.com/get-convex/convex-swift`.
  - Host launches to a placeholder ink slab (not default Hello World template chrome).
  - Extension target compiles (placeholder compose view ok).
- Notes: Visual identity of placeholders must not introduce radius/borders. Full Signal components are PWF-013. Do not write `Shared/Design/**` (ios-013 owns that tree). Prefer `PBXFileSystemSynchronizedRootGroup` for `App/`, `Shared/`, `MessagesExtension/` so 013 files compile when they land.

---

### PWF-013 — Signal design system

- Status: doing
- Owner: ios-013
- Area: ios
- Blocked by: —
- Files: `Shared/Design/**` (`Signal.swift` colors, type, space, `BlockButton`, `StatusSlab`, `FieldSlab`, `TabBar`, `SwitchSlab` as specified). Do not edit `App/`, `MessagesExtension/`, or the xcodeproj.
- DoD:
  - Tokens match `docs/VISUAL_IDENTITY.md` hex and names.
  - Radius 0, no shadow, no material.
  - `#if DEBUG` gallery view lives in `Shared/Design` (e.g. `DebugGallery.swift`) so the host can present it after PWF-012. Wiring the gallery into the host target is not required on this card.
  - Forbidden APIs from the visual doc do not appear in `Shared/Design`.
- Notes: MapChip may live here or with PWF-031; if deferred, note it. Overseer unblocked this to run beside PWF-012; 012 uses disk-synced `Shared/` and must not write `Shared/Design/**`.

---

### PWF-020 — Imp setup flow

- Status: backlog
- Owner: unassigned
- Area: ios
- Blocked by: PWF-011, PWF-013
- Files: `App/` setup views, `users.completeSetup` / `updateImp` usage
- DoD:
  - Gate: Sign in with Apple on an ink slab.
  - Four setup steps from `docs/PRODUCT.md` (persona, vibe tags closed set, calendar permission, first Brief entry point).
  - `setupComplete` gates the root tabs.
  - Copy and geometry follow PRODUCT + VISUAL_IDENTITY.
- Notes: First Brief generation is PWF-021/022; this card can end on a "next" that calls them or a stub rebuild.

---

### PWF-021 — Device Imp: Foundation Models + EventKit → Brief

- Status: backlog
- Owner: unassigned
- Area: ios
- Blocked by: PWF-010, PWF-020
- Files: `Shared/Imp/**`, `briefs.upsert` client, EventKit permission already from setup
- DoD:
  - When `SystemLanguageModel` is available and calendar granted, produces a Brief (busy/free intervals, constraints, vibeTags, `source: "deviceImp"`) and upserts.
  - Event titles not sent unless `shareEventNames`.
  - Attendees/locations never sent.
  - Availability API failure falls through without crashing (manual path is PWF-022).
- Notes: Structured output into the schema fields, not a blob of events.

---

### PWF-022 — Manual Brief fallback grid

- Status: backlog
- Owner: unassigned
- Area: ios
- Blocked by: PWF-020
- Files: `App/` manual grid, `briefs.upsert` with `source: "manual"`
- DoD:
  - Next 7 days × morning/afternoon/evening as tappable slabs (radius 0).
  - Writes free/busy intervals covering those blocks.
  - Used when Foundation Models unavailable or calendar denied.
- Notes: Morning ends 12:00 local, afternoon 17:00, evening 21:00 unless PRODUCT is updated.

---

### PWF-023 — Imp thread list + transcript view

- Status: backlog
- Owner: unassigned
- Area: ios
- Blocked by: PWF-013, PWF-042
- Files: `App/` IMP tab thread list, transcript using `ImpTranscript`, `convoy.listThread` subscribe
- DoD:
  - IMP tab lists Plot threads for the current user.
  - Transcript matches visual spec (no chat bubbles).
  - Humans cannot compose into the thread.
- Notes: Plot detail can share the same transcript component (PWF-044).

---

### PWF-030 — Down toggle + presence + TTL cron

- Status: backlog
- Owner: unassigned
- Area: convex
- Blocked by: PWF-010, PWF-011
- Files: `convex/presence.ts`, `convex/crons.ts`, `convex/friendships.ts` as needed for `listDownFriends`
- DoD:
  - `setDown` upserts one presence row: `geohash` only (no lat/lng fields), `expiresAt = now + 45min`.
  - `setUp` deletes the row.
  - `listDownFriends` returns unexpired presence for friendship edges only.
  - Cron ≥ every 5 minutes purges expired rows.
  - Authz: cannot set another user's presence; cannot list strangers.
- Notes: iOS location encoding is PWF-031; this card may accept a geohash string from the client.

---

### PWF-031 — Friends-Down map

- Status: backlog
- Owner: unassigned
- Area: ios
- Blocked by: PWF-013, PWF-030
- Files: `App/` DOWN tab, MapChip, SwitchSlab, Core Location when-in-use
- DoD:
  - Full-bleed MapKit. Square chips: you `hot`, friends `blue`. No pin views.
  - Top slab toggles Down; lime vs ink per visual spec; TTL visible while on.
  - When-in-use only. Geohash client-side, then `setDown`.
  - Off deletes presence.
  - Empty state copy from PRODUCT. No public users.
- Notes: Decode geohash to a chip coordinate at neighborhood precision (do not animate a "real" trail).

---

### PWF-040 — Create/join Plot + participant bind

- Status: backlog
- Owner: unassigned
- Area: convex
- Blocked by: PWF-011
- Files: `convex/plots.ts`, `convex/plotParticipants.ts`, friendship upsert
- DoD:
  - `createFromApp` and `createFromMessage` as in ARCHITECTURE.
  - `bindMe` binds opaque iMessage id to caller; unique triple; upserts friendships.
  - `listMine` via `plotParticipants.by_user`, not `plots.collect()`.
  - Participants-only `get`.
- Notes: Extension UI is PWF-050; this is API.

---

### PWF-041 — Deterministic slot solver

- Status: backlog
- Owner: unassigned
- Area: convex
- Blocked by: PWF-010
- Files: `convex/solver.ts`
- DoD:
  - Intersects Briefs of `briefed|agreed` participants.
  - Returns top 5 slots of `durationMin` (default 120) in the Plot window.
  - Honors `noMornings` using each user's `timeZone`.
  - No LLM. Empty array if no overlap.
  - Only Plot participants may query.
- Notes: Unit-testable with convex-test if PWF-010 test harness exists; otherwise a documented internal example is acceptable until a test card exists.

---

### PWF-042 — Convoy Imp + agent thread per Plot

- Status: backlog
- Owner: unassigned
- Area: convex
- Blocked by: PWF-040, PWF-041
- Files: `convex/convoy.ts`, `convex/convex.config.ts` agent component, env for model key
- DoD:
  - Creating a Plot opens an `@convex-dev/agent` thread stored on `plots.threadId`.
  - Tools: `getSolverSlots`, `proposeSlot` (must be solver-legal or throw), `agree`, `decline`, `lockPlot`, `suggestActivity`.
  - `tick` scheduled on Brief upsert / bind (debounced).
  - Auto-agree only if slot ⊆ free windows.
  - LLM key in Convex env.
  - `listThread` for participants.
- Notes: Follow the Convex `agent` skill for component install. Do not hand-roll a messages table.

---

### PWF-043 — Lock / cancel + status subscribe

- Status: backlog
- Owner: unassigned
- Area: convex
- Blocked by: PWF-042
- Files: `convex/plots.ts` (lock/cancel), client-facing status fields
- DoD:
  - `lock` only from Convoy tool when all non-declined participants agreed; sets `lockedSlot` + `status: locked`.
  - Creator `cancel` while `plotting`.
  - Queries return enough for StatusSlab + iMessage live layout (status, counts, locked slot).
- Notes: Decline-after-lock is out of v1.

---

### PWF-044 — Host Plots tab + Plot detail

- Status: backlog
- Owner: unassigned
- Area: ios
- Blocked by: PWF-013, PWF-040, PWF-043
- Files: `App/` PLOTS tab, Plot detail, root tabs wired (DOWN/PLOTS/IMP)
- DoD:
  - Plots as StatusSlabs, colors per visual spec, no `List`.
  - Detail: status, participant squares, transcript, AGREE/DECLINE/CANCEL rules from PRODUCT.
  - Deep link `plottingwithfriends://plot/{id}`.
- Notes: DOWN and IMP content may still be placeholders if 031/023 are open.

---

### PWF-050 — iMessage compose + send Plot bubble

- Status: backlog
- Owner: unassigned
- Area: imessage
- Blocked by: PWF-012, PWF-040
- Files: `MessagesExtension/**`, `MSMessage` insert, `createFromMessage`
- DoD:
  - Signed-in compose: prompt FieldSlab + `PLOT` BlockButton.
  - Inserts `MSMessage` with `plottingwithfriends://plot/{id}` and an `MSSession`.
  - Creates Plot + invited remote participants.
  - Unauthenticated: Sign in with Apple using shared session.
  - Visual: Signal, not default sticker chrome.
- Notes: Live layout is PWF-051; a template layout is acceptable until then.

---

### PWF-051 — iMessage live layout

- Status: backlog
- Owner: unassigned
- Area: imessage
- Blocked by: PWF-050, PWF-043
- Files: `MessagesExtension/` `MSMessageLiveLayout` view
- DoD:
  - Live view is a StatusSlab subscribed to Plot status (plotting/locked/cancelled, counts, locked time).
  - Same colors as host Plot detail.
  - Tap expanded offers `OPEN IN APP`.
- Notes: Requires installed extension. Fallback is PWF-053.

---

### PWF-052 — Bind iMessage participant ↔ user

- Status: backlog
- Owner: unassigned
- Area: imessage
- Blocked by: PWF-050, PWF-011
- Files: extension + `plotParticipants.bindMe` call site (host deep link too)
- DoD:
  - Opening the bubble as a signed-in user binds `conversationKey + imessageParticipantId` to `userId`.
  - Friendships upsert.
  - Unbound squares in Plot detail become bound after this (once PWF-044 exists).
- Notes: Coordinate with PWF-040 API; this card is the client path.

---

### PWF-053 — Template layout fallback (no app)

- Status: backlog
- Owner: unassigned
- Area: imessage
- Blocked by: PWF-050
- Files: template image asset(s), `MSMessageTemplateLayout` configuration
- DoD:
  - Recipients without the extension see a Signal slab image + caption `PLOTTING` + prompt subcaption.
  - No cartoon sticker. No rounded marketing illustration that contradicts visual identity.
- Notes: Snapshot or static asset of a StatusSlab.

---

## Done log

| When | ID | Note |
|---|---|---|
| 2026-08-22 | PWF-001 | Agent-ops documentation set |
