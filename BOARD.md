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
| PWF-010 | Convex project + schema + indexes | done | convex-010 | convex | PWF-001 |
| PWF-011 | Convex Auth + Sign in with Apple | done | convex-011 | convex | PWF-010 |
| PWF-012 | Xcode workspace: host + extension + App Group | done | ios-012 | ios | PWF-001 |
| PWF-013 | Signal design system (tokens + core components) | done | ios-013 | ios | — |
| PWF-020 | Imp setup flow | done | ios-020 | ios | PWF-011, PWF-013 |
| PWF-021 | Device Imp: Foundation Models + EventKit → Brief | done | ios-021 | ios | PWF-010, PWF-020 |
| PWF-022 | Manual Brief fallback grid | done | ios-022 | ios | PWF-020 |
| PWF-023 | Imp thread list + transcript view | done | ios-023 | ios | PWF-013, PWF-042 |
| PWF-030 | Down toggle + presence + TTL cron | done | convex-030 | convex | PWF-010, PWF-011 |
| PWF-031 | Friends-Down map | done | ios-031 | ios | PWF-013, PWF-030 |
| PWF-040 | Create/join Plot + participant bind | done | convex-040 | convex | PWF-011 |
| PWF-041 | Deterministic slot solver | done | convex-041 | convex | PWF-010 |
| PWF-042 | Convoy Imp + agent thread per Plot | done | convex-042 | convex | PWF-040, PWF-041 |
| PWF-043 | Lock / cancel + status subscribe | done | convex-043 | convex | PWF-042 |
| PWF-044 | Host Plots tab + Plot detail | done | ios-044 | ios | PWF-013, PWF-040, PWF-043 |
| PWF-050 | iMessage compose + send Plot bubble | done | imessage-050 | imessage | PWF-012, PWF-040 |
| PWF-051 | iMessage live layout | done | imessage-051 | imessage | PWF-050, PWF-043 |
| PWF-052 | Bind iMessage participant ↔ user | done | imessage-052 | imessage | PWF-050, PWF-011 |
| PWF-053 | Template layout fallback (no app) | done | imessage-053 | imessage | PWF-050 |
| PWF-054 | Convoy LLM via GMI Cloud | done | overseer | convex | PWF-042 |
| PWF-060 | Fix Apple → Convex Auth login | done | ios-060 | ios | — |
| PWF-070 | UX pass docs (bubble, Down, Plots, Imp, standing) | done | overseer | docs | — |
| PWF-071 | iMessage bubble inset + status drawer | review | imessage-071 | imessage | PWF-070 |
| PWF-072 | Down copy + center on you | review | ios-072 | ios | PWF-070 |
| PWF-073 | Plots history + CANCEL PLOT | review | ios-073 | ios | PWF-070 |
| PWF-074 | Imp settings blocks + standing busy | review | ios-074 | ios | PWF-070 |
| PWF-075 | Swipe-left dismiss old Plots | review | overseer | ios | — |
| PWF-076 | iMessage plan payload + drawer + compose header | review | imessage-076 | imessage | PWF-071 |
| PWF-077 | iMessage bubble paints without Convex | review | imessage-077 | imessage | PWF-076 |
| PWF-080 | Test-pass docs (standing, plots, place) | done | overseer | docs | — |
| PWF-081 | Standing persist + Plots UX | review | ios-081 | ios | PWF-080 |
| PWF-082 | Apple name + square photo docs | done | overseer | docs | — |
| PWF-083 | Display name + optional square photo | review | ios-083 | ios | PWF-082 |
| PWF-084 | Tab bar to screen edge docs | done | overseer | docs | — |
| PWF-085 | Tab bar fill to screen bottom | review | ios-085 | ios | PWF-084 |
| PWF-086 | Tab label center + Plot swipe | review | ios-086 | ios | PWF-085 |
| PWF-087 | iMessage bubble center type + app icon | review | imessage-087 | imessage | PWF-077 |
| PWF-088 | Tab bar fixed height | review | ios-088 | ios | PWF-086 |
| PWF-090 | Dev seed: Plot + Imp thread + Down friends | review | convex-090 | convex | — |
| PWF-091 | Plots tab title below status bar | review | ios-091 | ios | — |
| PWF-092 | Full Plot prompt, not 24-char slice | review | ios-092 | ios | — |
| PWF-093 | Plots tab ink + title like IMP | review | ios-093 | ios | — |

v1 cards **done**. UX pass PWF-070 is done; PWF-071–077 and PWF-081 are in **review**. PWF-087 is iMessage bubble type centering + lime-on-ink `plot` icon. PWF-090 seeds fictional friends onto cloud **dev** for a one-phone demo. PWF-092 is the Plot prompt (stop the 24-character title slice). Remaining human setup: Sign in with Apple team. SHARE EVENT NAMES toggle still not added. Rebuild the phone app (and the Messages extension) to pick up these UX changes.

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

- Status: done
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
- Done notes: Schema-only backend landed: six tables, listed indexes, `v.literal` enums. `npx convex dev --once` on anonymous local `http://127.0.0.1:3212`. `tsc --noEmit` clean. No Auth0/Clerk/`@convex-dev/agent`, no functions. Cloud project still needs `npx convex login`.

---

### PWF-011 — Convex Auth + Sign in with Apple

- Status: done
- Owner: convex-011
- Area: convex
- Blocked by: PWF-010
- Files: `convex/auth.ts`, `convex/auth.config.ts`, `convex/http.ts` (if adapter required), `convex/users.ts`, `convex/convex.config.ts` (auth component only), `convex/schema.ts` **only** to merge `authTables` + optional Convex Auth user fields as documented in ARCHITECTURE (do not drop product fields or indexes), `Shared/Convex/AppleAuthProvider.swift`, Sign in with Apple entitlement on existing host/extension entitlements / `project.yml` if required for the capability. Do not edit `convex/solver.ts`.
- DoD:
  - Sign in with Apple yields a Convex Auth session (`ConvexClientWithAuth`).
  - First session creates `users` keyed by `authSubject`. Client never passes identity `userId`.
  - Auth0/Clerk not added.
  - `users.getMe` returns the caller only.
