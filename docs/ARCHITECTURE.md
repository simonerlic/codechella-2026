# Architecture

Read `docs/GLOSSARY.md` and `docs/PRODUCT.md` first. This file is the system: stack, schema, Imp runtime, auth, iMessage identity, function map.

Agents implement this. They do not add tables, statuses, or providers without the overseer changing this file.

## System

```
┌─────────────────────────────┐     ┌──────────────────────────────┐
│  Host app (SwiftUI, iOS 26) │     │  Messages extension          │
│  Device Imp (Foundation     │     │  compose Plot, live StatusSlab│
│  Models + EventKit)         │     │                              │
│  Down map (MapKit + CL)     │     │                              │
└─────────────┬───────────────┘     └──────────────┬───────────────┘
              │  App Group + keychain (auth)       │
              └────────────────┬───────────────────┘
                               │ ConvexMobile (WebSocket)
                               ▼
                    ┌─────────────────────┐
                    │  Convex             │
                    │  Auth (Apple)       │
                    │  DB + queries       │
                    │  solver             │
                    │  @convex-dev/agent  │  ← Convoy Imps
                    │  crons (presence)   │
                    └─────────────────────┘
```

No web client. No second database.

## Repo (Wave 1 creates this)

```
AGENTS.md
BOARD.md
README.md
docs/
convex/                    # backend only
  schema.ts
  convex.config.ts         # auth + agent components
  auth.ts / auth.config.ts
  users.ts
  briefs.ts
  plots.ts
  presence.ts
  friendships.ts
  solver.ts
  convoy.ts                # agent + tools
  crons.ts
  http.ts                  # Apple token exchange if needed
App/                       # host target
MessagesExtension/         # extension target
Shared/
  Design/                  # Signal tokens + components
  Imp/                     # Device Imp
  Convex/                  # client, AuthProvider, models
PlottingWithFriends.xcodeproj
package.json               # convex toolchain only
```

Shared code compiles into both targets. Deployment URL via `Dev/Env.swift` + `Prod/Env.swift` as in Convex Swift docs.

## Stack choices

| Concern | Choice | Not |
|---|---|---|
| Host | SwiftUI, iOS 26 | React Native, web wrapper |
| Extension | Messages framework, `MSMessageLiveLayout` | SharePlay / Group Activities |
| Backend | Convex | custom Node, Firebase, CloudKit as source of truth |
| Auth | Sign in with Apple → `@convex-dev/auth` | Auth0, Clerk, passwords |
| Device language | Foundation Models `SystemLanguageModel` | cloud LLM on calendar |
| Convoy language | GMI Cloud OpenAI-compatible API (`openai/gpt-5.6-luna`) | OpenAI/Anthropic direct; gpt-4o-mini; second Device Imp cloud LLM |
| Server language | `@convex-dev/agent` in Convex actions | hand-rolled chat table |
| Times | `solver` (interval intersection) | LLM-picked timestamps |
| Calendar | EventKit, on-device | CalDAV upload |
| Location | Core Location when-in-use, coarse geohash | always, trails, precise persist |
| Map | MapKit + square `MapChip` | Mapbox, default pins |

## Identity and auth

### Goal

Convex is the auth surface. Apple is the identity provider. The Swift client uses `ConvexClientWithAuth` with a custom `AuthProvider`.

### Flow

1. Host or extension presents `ASAuthorizationAppleIDProvider`.
2. App receives Apple identity token (JWT).
3. `AuthProvider` sends that token to Convex (`@convex-dev/auth` Apple provider, or an `http` route that verifies the token and completes Convex Auth). Prefer the documented Convex Auth Apple path; if the Swift client cannot speak it directly, the `http` route is the adapter — still Convex Auth session at the end, not a homemade JWT table.
4. Convex Auth issues the session. Swift stores credentials in the keychain.
5. App Group (e.g. `group.plottingwithfriends`) + keychain access group: extension reads the same session. If missing, extension shows Sign in with Apple.

### User document

