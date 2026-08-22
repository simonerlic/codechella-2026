# Product

Read `docs/GLOSSARY.md` first. Visual rules live in `docs/VISUAL_IDENTITY.md`. This file is behavior: who does what, on which surface, with which privacy.

## Pitch

Group chats are bad at picking a time. Everyone is "down sometime." Plotting with Friends gives each person an Imp that already knows their calendar and taste. You throw a Plot into iMessage. Imps talk. The bubble updates. You show up.

## Surfaces

Two. Not three.

| Surface | Job |
|---|---|
| **Host app** | Identity, Imp setup, calendar access, Down map, Plot list, Imp threads. |
| **iMessage extension** | Start a Plot in a group chat. Watch live status in the transcript. |

No web app, no widget, no Watch, no SharePlay in v1.

## Personas

- **You** — signed in with Apple. Have (or are setting up) an Imp.
- **Your Imp** — Device Imp on the phone, Convoy Imp on Convex. Speaks for you inside Plots.
- **Friends** — people you have plotted with. They can see you on Down if you are Down.
- **Uninstalled recipient** — sees a static bubble, not live layout. Can tap through to get the app.

## Host app information architecture

```
[Gate] Sign in with Apple
   │
   ├─ first launch → [Imp setup]
   │                    1. name your imp (one line persona)
   │                    2. vibe tags (multi-select slabs)
   │                    3. calendar permission
   │                    4. first Brief (Device Imp or manual grid)
   │
   └─ [Root] three tabs, custom tab bar (not UITabBar chrome)
         DOWN   — full-screen map
         PLOTS  — your Plots
         IMP    — you + your Imp + threads
```

Deep link `plottingwithfriends://plot/{plotId}` opens the Plot detail, signing in first if needed.

### Gate

- One slab, Sign in with Apple.
- No email, no password, no skip, no demo mode in production builds. A debug seed path may exist behind `#if DEBUG`.

### Imp setup

Four full-screen slabs, one step each, forward-only with a back slab control (not a nav chevron).

1. **Persona** — "what should your imp sound like." One text field, placeholder "blunt, hates brunch, will walk". Saved on `users.impPersona`.
2. **Vibe** — fixed tag set (see below). Multi-select. At least one.
3. **Calendar** — EventKit request. Copy: "your imp reads this on-device. events do not leave the phone." Deny is allowed; then step 4 is manual only.
4. **Brief** — if Foundation Models are available and calendar granted, Device Imp runs and shows a summary of free windows (no event titles). If not, the manual grid: next 7 days × morning/afternoon/evening as tappable slabs.

Vibe tags (closed set; do not add without a doc change):

`food` `walk` `outside` `inside` `late` `daytime` `cheap` `anything` `small-group` `active`

### DOWN tab

- Full-bleed MapKit. No Apple map chrome we can hide; hide the legal/compass if allowed, never add our own border around the map.
- Top slab: `DOWN` if you are off (ink), `YOU ARE DOWN` if you are on (lime). Tap toggles. While on, a countdown to `expiresAt` is the only meta.
- Friends who are Down: square Chips in `blue`. You: Chip in `hot`.
- Tap a Chip: a slab callout with display name + "DOWN" + relative time of last ping. No routing, no profile.
- Empty: map still shows, your Chip if Down, otherwise copy slab "nobody's down. that's fine."
- Location permission: when-in-use. We do not request always. Down with no location still shows you as Down to friends without a Chip on the map (list fallback under the map? **No.** Stay on the map. The top slab says `DOWN · NO LOCATION`.)

Who appears: users in `friendships` with you, currently Down, presence not expired. Never strangers.

Default Down TTL: **45 minutes**, refresh on each location ping while the app is foregrounded. Toggle off deletes presence immediately.

### PLOTS tab

- Vertical stack of StatusSlabs, newest first. No `List`.
- Each slab: Plot title (or truncated prompt), status word (`PLOTTING` / `LOCKED` / `CANCELLED`), monumental time if locked ("SAT 4P").
- Color: plotting = `hot`, locked = `lime`, cancelled = `ink` with `mute` type.
- Tap → Plot detail.

### Plot detail