- Notes: Architecture allows an HTTP adapter if Swift cannot talk to Convex Auth Apple directly. Session must still be Convex Auth.
- Done notes: ConvexCredentials `apple` verifies Apple identity JWT (iss/aud/JWKS) then `createAccount`. `AppleAuthProvider` + keychain App Group. `users.getMe` via `getAuthUserId`. Schema merged `authTables` without dropping product fields. Auth0/Clerk not added. Live Sign in with Apple round-trip not verified (no Apple team / xcodebuild CLT). **Callers must use `getAuthUserId`, not `identity.subject` as `authSubject`** (subject is `userId|sessionId`).

---

### PWF-012 — Xcode workspace: host + extension + App Group

- Status: done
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
- Done notes: Host `com.plottingwithfriends.app` + Messages extension `com.plottingwithfriends.app.MessagesExtension`, iOS 26, XcodeGen `project.yml`. App Group `group.plottingwithfriends`. Keychain `$(AppIdentifierPrefix)plottingwithfriends` (sim: `KW38PQP7BK.plottingwithfriends`). Convex SPM 0.8.1. Disk-synced `Shared/`. Both schemes **BUILD SUCCEEDED** (Xcode 27 beta, iPhone 17 Pro / iOS 27 sim). No DEVELOPMENT_TEAM. Placeholder ink slab. Did not write `Shared/Design/**`.

---

### PWF-013 — Signal design system

- Status: done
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
- Done notes: Tokens + BlockButton, StatusSlab, FieldSlab, TabBar, SwitchSlab, ImpTranscript, MapChip (no MapKit), DebugGallery `#if DEBUG`. Hex/names match VISUAL_IDENTITY. Grep clean for forbidden APIs. Did not wire gallery into host.

---

### PWF-020 — Imp setup flow

- Status: done
- Owner: ios-020
- Area: ios
- Blocked by: PWF-011, PWF-013
- Files: `App/` setup views and root gate wiring, `convex/users.ts` only to add `completeSetup` / `updateImp` (do not rewrite auth/`getMe`). Do not edit `Shared/Design/**`, `convex/plots.ts`, `convex/presence.ts`.
- DoD:
  - Gate: Sign in with Apple on an ink slab.
  - Four setup steps from `docs/PRODUCT.md` (persona, vibe tags closed set, calendar permission, first Brief entry point).
  - `setupComplete` gates the root tabs.
  - Copy and geometry follow PRODUCT + VISUAL_IDENTITY.
- Notes: First Brief generation is PWF-021/022; this card can end on a "next" that calls them or a stub rebuild.
- Done notes: Gate SIGN IN (Apple) + four setup slabs + TabBar root. `completeSetup` / `updateImp` via `getAuthUserId`. Brief step is a stub. Host **BUILD SUCCEEDED**. DEBUG triple-tap DebugGallery.

---

### PWF-021 — Device Imp: Foundation Models + EventKit → Brief

- Status: done
- Owner: ios-021
- Area: ios
- Blocked by: PWF-010, PWF-020
- Files: `Shared/Imp/**`, `convex/briefs.ts`, Brief client, `App/ImpSetupFlow.swift` brief step only. Do not write `App/ManualBriefGrid.swift` (ios-022). Do not edit Down tab / `MessagesExtension` / `convex/convoy.ts`.
- DoD:
  - When `SystemLanguageModel` is available and calendar granted, produces a Brief (busy/free intervals, constraints, vibeTags, `source: "deviceImp"`) and upserts.
  - Event titles not sent unless `shareEventNames`.
  - Attendees/locations never sent.
  - Availability API failure falls through without crashing (manual path is PWF-022).
- Notes: Structured output into the schema fields, not a blob of events.
- Done notes: Device Imp + `briefs.upsert`. Titles off unless shareEventNames. Attendees/locations never sent. Falls through to ManualBriefGrid. Host build succeeded.

---

### PWF-022 — Manual Brief fallback grid

- Status: done
- Owner: ios-022
- Area: ios
- Blocked by: PWF-020
- Files: `App/ManualBriefGrid.swift` only (plus a tiny client call to `briefs:upsert` if 021 has not landed a wrapper — prefer `Shared/Convex` briefs helper if present). Do not edit `Shared/Imp/**`, `convex/briefs.ts`, `RootTabsView.swift`, `MessagesExtension`.
- DoD:
  - Next 7 days × morning/afternoon/evening as tappable slabs (radius 0).
  - Writes free/busy intervals covering those blocks.
  - Used when Foundation Models unavailable or calendar denied.
- Notes: Morning ends 12:00 local, afternoon 17:00, evening 21:00 unless PRODUCT is updated.
- Done notes: `App/ManualBriefGrid.swift` 7×3 slabs, tapped=free, upsert `source: "manual"`. Host build succeeded.

---

### PWF-023 — Imp thread list + transcript view

- Status: done
- Owner: ios-023
- Area: ios
- Blocked by: PWF-013, PWF-042
- Files: `App/ImpTabView.swift` (new) and IMP branch of `App/RootTabsView.swift` only. Do not edit Down tab, setup, MessagesExtension, or convex/.
- DoD:
  - IMP tab lists Plot threads for the current user.
  - Transcript matches visual spec (no chat bubbles).
  - Humans cannot compose into the thread.
- Notes: Plot detail can share the same transcript component (PWF-044).
- Done notes: ImpTabView persona/vibes, thread slabs, ImpTranscript, REBUILD BRIEF. SHARE EVENT NAMES skipped (updateImp has no flag). Host build succeeded.

---

### PWF-030 — Down toggle + presence + TTL cron

- Status: done
- Owner: convex-030
- Area: convex
- Blocked by: PWF-010, PWF-011
- Files: `convex/presence.ts`, `convex/crons.ts`. Do **not** edit `convex/friendships.ts` (PWF-040). `listDownFriends` may query friendship indexes from `presence.ts`. Do not edit `convex/users.ts`, `convex/plots.ts`, `convex/solver.ts`.
- Done notes: `setDown`/`setUp`/`listDownFriends` + 5‑min purge cron. Geohash only. Authz via `getAuthUserId`. 8 tests. No friendships.ts edits.
- DoD:
  - `setDown` upserts one presence row: `geohash` only (no lat/lng fields), `expiresAt = now + 45min`.
  - `setUp` deletes the row.
  - `listDownFriends` returns unexpired presence for friendship edges only.
  - Cron ≥ every 5 minutes purges expired rows.
  - Authz: cannot set another user's presence; cannot list strangers.
- Notes: iOS location encoding is PWF-031; this card may accept a geohash string from the client.

---

### PWF-031 — Friends-Down map