On first authenticated mutation/query, `users` is created (or fetched) keyed by Convex `subject` / Apple `sub`. Client does not pass `userId` as an identity argument. Server uses `ctx.auth.getUserIdentity()`.

### Authorization

- A user reads/writes their own `users`, `briefs`, `presence`.
- Plot reads: caller is a participant (bound `userId` matches) **or** (extension bind path) is authenticating and presenting a conversation participant id they own — see bind mutation.
- Imp threads: Plot participants only.
- Presence query for the map: Down friends only (friendship exists + presence unexpired).
- No public `listAllUsers`. No query that returns Briefs of non-participants.

Do not trust client-supplied `userId` to skip these checks.

## iMessage identity

`MSConversation.localParticipantIdentifier` and remote identifiers are opaque UUIDs, not phone numbers.

**Create Plot (extension):**

- Insert `plots` with `conversationId = MSConversation.localParticipantIdentifier` is wrong. Store `MSConversation.localParticipantIdentifier` as `localParticipantId` for the creator, and `conversationIdentifier` if the API exposes a stable conversation id (use whatever `MSConversation` gives that is stable for the thread; document the field as `conversationKey`).
- For each `remoteParticipantIdentifiers`, insert `plotParticipants` with `imessageParticipantId` set, `userId` unset, `rsvp: invited`.
- Creator participant: `userId` set, `imessageParticipantId` = local identifier.

**Bind:**

`plotParticipants.bindMe({ plotId, conversationKey, imessageParticipantId })`

- Caller is authenticated.
- Row must match `plotId + conversationKey + imessageParticipantId`.
- Sets `userId` to the caller's user. If another user already bound that triple, fail.
- After bind, friendship edges are upserted between this user and every other bound participant on the Plot.

**Message URL:** `plottingwithfriends://plot/{plotId}` on `MSMessage.url`, optional `?prompt=` for the plan so the bubble can paint without Convex. Session: `MSSession` so later inserts update the same bubble.

**Live layout:** first paint is local (UIKit Signal slab: status word + prompt from the URL). `contentSizeThatFits` must not snapshot ink compose — that reads as an empty bubble on dark Messages. Convex `plots.get` is an upgrade (counts, proposed/locked time) after auth. Transcript type is inset past the iMessage app-icon overlay (`Signal.Space.bubbleIcon`). Status fill is plotting `hot` / locked `lime` / cancelled `ink`. Compact with a selected Plot message is this live slab; expanded is the status drawer (status, counts, prompt if the payload is a time, `OPEN IN APP`). Compose is only when no Plot message is selected. RSVP is host-only.

**No app:** `MSMessageTemplateLayout` with a pre-rendered Signal image, caption the status word (`PLOTTING` at send; live layout is what updates for installed users), subcaption the plan (slot or prompt). Image is a slab asset with **no type in the top-leading corner**. Not a cartoon.

The extension does not run Device Imp or EventKit. Unbriefed users see "open the app so your imp can read your week."

## Imp runtime

Two halves. Neither sees the other's private data beyond the Brief.

### Device Imp (on-device)

**When:** Imp setup step 4; app foreground if Brief older than 15 minutes; user taps `REBUILD BRIEF`; user joins a Plot (window may differ — rebuild for that window, then write the user Brief; a single current Brief per user is enough for v1, window = now → +7d unless a Plot specifies dates in `plots.windowStart/End`).

**Inputs:** EventKit events in the window (in memory only), `users.impPersona`, `users.vibeTags`, `users.shareEventNames`.

**Model:** `SystemLanguageModel.default` via Foundation Models. Structured output into the Brief shape. Tools may include `listEventIntervals` (returns start/end only unless `shareEventNames`).

**Output:** mutation `briefs.upsert` with busy intervals, free windows, constraints, vibe tags, `source: "deviceImp"`.

**Unavailable:** Apple Intelligence off, model not ready, or calendar denied → UI is the manual grid; `source: "manual"`. No cloud LLM.

**Forbidden:** sending event titles (unless flag), attendees, locations, or raw `EKEvent` descriptions to Convex.

### Solver (Convex, deterministic)

`solver.intersect(plotId)`:

- Load Briefs for all participants with `rsvp` in `briefed | agreed`.
- Ignore `declined`.
- Intersect free windows (or complement of busy within `plots.windowStart/End`).
- Subtract `users.standingBusy` expanded into that window (local time, that user's `timeZone`).
- Apply constraints that are machine-checkable: `noMornings` strips intervals before local 12:00 (use a fixed timezone per user later; v1: **America/Los_Angeles** for everyone unless `users.timeZone` is set — add `users.timeZone` IANA string, default device tz uploaded with the Brief).
- Return the **top 5** slots of duration 2 hours (default; `plots.durationMin` default 120) ranked by earliest start, then longest overlap.
- Empty list is valid: Convoy Imps must not Lock; they say the briefs do not overlap.

The solver is a query or internal mutation that **does not call an LLM**.

### Convoy Imp (Convex agent)

- One `@convex-dev/agent` thread per Plot (`plots.threadId`).
- One agent persona per participant, using `users.impPersona` + that user's Brief + vibe tags. System text must include: never mention calendar event titles; never propose a slot not in the latest solver result; never claim a human said something they did not.
- Tools:
  - `getSolverSlots` → top slots
  - `proposeSlot({ start, end })` → must equal one of the solver slots or throw
  - `agree` / `decline` on behalf of this user (auto-agree only if slot ⊆ free windows)
  - `lockPlot` — only if all non-declined participants `agreed`
  - `suggestActivity` — string, no time fields
- Scheduling: when a Brief upserts or a participant binds, an internal mutation schedules `convoy.tick(plotId)` (debounce 5s). Tick: run solver, feed results, let agents take a bounded number of steps.
- Humans read the thread via a query that lists agent messages for `plots.threadId`.
- LLM: GMI Cloud serverless chat completions at `https://api.gmi-serving.com/v1`. Convex env `GMI_API_KEY` (never the iOS client). Default model `openai/gpt-5.6-luna`; optional `GMI_MODEL` override. Do not use `gpt-4o-mini`. If the key is unset, `tick` still runs the solver and skips model steps.

**Time picking:** if the model emits a timestamp the solver did not return, the tool throws. The Thread may contain the error as a system line; do not Lock.

## Data model

Convex schema. All times unix ms. Validators use `v.literal` for enums.

### `users`

| Field | Type | Notes |
|---|---|---|
| `authSubject` | string | Convex identity subject; unique |
| `displayName` | string | Apple fullName when SIWA sends it (first grant only); else "friend" until the user edits it |
| `impPersona` | string | one line |
| `vibeTags` | `vibeTag[]` | closed set |
| `shareEventNames` | boolean | default false |
| `timeZone` | string | IANA |
| `avatarColor` | `"lime" \| "hot" \| "blue"` | assigned, not user-picked in v1 |
| `image` | string? | Convex `_storage` id for a user-picked square photo. Not from Sign in with Apple (SIWA has no photo). |
| `setupComplete` | boolean | |
| `standingBusy` | `{ days: number[], startMin: number, endMin: number }[]?` | recurring busy; optional |
| `createdAt` | number | |

Indexes: `by_authSubject` (`authSubject`).

Convex Auth (`@convex-dev/auth`) owns additional optional fields on `users` and extra `auth*` tables. Merge, do not replace, the product `users` fields. Include `authTables` from the library, then extend `users` with the fields above (and `by_authSubject`). Allowed extra user fields from the library: optional `name`, `image`, `email`, `emailVerificationTime`, `phone`, `phoneVerificationTime`, `isAnonymous`. Library indexes `email` and `phone` may stay. Product code still keys our profile by `authSubject` (Apple `sub` / Convex identity subject) and uses `getAuthUserId` / `ctx.auth.getUserIdentity()` — never a client-supplied `userId`.

`vibeTag` = `food | walk | outside | inside | late | daytime | cheap | anything | small-group | active`.

`standingBusy` is a standing block list (max 8). `days` are JS weekdays `0–6` (Sun–Sat) in `users.timeZone`. `startMin` / `endMin` are minutes from local midnight (`startMin` 0–1439, `endMin` 1–1440). If `endMin` < `startMin`, the block wraps past midnight. Empty or omitted means no standing busy. The Imp tab edits this via `users.updateImp`. Brief upsert unions expanded standing intervals into `busy` (and subtracts them from `free` when free is set). The **solver** also subtracts standing busy from free windows so a Brief that was not rebuilt still honors a new block.

### Convex Auth tables

Include `authTables` from `@convex-dev/auth/server` as the library defines them (`authSessions`, `authAccounts`, `authRefreshTokens`, `authVerificationCodes`, `authVerifiers`, `authRateLimits`, plus the `users` base). Do not duplicate sessions in a homemade JWT table. Do not add Auth0/Clerk tables.

### `briefs`

One document per user (replace in place).

| Field | Type |
|---|---|
| `userId` | `Id<"users">` |
| `windowStart` | number |
| `windowEnd` | number |
| `busy` | `{ start: number, end: number }[]` |
| `free` | `{ start: number, end: number }[]` |
| `constraints` | `{ noMornings?: boolean, notes?: string }` |
| `vibeTags` | `vibeTag[]` |
| `source` | `"deviceImp" \| "manual"` |
| `updatedAt` | number |

Indexes: `by_user` (`userId`).

`notes` is optional prose from the Device Imp ("prefers late") — **not** event titles unless `shareEventNames`.

### `plots`

| Field | Type |
|---|---|
| `prompt` | string |
| `title` | string? | derived copy of `prompt`. Do not slice to 24 characters. List/get views expose `prompt` as `title` so old truncated rows still display in full. |
| `status` | `"plotting" \| "locked" \| "cancelled"` |
| `createdBy` | `Id<"users">` |
| `conversationKey` | string? | iMessage |
| `windowStart` | number |
| `windowEnd` | number |
| `durationMin` | number | default 120 |
| `proposedSlot` | `{ start, end }?` |
| `lockedSlot` | `{ start, end }?` |
| `lockedActivity` | string? |
| `place` | string? | meeting place text, not coordinates. max 80 |
| `threadId` | string? | agent thread |
| `createdAt` | number |

Indexes: `by_creator` (`createdBy`), `by_conversationKey` (`conversationKey`), `by_status` (`status`) — prefer participant-based listing over `by_status` global.

`place` is optional meeting-place text, never coordinates. Create mutations accept it. Creator `setPlace` while `plotting`: trim, max 80 characters; empty clears.

### `plotParticipants`

| Field | Type |
|---|---|
| `plotId` | `Id<"plots">` |
| `userId` | `Id<"users">?` |
| `conversationKey` | string? |
| `imessageParticipantId` | string? |
| `rsvp` | `"invited" \| "briefed" \| "agreed" \| "declined"` |
| `dismissedAt` | number? | hide from this user's `listMine` |
| `createdAt` | number |

Indexes:

- `by_plot` (`plotId`)
- `by_user` (`userId`)
- `by_imessage` (`conversationKey`, `imessageParticipantId`)

Listing "my Plots" = `plotParticipants.by_user` then fetch plots by id. Skip rows with `dismissedAt` set. Never `plots.collect()`.

`plots.dismissMine({ plotId })`: caller is a bound participant; Plot status is `locked` or `cancelled` (not `plotting`); sets this participant's `dismissedAt`. Does not patch the Plot, other participants, friendships, or the Thread.

### `friendships`

Undirected edge stored once with `userA < userB` (string-compare of ids).

| Field | Type |
|---|---|
| `userA` | `Id<"users">` |
| `userB` | `Id<"users">` |
| `viaPlotId` | `Id<"plots">` |
| `createdAt` | number |

Indexes: `by_userA` (`userA`), `by_userB` (`userB`), `by_pair` (`userA`, `userB`) unique.

Created on bind and on Plot create (creator vs already-bound users).

### `presence`

At most one document per user. Delete on Down off and on cron when `expiresAt < now`.

| Field | Type |
|---|---|
| `userId` | `Id<"users">` |
| `geohash` | string | precision ~ neighborhood (geohash length 5 or 6). **Not** raw lat/lng |
| `expiresAt` | number |
| `updatedAt` | number |

Indexes: `by_user` (`userId`), `by_expiry` (`expiresAt`).

Map query: load friendships for me → load presence `by_user` for those ids → drop expired. Do not query all presence.

TTL default 45 minutes. Cron every 5 minutes deletes `expiresAt < now`.

### Agent storage

Use `@convex-dev/agent` tables as the component provides. Do not duplicate messages in `impMessages`.

## Function map (minimum)

Names are targets for Wave 1–5 cards. Signature intent, not final TypeScript.

**users:** `getMe`, `completeSetup`, `updateImp` (`persona`, `vibeTags`, `standingBusy`, `displayName`), `generateAvatarUploadUrl`, `setAvatar`

Display name: Apple `fullName` is only on the first SIWA grant. The client caches a non-placeholder name in the App Group and resends it. `updateImp({ displayName })` overwrites (trim, max 40). Never persist Apple `sub` as a name. Never treat email as the display name.

Photo: `generateAvatarUploadUrl` (caller only) → client POSTs JPEG → `setAvatar({ storageId })` stores the id on `users.image` and deletes the previous file if any. `getMe` / `plotParticipants.listForPlot` resolve `imageUrl` via `ctx.storage.getUrl`. No contact upload; no iCloud profile scrape.

**briefs:** `upsert` (self; unions standing busy), `getMine`

**plots:** `createFromApp`, `createFromMessage` (conversationKey + participant ids, optional `place`), `get`, `listMine`, `cancel`, `setPlace` (creator, while plotting), `dismissMine`, `lock` (internal; Convoy tool)

**plotParticipants:** `bindMe`, `setRsvp`, `listForPlot`

**presence:** `setDown`, `setUp` (delete), `listDownFriends`

**friendships:** internal upsert; `listMine` if the map needs names

**solver:** `slotsForPlot` (query, participants only)

**convoy:** internal `tick`; tools as above; `listThread` query

**crons:** `purgeExpiredPresence`

**demo:** internal `seed({ userId, geohash? })` — cloud **dev** fixture only. Inserts fictional users keyed `demo:{userId}:{slug}`, friendships, two Plots (locked + plotting) with scripted `@convex-dev/agent` thread messages, and presence (geohash, 45 min TTL). Idempotent. Not a public mutation. No new tables. No lat/lng.

All public queries/mutations: auth required except none. There is no unauthenticated Plot fetch; the bubble's live layout runs as the signed-in user. Template layout is a static snapshot, not a public query.

## Client

- `ConvexClientWithAuth` singleton in `Shared/Convex/`.
- Models: `Decodable` structs matching documents. `Id` as `String` on the client is acceptable; do not invent a parallel DTO naming scheme (`Todo` vs `Task` style collisions: never name a model `Task`).
- Subscribe to `plots.get`, `plots.listMine`, `presence.listDownFriends`, `convoy.listThread`.
- Mutations from UI: Down toggle, Brief upsert, Plot create, bind, RSVP, setup.

## Device Imp technical notes

- Framework: `FoundationModels`.
- Guard `SystemLanguageModel.default.isAvailable` (or current availability API). If not, skip to manual grid.
- Keep the session short. Do not stream into Convex; wait for the structured Brief, then one mutation.
- EventKit: `EKEventStore` request `.event` only (not reminders). Range = Brief window.

## Location technical notes

- `CLLocationManager` `requestWhenInUseAuthorization`.
- While Down and foregrounded, significant-change or ~1–2 min updates. On each update: geohash encode, `presence.setDown`.
- Background: v1 does not request always. If the app is suspended, presence expires — that is correct.
- Never log `CLLocation` to os_log in a form that ships; debug builds only.

## Out of scope (do not sneak in)

- Vector search / RAG on calendars
- Push notification copy that includes slot times of other people's Briefs (generic "your plot moved" is ok later; v1 has no push card)
- Storing Apple identity tokens in Convex documents
- Second LLM provider for Device Imp