- Top: status slab (same language as the bubble).
- Next: participant row as adjacent square color fields (one per person, initial letter). Unbound iMessage participants are empty ink squares with `?`.
- Then the Thread: ImpTranscript.
- Actions as BlockButtons, never both at once unless they are a pair:
  - while `plotting` and you have a Brief: none required (Imp is working). Secondary: `DECLINE`.
  - while a proposed slot exists: `AGREE` / `DECLINE`.
  - while `locked`: no primary action. Copy the slot as text (system share).
  - creator may `CANCEL` while `plotting`.

Humans do not edit other people's Briefs. Humans do not type into the Imp thread.

### IMP tab

- Persona + vibe tags, editable.
- Calendar status (granted / denied) + `REBUILD BRIEF`.
- Toggle: `SHARE EVENT NAMES` default off. Off is the privacy default. On lets the Device Imp include titles in the Brief `notes` field only — still no attendees, no locations.
- List of threads (one per Plot you are in). Tap opens the same transcript as Plot detail.

## iMessage extension

### Compose (expanded, from the app drawer)

- Prompt field on paper/ink. Placeholder: "sat afternoon, something outside".
- Optional: activity hint chips using the same vibe tags.
- `PLOT` BlockButton sends an `MSMessage` into the conversation and inserts the Plot on Convex.
- If the user is not signed in, the compose slab is Sign in with Apple first (shared session).

### Bubble (transcript)

- Compact / template (no app, or collapsed): title/prompt, status word, image of a Signal slab (generated or asset). Caption like `PLOTTING · 4 PEOPLE`.
- Live layout (app installed): StatusSlab bound to the Plot query. Status, count of briefed vs invited, locked time when locked.
- Tap expanded: same information plus `OPEN IN APP`.

The extension does not run Device Imp. It may trigger "please open the host app to refresh your Brief" if the participant is `invited` with no Brief.

## Plot lifecycle

```
human sends Plot from extension (or app)
  → plots.status = plotting
  → participants invited (opaque iMessage ids + creator userId)
  → each bound user: Device Imp refreshes Brief for the Plot window
  → rsvp invited → briefed
  → solver runs on all briefed Briefs
  → Convoy Imps talk in the Thread (activity / tradeoffs)
  → Convoy Imp proposes a slot via tool (must be solver-legal)
  → humans AGREE / Imps can agree on their behalf if the slot is inside free windows
      and no hard constraint is violated (auto-agree is default ON)
  → when all non-declined participants agree → LOCK
  → bubble updates
```

Auto-agree: the Convoy Imp may call `agree` without a human tap if the proposed slot is fully inside that user's free windows. The Thread says so: "agreed (inside your brief)". Humans can still Decline after, which unlocks? **No.** Decline after lock is out of v1; they Cancel the Plot or live with it. Decline is only while `plotting`.

Window default: if the prompt has no date, Device Imp and solver use **now → +7 days**.

## Copy

- Labels: uppercase, short (`DOWN`, `PLOT`, `LOCK`, `IMP`, `AGREE`).
- Sentences: lowercase product voice. "your imp is talking to theirs."
- Forbidden: "leverage", "seamless", "magic", "just an AI buddy", emoji in chrome, exclamation marks in system copy.
- Errors: one line, no apology essay. "calendar is off. using the manual grid."

## Privacy (product-facing)

Repeated in `AGENTS.md`. Violations are bugs.

1. EventKit events never persist in Convex, logs, analytics, or Thread text. Briefs are intervals + tags + optional notes.
2. Exact lat/lng never persist. Presence stores a coarse geohash (precision ~ neighborhood) and overwrites in place. No history table.
3. Down is visible to the user while it is on (lime slab). TTL is visible.
4. Threads are readable by Plot participants only. They never include event titles unless `shareEventNames` is on, and even then only as Brief notes, not as a calendar dump.
5. Sign in with Apple. No contact upload. Friend graph is Plot co-participation only.

## Explicit non-goals (v1)

- Public map of strangers
- Always-on background location
- Splitting bills, RSVP to third-party events, tickets
- Imp that texts people as the user
- Web client
- Group Activities / SharePlay
- Multi-Plot Imp personality marketplace