- Status: done
- Owner: ios-031
- Area: ios
- Blocked by: PWF-013, PWF-030
- Files: `App/DownTabView.swift` (new) and the DOWN branch of `App/RootTabsView.swift` only. Do not edit Imp setup, ManualBriefGrid, MessagesExtension, or convex/.
- DoD:
  - Full-bleed MapKit. Square chips: you `hot`, friends `blue`. No pin views.
  - Top slab toggles Down; lime vs ink per visual spec; TTL visible while on.
  - When-in-use only. Geohash client-side, then `setDown`.
  - Off deletes presence.
  - Empty state copy from PRODUCT. No public users.
- Notes: Decode geohash to a chip coordinate at neighborhood precision (do not animate a "real" trail).
- Done notes: Full-bleed MapKit, MapChip hot/blue, SwitchSlab TTL, geohash length 6, when-in-use only. No location → DOWN · NO LOCATION without setDown. Build succeeded.

---

### PWF-040 — Create/join Plot + participant bind

- Status: done
- Owner: convex-040
- Area: convex
- Blocked by: PWF-011
- Files: `convex/plots.ts`, `convex/plotParticipants.ts`, `convex/friendships.ts` (internal upsert + `listMine` if needed). Do not edit `convex/presence.ts`, `convex/crons.ts`, `convex/solver.ts`, `convex/users.ts` except you may import `getMe` patterns — prefer `getAuthUserId` locally.
- Done notes: createFromApp/createFromMessage, bindMe, listMine, get, friendships upsert. 15 tests. No collect on plots. No convoy thread.
- DoD:
  - `createFromApp` and `createFromMessage` as in ARCHITECTURE.
  - `bindMe` binds opaque iMessage id to caller; unique triple; upserts friendships.
  - `listMine` via `plotParticipants.by_user`, not `plots.collect()`.
  - Participants-only `get`.
- Notes: Extension UI is PWF-050; this is API.

---

### PWF-041 — Deterministic slot solver

- Status: done
- Owner: convex-041
- Area: convex
- Blocked by: PWF-010
- Files: `convex/solver.ts`, `convex/solver.test.ts`. Do not edit `convex/schema.ts`, `convex/auth.ts`, `convex/auth.config.ts`, `convex/http.ts`, `convex/users.ts`, or `convex/convex.config.ts`.
- DoD:
  - Intersects Briefs of `briefed|agreed` participants.
  - Returns top 5 slots of `durationMin` (default 120) in the Plot window.
  - Honors `noMornings` using each user's `timeZone`.
  - No LLM. Empty array if no overlap.
  - Only Plot participants may query.
- Notes: `convex-test` + vitest are already in package.json. Write `convex/solver.test.ts`. Do not npm-install (parallel PWF-011 owns remaining convex.config/auth package churn).
- Done notes: `slotsForPlot` + 9 tests. Caller via `getAuthUserId` (subject `userId|sessionId`). No LLM.

---

### PWF-042 — Convoy Imp + agent thread per Plot

- Status: done
- Owner: convex-042
- Area: convex
- Blocked by: PWF-040, PWF-041
- Files: `convex/convoy.ts`, `convex/convex.config.ts` (register agent), package.json for `@convex-dev/agent` only. May add a tick schedule call onto existing `briefs.upsert` / `bindMe` **without rewriting those modules**. Do not rewrite solver or presence. Do not edit iOS.
- DoD:
  - Creating a Plot opens an `@convex-dev/agent` thread stored on `plots.threadId`.
  - Tools: `getSolverSlots`, `proposeSlot` (must be solver-legal or throw), `agree`, `decline`, `lockPlot`, `suggestActivity`.
  - `tick` scheduled on Brief upsert / bind (debounced).
  - Auto-agree only if slot ⊆ free windows.
  - LLM key in Convex env.
  - `listThread` for participants.
- Notes: Follow the Convex `agent` skill for component install. Do not hand-roll a messages table.
- Done notes: `@convex-dev/agent` thread per Plot, tools including solver-gated proposeSlot, tick debounce 5s, `listThread`. LLM via `OPENAI_API_KEY` (not set locally; tick still runs solver). 44 tests. No live OpenAI loop.

---

### PWF-043 — Lock / cancel + status subscribe

- Status: done
- Owner: convex-043
- Area: convex
- Blocked by: PWF-042
- Files: `convex/plots.ts` lock/cancel + status fields only. Do not rewrite create/bind. Do not edit convoy tools except to call lock. Do not edit iOS.
- DoD:
  - `lock` only from Convoy tool when all non-declined participants agreed; sets `lockedSlot` + `status: locked`.
  - Creator `cancel` while `plotting`.
  - Queries return enough for StatusSlab + iMessage live layout (status, counts, locked slot).
- Notes: Decline-after-lock is out of v1.
- Done notes: `internal.plots.lock` is SoT; convoy.lockPlot wraps it. Creator `cancel` while plotting. get/listMine already return status, counts, lockedSlot. 51 tests.

---

### PWF-044 — Host Plots tab + Plot detail

- Status: done
- Owner: ios-044
- Area: ios
- Blocked by: PWF-013, PWF-040, PWF-043
- Files: `App/PlotsTabView.swift`, Plot detail, PLOTS branch of `App/RootTabsView.swift`. May consume `SessionController.pendingPlotId`. Do not rewrite Down/IMP tabs or MessagesExtension.
- DoD:
  - Plots as StatusSlabs, colors per visual spec, no `List`.
  - Detail: status, participant squares, transcript, AGREE/DECLINE/CANCEL rules from PRODUCT.
  - Deep link `plottingwithfriends://plot/{id}`.
- Notes: DOWN and IMP content may still be placeholders if 031/023 are open.
- Done notes: Plots StatusSlab stack + Plot detail (participants, ImpTranscript, AGREE/DECLINE/CANCEL/SHARE). `setRsvp` + `listForPlot`. Deep link opens PLOTS detail. Host build succeeded.

---

### PWF-050 — iMessage compose + send Plot bubble

- Status: done
- Owner: imessage-050
- Area: imessage
- Blocked by: PWF-012, PWF-040
- Files: `MessagesExtension/**` only (compose + send). Do not edit `App/` host setup, Down tab, `Shared/Imp`, or `convex/`. May use `Shared/Design` and `Shared/Convex`.
- DoD:
  - Signed-in compose: prompt FieldSlab + `PLOT` BlockButton.
  - Inserts `MSMessage` with `plottingwithfriends://plot/{id}` and an `MSSession`.
  - Creates Plot + invited remote participants.
  - Unauthenticated: Sign in with Apple using shared session.
  - Visual: Signal, not default sticker chrome.
- Notes: Live layout is PWF-051; a template layout is acceptable until then.
- Done notes: Compose FieldSlab + PLOT, createFromMessage, MSSession URL `plottingwithfriends://plot/{id}`. conversationKey = sorted participant UUIDs. Template slab caption PLOTTING. Extension build succeeded.

---

### PWF-051 — iMessage live layout

- Status: done
- Owner: imessage-051
- Area: imessage
- Blocked by: PWF-050, PWF-043
- Files: `MessagesExtension/` live layout view + `PlotBubble.swift` live vs template switch. Do not restyle compose or replace the 053 asset.
- DoD:
  - Live view is a StatusSlab subscribed to Plot status (plotting/locked/cancelled, counts, locked time).
  - Same colors as host Plot detail.
  - Tap expanded offers `OPEN IN APP`.
- Notes: Requires installed extension. Fallback is PWF-053.
- Done notes: `MSMessageLiveLayout` StatusSlab subscribed to `plots.get`. Expanded `OPEN IN APP`. Template fallback kept. Extension build succeeded.

---

### PWF-052 — Bind iMessage participant ↔ user

- Status: done
- Owner: imessage-052
- Area: imessage
- Blocked by: PWF-050, PWF-011
- Files: bind call site in `MessagesExtension/MessagesViewController.swift` (willBecomeActive / selected message) and host URL handling in `App/PlottingWithFriendsApp.swift` + a small `Shared/Convex` bind helper if needed. Do not restyle compose. Do not replace template assets (053).
- DoD:
  - Opening the bubble as a signed-in user binds `conversationKey + imessageParticipantId` to `userId`.
  - Friendships upsert.
  - Unbound squares in Plot detail become bound after this (once PWF-044 exists).
- Notes: Coordinate with PWF-040 API; this card is the client path.
- Done notes: bindMe from extension willBecomeActive/didSelect; host URL scheme `plottingwithfriends`. Bind is extension-primary. Host+extension build succeeded.

---

### PWF-053 — Template layout fallback (no app)

- Status: done
- Owner: imessage-053
- Area: imessage
- Blocked by: PWF-050
- Files: template image asset(s) and `MessagesExtension/PlotBubble.swift` template layout only. Do not change compose send/auth or bindMe.
- DoD:
  - Recipients without the extension see a Signal slab image + caption `PLOTTING` + prompt subcaption.
  - No cartoon sticker. No rounded marketing illustration that contradicts visual identity.
- Notes: Snapshot or static asset of a StatusSlab.
- Done notes: 900×900 hot Signal `PlottingSlab` asset, caption PLOTTING, subcaption prompt. Extension build succeeded.

---

### PWF-054 — Convoy LLM via GMI Cloud

- Status: done
- Owner: overseer
- Area: convex
- Blocked by: PWF-042
- Files: `convex/convoyTick.ts`, `docs/ARCHITECTURE.md`, `README.md`
- DoD:
  - Convoy tick calls GMI Cloud OpenAI-compatible chat completions (`https://api.gmi-serving.com/v1`).
  - Key is Convex env `GMI_API_KEY`, never iOS.
  - Default model `openai/gpt-5.6-luna` (override `GMI_MODEL`). No gpt-4o-mini.
  - Tick still skips model steps if the key is unset (solver feed unchanged).
  - No OpenAI-direct URL or `OPENAI_API_KEY`.
- Notes: Device Imp stays on-device. Solver still picks times.
- Done notes: Tick calls `https://api.gmi-serving.com/v1/chat/completions` with Convex env `GMI_API_KEY`. Default model `openai/gpt-5.6-luna` (`GMI_MODEL` override). No gpt-4o-mini. Skips model steps if key unset. 9 convoy tests still pass. Key not set on this machine.

---

### PWF-060 — Fix Apple → Convex Auth login

- Status: done
- Owner: ios-060
- Area: ios
- Blocked by: —
- Files: `Shared/Convex/AppleAuthProvider.swift`, `App/SessionController.swift`, `MessagesExtension/ComposeSession.swift`, `App/Info.plist`, `MessagesExtension/Info.plist`, `Dev/Env.swift`, `Prod/Env.swift`
- DoD:
  - Sign in with Apple identity token is exchanged via HTTP `auth:signIn` (no second ConvexMobile WebSocket client).
  - Cached refresh uses the same HTTP path.
  - Host and extension allow local HTTP to the Convex backend (`NSAllowsLocalNetworking`).
  - Empty keychain (`notSignedIn`) still lands on the gate; it is not a hard failure.
  - Debug URL is reachable from a physical device (Convex cloud, not `127.0.0.1`).
- Notes: Architecture already allows an HTTP adapter when Swift cannot speak Convex Auth over the mobile WebSocket. Do not add Auth0/Clerk. Do not change schema.
- Done notes: HTTP `auth:signIn` adapter as before. Debug now uses `https://grandiose-partridge-185.convex.cloud` (cloud dev); Prod uses `https://resolute-sheep-222.convex.cloud`. CLI selected `dev` and pushed functions. Copied JWT_PRIVATE_KEY / JWKS / GMI_API_KEY from local; SITE_URL is the cloud `.convex.site`. Dummy HTTP `auth:signIn` reaches cloud (JWS invalid on a bad token, as expected). Rebuild the phone app so the new URL is in the binary. `notSignedIn` dump on cold launch is still expected.

---

### PWF-070 — UX pass docs (bubble, Down, Plots, Imp, standing)

- Status: done
- Owner: overseer
- Area: docs
- Blocked by: —
- Files: `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/VISUAL_IDENTITY.md`, `docs/GLOSSARY.md`, `BOARD.md`, `README.md`
- DoD:
  - Product copy: Down `TAP IF YOU'RE DOWN`; Plot detail `BACK` vs `CANCEL PLOT`; Imp has no thread list; Plots owns history; iMessage tap opens a status drawer; standing blocks defined.
  - Architecture: `users.standingBusy`; solver subtracts it; Brief upsert unions it.
  - Visual: `bubbleIcon` token; SwitchSlab off payload; PlotBubble icon-safe inset.
- Done notes: Docs updated 2026-08-22. Standing block in glossary. SHARE EVENT NAMES still not wired.

---

### PWF-071 — iMessage bubble inset + status drawer

- Status: review
- Owner: imessage-071
- Area: imessage
- Blocked by: PWF-070
- Files: `MessagesExtension/PlotBubble.swift`, `MessagesExtension/PlotLiveView.swift`, `MessagesExtension/MessagesViewController.swift`, `MessagesExtension/Assets.xcassets/PlottingSlab.imageset/**`, `Shared/Design/StatusSlab.swift`, `Shared/Design/Signal.swift` (`bubbleIcon` only)
- DoD:
  - Transcript live StatusSlab insets type past the app-icon overlay.
  - Fill / status word encode plotting, locked, cancelled.
  - Tap expands a status drawer (status, counts, proposed or locked time, `OPEN IN APP`).
  - Template image has no top-leading type. Caption remains a status word.
- Notes: Do not add RSVP in the extension. Do not restyle compose.
- Done notes: Transcript StatusSlab type starts at `bubbleIcon` 40pt so the iMessage app icon does not cover `PLOTTING`. Fill/status word stay plotting hot, locked lime, cancelled ink. Tap expands an ink status drawer + `OPEN IN APP`. Blank-bubble regression: transcript now forces live chrome in `contentSizeThatFits` (was snapshotting ink compose, which reads as empty on dark Messages), hosting controller ignores safe area, compose loading shows `PLOT` not `Color.clear`, template draws `PLOTTING` below the icon zone. Extension **BUILD SUCCEEDED**.

---

### PWF-072 — Down copy + center on you

- Status: review
- Owner: ios-072
- Area: ios
- Blocked by: PWF-070
- Files: `Shared/Design/SwitchSlab.swift`, `App/DownTabView.swift`, `Shared/Design/DebugGallery.swift` (SwitchSlab specimen only)
- DoD:
  - Off slab payload `TAP IF YOU'RE DOWN` in `displayL`. On remains `YOU ARE DOWN` + TTL.
  - Map camera centers on the user's location when when-in-use is granted, even if not Down.
  - Exact coordinates are not persisted or sent unless Down (geohash only, existing path).
- Notes: Do not request always. Do not add a location-history table.
- Done notes: Off slab payload is `TAP IF YOU'RE DOWN` in `displayL`; on remains `YOU ARE DOWN` plus visible TTL, with status word `DOWN` or `DOWN · NO LOCATION`. Map camera centers on an in-memory when-in-use one-shot even when not Down; friend chips no longer steal the initial camera. Exact coordinates are never persisted or sent — geohash `setDown` is still the only presence path. No always permission. Host **BUILD SUCCEEDED**.

---

### PWF-073 — Plots history + CANCEL PLOT

- Status: review
- Owner: ios-073
- Area: ios
- Blocked by: PWF-070
- Files: `App/PlotsTabView.swift`, `App/PlotDetailView.swift`
- DoD:
  - Plot detail header is `BACK` only. Creator `CANCEL PLOT` is a bottom action while `plotting`.
  - Plots tab lists open Plots first; cancelled under `HISTORY`.
  - Threads are not listed on IMP (074 removes them).
- Notes: Do not rewrite Down or the extension.
- Done notes: Header is BACK only; creator CANCEL PLOT (hot) is a bottom action while plotting, never a header twin of BACK. Plots tab lists plotting/locked first; cancelled sit under a HISTORY section label, newest first in each group. AGREE/DECLINE stay a 0-gap pair; CANCEL PLOT is separated by gutter. Thread remains on Plot detail. Host BUILD SUCCEEDED.

---

### PWF-074 — Imp settings blocks + standing busy

- Status: review
- Owner: ios-074
- Area: ios
- Blocked by: PWF-070
- Files: `convex/schema.ts`, `convex/users.ts`, `convex/briefs.ts`, `convex/solver.ts`, `convex/standing.ts` (new), standing/solver/briefs tests, `Shared/Convex/UsersAPI.swift`, `App/SessionController.swift`, `App/ImpTabView.swift`
- DoD:
  - `users.standingBusy` optional; `updateImp` can set it; max 8 blocks; days 0–6; startMin/endMin as in ARCHITECTURE.
  - Brief upsert unions standing into busy and subtracts from free.
  - Solver subtracts standing busy even if the Brief was not rebuilt.
  - IMP tab: persona / vibe / calendar / standing as separate labeled groups. No thread list.
  - Standing editor: day chips + start/end hours + add/remove. Example shape: weekdays 5P–12A.
- Notes: SHARE EVENT NAMES still not required. Do not add a new table.
- Done notes: `users.standingBusy` + `updateImp` (max 8, days 0–6, wrap past midnight). Brief upsert unions standing into busy and cuts it from free; the solver subtracts standing even if the Brief was not rebuilt, including overnight wrap that spills into the window. IMP is PERSONA / VIBE / CALENDAR / STANDING with a day-chip + hour editor defaulting to weekdays 5P–12A; thread list is gone (Plots owns history). Standing row is a Grid: paper label + ink REMOVE share one height (REMOVE was shorter than the label). Day chips are one row (`M T W TH F S SU`). 62 tests pass; host build succeeded. SHARE EVENT NAMES still not added. No new table.

---

### PWF-075 — Swipe-left dismiss old Plots

- Status: review
- Owner: overseer
- Area: ios
- Blocked by: —
- Files: `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/VISUAL_IDENTITY.md`, `convex/schema.ts`, `convex/plots.ts`, `convex/plots.test.ts`, `App/PlotsTabView.swift`
- DoD:
  - Swipe left on locked or cancelled StatusSlabs reveals a hot `DELETE` (not List `swipeActions`).
  - `plots.dismissMine` sets this participant's `dismissedAt`; `listMine` skips those rows.
  - Plotting slabs do not swipe. Does not destroy the Plot, Thread, or other participants.
  - Motion 120ms easeOut. Radius 0.
- Notes: Hide-from-my-list, not hard delete. Do not add a new table.
- Done notes: Swipe left on locked/cancelled reveals hot DELETE (custom offset, not List). Full swipe or tap DELETE calls `plots.dismissMine` (per-user `dismissedAt`); listMine skips it. Plotting does not swipe. Plot/Thread/other lists stay. 18 plots tests pass. Host BUILD SUCCEEDED.

---

### PWF-076 — iMessage plan payload + drawer + compose header

- Status: review
- Owner: imessage-076
- Area: imessage
- Blocked by: PWF-071
- Files: `docs/PRODUCT.md`, `docs/VISUAL_IDENTITY.md`, `docs/ARCHITECTURE.md`, `BOARD.md`, `MessagesExtension/MessagesViewController.swift`, `MessagesExtension/ComposeView.swift`, `MessagesExtension/PlotLiveView.swift`, `MessagesExtension/PlotBubble.swift`
- DoD:
  - Live StatusSlab payload is the plan: locked time, else proposed time, else the prompt. Never a generic `plot` fallback.
  - Tapping a Plot bubble (compact or expanded) is the status drawer, not compose. Compose only when no Plot message is selected.
  - Expanded compose has label `PLOT` + `one sentence. imps pick a time.` above the FieldSlab; the field is not under iMessage chrome.
  - No RSVP in the extension.
- Notes: Follow-up to PWF-071. Do not restyle host Plots/Imp. Do not add RSVP.
- Done notes: Live payload is locked time, else proposed time, else the prompt (seeded from the message subcaption while `plots.get` loads). Removed the generic `plot` fallback. Compact/expanded with a selected Plot message is the status drawer (counts, prompt if the payload is a time, `OPEN IN APP`); compose only when no Plot is selected. Expanded compose has `PLOT` + `one sentence. imps pick a time.` above the FieldSlab; non-transcript presentation uses the iMessage safe area so type is not under the grabber. No RSVP. Extension **BUILD SUCCEEDED** (Xcode 27 beta, iPhone 17 Pro sim). Rebuild the Messages extension on the phone to pick this up.

---

### PWF-077 — iMessage bubble paints without Convex

- Status: review
- Owner: imessage-077
- Area: imessage
- Blocked by: PWF-076
- Files: `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `BOARD.md`, `Shared/Convex/PlotParticipants.swift`, `MessagesExtension/PlotBubble.swift`, `MessagesExtension/MessagesViewController.swift`, `MessagesExtension/PlotLiveView.swift`, `MessagesExtension/PlotTranscriptSlabView.swift`
- DoD:
  - Transcript live bubble first paint is a Signal slab (hot `PLOTTING` + prompt) from the message URL/template. It does not wait for Convex.
  - Never snapshot ink compose into the transcript (ink on dark Messages reads as empty).
  - Optional URL query `prompt` carries the plan. `plots.get` may upgrade counts/time later.
  - No RSVP. No new tables. Do not edit ComposeView/ComposeSession (ios-081).
- Notes: Blank bubble is a snapshot race, not a missing Plot. Convex subscribe is an upgrade, not the first paint.
- Done notes: First paint is Core Graphics (not UILabels) so the snapshot includes type. Prompt is written to the App Group at send time because `selectedMessage` is often nil in `contentSizeThatFits`. Status word is vertically centered with the 40pt app-icon band; prompt draws under it. Bubble height is the icon band when there is no prompt, `blockH2` when there is. Extension **BUILD SUCCEEDED**. Rebuild and send a **new** Plot.

---

### PWF-080 — Test-pass docs (standing, plots, place)

- Status: done
- Owner: overseer
- Area: docs
- Blocked by: —
- Files: `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/GLOSSARY.md`, `BOARD.md`
- DoD:
  - Standing copy is type on ink; paper slabs are saved blocks and controls only.
  - Plots tab has displayL `PLOTS`. Plot detail: `WHERE` place text, `PEOPLE` + `?` explanation, creator never sees `DECLINE`.
  - `plots.place` optional string (max 80, not coordinates). `setPlace` + create optional place.
- Done notes: Docs updated 2026-08-22 from device testing. Place is text, not GPS.

---

### PWF-081 — Standing persist + Plots UX

- Status: review
- Owner: ios-081
- Area: ios
- Blocked by: PWF-080
- Files: `convex/schema.ts`, `convex/plots.ts`, `convex/plots.test.ts`, `App/ImpTabView.swift`, `App/PlotsTabView.swift`, `App/PlotDetailView.swift`, `MessagesExtension/ComposeView.swift`, `MessagesExtension/ComposeSession.swift`
- DoD:
  - Standing explanation is type on ink, not a paper slab. Saved blocks persist via `users.updateImp` (deploy standingBusy to cloud). Reload from `getMe` after restart.
  - Plots tab displayL `PLOTS`. Empty copy "none yet."
  - Plot detail: `PEOPLE` + "? has not opened the app yet." Creator while plotting: `CANCEL PLOT` (and `AGREE` if a slot exists); never `DECLINE`.
  - Optional Place: create + `setPlace` + compose WHERE + detail FieldSlab. Not coordinates.
- Notes: Cloud `updateImp` was still the pre-074 validator (rejects `standingBusy`). Push functions. Do not add a location table or lat/lng.
- Done notes: Standing copy is type on ink; paper slabs are saved blocks + REMOVE + editor only. Cloud `users.updateImp` now accepts `standingBusy` (was still the pre-074 validator — that is why blocks vanished on restart). IMP reseeds standing from `getMe`. Plots tab has displayL `PLOTS`; empty is "none yet." Plot detail: `WHERE` (creator FieldSlab while plotting), `PEOPLE` + "? has not opened the app yet.", creator never sees `DECLINE` (only `CANCEL PLOT`, plus `AGREE` if a slot exists). Optional `plots.place` (max 80, not coordinates) on create, `setPlace`, iMessage WHERE. 66 tests pass. Host + extension BUILD SUCCEEDED. Rebuild the phone app to pick this up.

---

### PWF-082 — Apple name + square photo docs

- Status: done
- Owner: overseer
- Area: docs
- Blocked by: —
- Files: `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/VISUAL_IDENTITY.md`, `BOARD.md`
- DoD:
  - Display name is Apple fullName when SIWA sends it, else editable YOU on IMP. Never Apple sub/email.
  - Optional square photo is user-picked (Convex storage), not from SIWA. PEOPLE squares show photo or color+initial plus given name.
- Done notes: SIWA has no profile photo. No contact upload.

---

### PWF-083 — Display name + optional square photo

- Status: doing
- Owner: ios-083
- Area: ios
- Blocked by: PWF-082
- Files: `convex/users.ts`, `convex/plotParticipants.ts`, `convex/standing.test.ts`, `convex/plotParticipants.test.ts`, `Shared/Convex/AppleAuthProvider.swift`, `Shared/Convex/UsersAPI.swift`, `Shared/AppGroup.swift`, `App/SessionController.swift`, `App/ImpTabView.swift`, `App/PlotDetailView.swift`
- DoD:
  - Cache Apple fullName in App Group; do not send empty/`friend` over a real cached name.
  - IMP `YOU`: FieldSlab name + PhotosPicker square. `updateImp({ displayName })`, `generateAvatarUploadUrl` + `setAvatar`.
  - PEOPLE: given name under each square; photo if `imageUrl` else color+initial. Unbound still `?`.
  - No contact upload. No circular avatars.
- Notes: Sign in with Apple does not provide photos. Push functions after landing.
- Done notes: Cached Apple fullName in App Group; empty/`friend` no longer overwrites a real cached name. IMP `YOU` FieldSlab + PhotosPicker square. `updateImp({ displayName })`, `generateAvatarUploadUrl` + `setAvatar` (JPEG 256px, previous file deleted). `getMe` / `listForPlot` resolve `imageUrl`. PEOPLE shows photo or color+initial plus given name (`YOU` if still placeholder). Unbound still `?`. No contact upload, no circular avatars. 68 tests pass. Host BUILD SUCCEEDED. Cloud functions pushed. Rebuild the phone app.

---

### PWF-084 — Tab bar to screen edge docs

- Status: done
- Owner: overseer
- Area: docs
- Blocked by: —
- Files: `docs/VISUAL_IDENTITY.md`, `BOARD.md`
- DoD: Tab bar fill is flush with the physical bottom; type stays in `blockH` above the home indicator.
- Done notes: Space + TabBar component notes updated.

---

### PWF-085 — Tab bar fill to screen bottom

- Status: doing
- Owner: ios-085
- Area: ios
- Blocked by: PWF-084
- Files: `Shared/Design/TabBar.swift`, `App/RootTabsView.swift`
- DoD:
  - Root tab slabs extend through the home-indicator inset to the screen edge.
  - Labels stay in the `blockH` band. Inset is still a hit target.
  - DebugGallery specimen can keep `bottomInset` 0.
- Notes: Same idea as Down's top slab under the status bar. Do not use UITabBar.
- Done notes: Root GeometryReader no longer ignores the bottom inset (that zeroed `safeAreaInsets.bottom` and sat the labels on the home indicator, then clipShape cut them off). Type is a fixed `blockH` row; fill is a separate strip of the home-indicator height. VStack is explicitly `safe height + inset` and ignores the bottom edge so fill reaches the screen. No `clipShape` on the root. Host BUILD SUCCEEDED. Rebuild the phone app.

---

### PWF-086 — Tab label center + Plot swipe

- Status: review
- Owner: ios-086
- Area: ios
- Blocked by: PWF-085
- Files: `docs/VISUAL_IDENTITY.md`, `Shared/Design/TabBar.swift`, `App/PlotsTabView.swift`
- DoD:
  - Tab labels vertically centered in the full slab (still above the home indicator).
  - Swipe-left on locked/cancelled is a drag on the stable row, not the moving slab. Reveal DELETE without treating the drag as a tap. Full swipe or tap DELETE still dismisses. Plotting does not swipe.
- Notes: Gesture was on the offsetting content, so the finger left the view mid-swipe.
- Done notes: Tab labels are centered in the full slab (blockH + home inset). Plot swipe is a high-priority drag on the stable row, not the moving slab; tap opens (or closes a reveal), tap DELETE or a full swipe still dismisses. Plotting does not swipe. Host BUILD SUCCEEDED. Rebuild the phone app.

---

### PWF-087 — iMessage bubble center type + app icon

- Status: review
- Owner: imessage-087
- Area: imessage
- Blocked by: PWF-077
- Files: `docs/VISUAL_IDENTITY.md`, `BOARD.md`, `project.yml`, `MessagesExtension/PlotTranscriptSlabView.swift`, `MessagesExtension/PlotBubble.swift`, `MessagesExtension/MessagesViewController.swift`, `App/Assets.xcassets/**`, `MessagesExtension/Assets.xcassets/**`
- DoD:
  - Transcript bubble `PLOTTING` and plan payload are horizontally centered (type still clears the app-icon overlay).
  - Host + Messages extension icons: ink fill, lime lowercase `plot` wordmark, radius 0. No generated-image lettering.
  - Rebuild paints the icon in the iMessage app drawer and the bubble overlay.
- Notes: Build the icon in code (exact hex + exact word). Do not use Imagine for the wordmark.
- Done notes: Transcript `PLOTTING` and prompt are center-aligned with `pad` side inset. Host `AppIcon` (1024 ink + lime `plot`) and Messages `iMessage App Icon` stickersiconset (exact pixel sizes). Compact/expanded never stay on the transcript slab; compact does not apply system safe area (that zeroed the toast to a blank gray bar). Bubble min height is `blockH2` so the overlay cannot cover the whole slab. Extension **BUILD SUCCEEDED**. Rebuild and reinstall the host+extension.

---

### PWF-088 — Tab bar fixed height

- Status: doing
- Owner: ios-088
- Area: ios
- Blocked by: PWF-086
- Files: `Shared/Design/TabBar.swift`, `App/RootTabsView.swift`
- DoD:
  - Tab bar height is exactly `blockH + bottomInset`. It does not share leftover vertical space with the tab content.
  - Labels stay vertically centered in that slab.
- Notes: Centering used `minHeight` without `maxHeight`, so the bar grew to half the screen.
- Done notes: Tab bar is a fixed `blockH + bottomInset` height (`maxHeight` + `fixedSize` vertical). Content keeps `layoutPriority(1)`. Labels still centered in that slab. Host BUILD SUCCEEDED. Rebuild the phone app.

---

### PWF-091 — Plots tab title below status bar

- Status: doing
- Owner: ios-091
- Area: ios
- Blocked by: —
- Files: `App/PlotsTabView.swift`
- DoD:
  - Pinned `PLOTS` displayL title at the top of the tab, ink on paper, below the status bar (same role as `IMP`).
  - Not inside the scroll, not under the Dynamic Island. Empty state still `none yet.`
- Notes: Title was in the NavigationStack ScrollView and sat under the status bar.
- Done notes: `PLOTS` is a pinned displayL header above the list (not in the ScrollView), ink on paper, with top safe-area padding so it sits below the status bar like `IMP`. Empty state still `none yet.` Host BUILD SUCCEEDED. Rebuild the phone app.

---

### PWF-093 — Plots tab ink + title like IMP

- Status: doing
- Owner: ios-093
- Area: ios
- Blocked by: —
- Files: `App/PlotsTabView.swift`, `docs/PRODUCT.md`, `docs/VISUAL_IDENTITY.md`
- DoD:
  - Plots tab is an ink screen. `PLOTS` is paper displayL inside the ScrollView, same padding as `IMP`.
  - Detail opens via fullScreenCover (no NavigationStack chrome). Empty `none yet.` and `HISTORY` are paper type on ink.
- Notes: Paper list + pinned header did not match Imp. Cancelled StatusSlabs stay ink (quiet on this screen).
- Done notes: Plots is ink. `PLOTS` is paper displayL inside the ScrollView with the same pad as `IMP`. No NavigationStack; detail is fullScreenCover. `none yet.` / `HISTORY` are paper type. Host BUILD SUCCEEDED. Rebuild the phone app.

---

### PWF-090 — Dev seed: Plot + Imp thread + Down friends

- Status: review
- Owner: convex-090
- Area: convex
- Blocked by: —
- Files: `convex/demo.ts`, `convex/demo.test.ts`, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `BOARD.md`
- DoD:
  - `internal.demo.seed({ userId, geohash? })` is idempotent. Attaches 3 fictional users (`authSubject` `demo:{userId}:{slug}`), friendships, a locked Plot with a scripted Imp thread, a plotting Plot, and Down presence (geohash only, 45 min TTL) to that user.
  - No new tables. No lat/lng fields. No EventKit titles. Not a public mutation. No iOS client path.
  - Re-run refreshes presence TTL and does not duplicate thread messages.
  - Tests cover seed + idempotency + listDownFriends / listMine / listThread for the target user.
  - Run against cloud **dev** (`grandiose-partridge-185`) for the signed-in host user.
- Notes: One-phone hackathon demo. iMessage bubbles are not seeded (need a real conversation). Do not touch PWF-083 or PWF-088 files.
- Done notes: `internal.demo.seed` on cloud **dev** (`grandiose-partridge-185`) for Simon. Locked Plot `saturday, outside, not dinner` / kits beach + scripted Imp thread; plotting Plot `tonight, cheap, walk`; maya + nico Down (geohash around downtown Vancouver `c2b2q7`); jules in PEOPLE but not Down. 4 tests pass. Re-run with `npx convex run demo:seed '{"userId":"<id>"}'` to refresh the 45 min Down TTL. iMessage not seeded. No new tables, no lat/lng, no iOS client path.

---

### PWF-092 — Full Plot prompt, not 24-char slice

- Status: review
- Owner: ios-092
- Area: ios
- Blocked by: —
- Files: `docs/ARCHITECTURE.md`, `docs/PRODUCT.md`, `docs/VISUAL_IDENTITY.md`, `BOARD.md`, `convex/plots.ts`, `convex/plots.test.ts`, `convex/demo.ts`, `Shared/Design/StatusSlab.swift`, `MessagesExtension/PlotLiveView.swift`
- DoD:
  - `plots.title` is the full prompt, not `prompt.slice(0, 24)`.
  - `listMine` / `get` expose `prompt` as `title` so already-stored truncated rows (e.g. "saturday, outside, not d") show the full prompt on list, detail, and bubble.
  - Height-capped slabs use tail ellipsis; Plot detail wraps the full prompt.
  - Do not edit `App/PlotsTabView.swift`, `App/PlotDetailView.swift`, or `App/ImpTabView.swift` (owned by other doing cards).
- Notes: The 24-char cap was confused with the 24pt `title` type style. The glossary example prompt is 29 characters.
- Done notes: Stopped `titleFromPrompt` at 24 chars. `toPlotView` now returns `prompt` as `title`, so existing "saturday, outside, not d" rows show "saturday, outside, not dinner" on list/detail/bubble without a migration. StatusSlab payload is two lines + tail ellipsis (`…`); bubble already truncated the last visible line. Host Plot screens were not edited (PWF-083 / PWF-091). 21 plots tests pass. Rebuild the app for ellipsis; deploy Convex so `get`/`listMine` send the full prompt.

---

## Done log

| When | ID | Note |
|---|---|---|
| 2026-08-22 | PWF-001 | Agent-ops documentation set |
| 2026-08-22 | PWF-010 | Schema + local `convex dev --once`; no cloud login |
| 2026-08-22 | PWF-012 | Host + Messages extension; App Group `group.plottingwithfriends` |
| 2026-08-22 | PWF-013 | Signal tokens + core components in `Shared/Design` |
| 2026-08-22 | PWF-011 | Apple → Convex Auth; getMe; no live Apple round-trip |
| 2026-08-22 | PWF-041 | solver + getAuthUserId; 9 tests |
| 2026-08-22 | PWF-020 | Gate + 4-step Imp setup; Brief stub |
| 2026-08-22 | PWF-030 | Down presence + TTL cron |
| 2026-08-22 | PWF-040 | create/join/bind Plot API |
| 2026-08-22 | PWF-021 | Device Imp Brief upsert |
| 2026-08-22 | PWF-022 | Manual Brief grid |
| 2026-08-22 | PWF-031 | Friends-Down map |
| 2026-08-22 | PWF-042 | Convoy Imp + tick |
| 2026-08-22 | PWF-050 | iMessage compose + send |
| 2026-08-22 | PWF-023 | IMP tab threads + transcript |
| 2026-08-22 | PWF-043 | plots.lock + cancel |
| 2026-08-22 | PWF-052 | iMessage bindMe |
| 2026-08-22 | PWF-053 | Template Signal slab asset |
| 2026-08-22 | PWF-044 | Host Plots tab + detail |
| 2026-08-22 | PWF-051 | iMessage live StatusSlab |
| 2026-08-22 | PWF-054 | Convoy LLM → GMI Cloud (`GMI_API_KEY`) |
| 2026-08-22 | PWF-060 | Apple → Convex Auth HTTP adapter; cloud debug URL |
| 2026-08-22 | PWF-070 | UX pass docs: bubble, Down, Plots, Imp, standing |
| 2026-08-22 | PWF-080 | Test-pass docs: standing copy, plots title, creator cancel, place |
| 2026-08-22 | PWF-082 | Apple name + square photo docs |
| 2026-08-22 | PWF-084 | Tab bar fill to screen edge docs |
