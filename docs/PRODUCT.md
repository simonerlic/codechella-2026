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
         PLOTS  — your Plots (open + history)
         IMP    — you + your Imp (settings, Brief, standing blocks)
```

Deep link `plottingwithfriends://plot/{plotId}` opens the Plot detail, signing in first if needed.

### Gate

- One slab, Sign in with Apple.
- No email, no password, no skip, no demo mode in production builds. Cloud **dev** may run `internal.demo.seed` to attach fictional friends, a locked Plot + Imp thread, a plotting Plot, and Down presence to a signed-in user (`users.authSubject` prefix `demo:`). Re-runnable. Geohash only. Not callable from the iOS client.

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
- Camera starts on the user's current location when when-in-use is granted, even if they are not Down. Exact coordinates are in-memory for the camera only; they are not written anywhere. Chip still only appears while Down.
- Top slab is the whole hit target. Off (ink): status word `DOWN`, payload `TAP IF YOU'RE DOWN` in `displayL` — same weight as the on state. On (lime): status word `DOWN`, payload `YOU ARE DOWN`, meta countdown to `expiresAt`.
- Friends who are Down: square Chips in `blue`. You: Chip in `hot`.
- Tap a Chip: a slab callout with display name + "DOWN" + relative time of last ping. No routing, no profile.
- Empty: map still shows, your Chip if Down, otherwise copy slab "nobody's down. that's fine."
- Location permission: when-in-use. We do not request always. Down with no location still shows you as Down to friends without a Chip on the map (list fallback under the map? **No.** Stay on the map. The top slab says `DOWN · NO LOCATION`.)

Who appears: users in `friendships` with you, currently Down, presence not expired. Never strangers.

Default Down TTL: **45 minutes**, refresh on each location ping while the app is foregrounded. Toggle off deletes presence immediately.

### PLOTS tab

- Title: displayL `PLOTS` in paper on the ink screen — same implementation as `IMP` (inside the ScrollView, not a pinned header).
- Vertical stack of StatusSlabs, newest first. No `List`.
- Open Plots (`plotting`, `locked`) first. Cancelled Plots sit under a `HISTORY` section label on the same tab — not on IMP.
- Each slab: the Plot prompt (the full sentence, e.g. "saturday, outside, not dinner"), status word (`PLOTTING` / `LOCKED` / `CANCELLED`), monumental time if locked ("SAT 4P"). List slabs may wrap two lines and tail-ellipsis if the prompt is longer; never a stored mid-word cut ("saturday, outside, not d").
- Color: plotting = `hot`, locked = `lime`, cancelled = `ink` with `mute` type.
- Empty: the `PLOTS` title still shows; body copy "none yet." Do not reuse a StatusSlab whose status word is `PLOTS`.
- Tap → Plot detail (status, place, people, Thread). That is where plot history lives.
- Swipe left on a **locked** or **cancelled** Plot reveals a hot `DELETE` slab. That removes the Plot from **your** list only (`plotParticipants.dismissedAt`). It does not cancel a plotting Plot (that's `CANCEL PLOT` on detail). It does not delete the Plot, Thread, or anyone else's list. Plotting slabs do not swipe.

### Plot detail

- Header is navigation only: `BACK`. Do not put plot-lifecycle actions in the header.
- Top: status slab (same language as the bubble). Payload is the full prompt (or the locked/proposed time with the prompt as meta). Two title lines, then tail ellipsis — not a stored 24-character slice.
- Next: `WHERE` — optional Place text (not coordinates). Creator edits a FieldSlab while `plotting`. Everyone else sees the sentence if set; empty is omitted. Locked SHARE includes it.
- Next: `PEOPLE` — participant row as adjacent squares (`blockH`, radius 0). Bound people: square photo if they set one, else `avatarColor` fill + initial. `label` given name under each square (current user with no name yet: `YOU`). Unbound iMessage participants are empty ink squares with `?` and no photo. If any `?` is present, a sentence under the row: "? has not opened the app yet." We never show Apple `sub` or email. Sign in with Apple does not provide photos.
- Then the Thread: ImpTranscript.
- Actions as BlockButtons, never both at once unless they are a pair:
  - creator while `plotting`: `CANCEL PLOT` only. Never `DECLINE` — declining your own Plot leaves it hanging. If a proposed slot exists and the creator has not agreed, also `AGREE` (single slab, not paired with decline).
  - other participants while `plotting` and a proposed slot exists: `AGREE` / `DECLINE`.
  - other participants while `plotting` and no slot yet: `DECLINE`.
  - after you declined: no RSVP actions. Copy "you're out."
  - while `locked`: no primary action. Copy the slot as text (system share), including place if set.

Humans do not edit other people's Briefs. Humans do not type into the Imp thread.

### IMP tab

Settings only. No Plot list and no Thread list — those live on PLOTS.

Distinct blocks, each with a `label` section head, `gutter` between groups:

1. **You** — display name FieldSlab (from Apple fullName when SIWA sent it; otherwise editable). Optional square photo the user picks (Photos picker, clipped rectangle, not a circle). Saved on `users.displayName` / `users.image`. Caption: "apple sends a name once. edit if it's wrong."
2. **Persona** — one FieldSlab. Saved on `users.impPersona`.
3. **Vibe** — the closed tag set. Multi-select, at least one.
4. **Calendar** — granted / denied + `REBUILD BRIEF`. Device Imp or manual grid.
5. **Standing** — recurring busy windows that apply even when the calendar is empty. Example: weekdays 5P–12A. Edited here; stored on `users.standingBusy`. The solver treats them as busy.
   - Section head `STANDING`.
   - One sentence of type on ink (not a paper slab): "blocked even when the calendar is empty." Paper slabs are saved blocks and controls only.
   - Empty: type on ink "none yet. weekdays 5P–12A is a common one."
   - Saved blocks: paper label + ink `REMOVE`.
   - Editor: day chips, FROM/TO hours, lime `ADD BLOCK`.

Toggle: `SHARE EVENT NAMES` default off. Off is the privacy default. On lets the Device Imp include titles in the Brief `notes` field only — still no attendees, no locations.

## iMessage extension

### Compose (expanded, from the app drawer)

- Header above the field: label `PLOT`, then one lowercase line, `one sentence. imps pick a time.` That header is what keeps the FieldSlab below iMessage chrome — the first line of the prompt must not sit under the grabber.
- Prompt field on paper/ink. Placeholder: "sat afternoon, something outside".
- Optional: activity hint chips using the same vibe tags.
- Optional: `WHERE` FieldSlab. Placeholder: "dolores park, or skip". Stored as Place, not coordinates.
- `PLOT` BlockButton sends an `MSMessage` into the conversation and inserts the Plot on Convex.
- If the user is not signed in, the compose slab is Sign in with Apple first (shared session).
- Compose is only when no Plot message is selected. Tapping an existing bubble is the status drawer, not this form.

### Bubble (transcript)

- Compact / template (no app, or collapsed): Signal slab image **with no type in the top-leading corner** (iMessage stamps the app icon there). Caption is the status word (`PLOTTING` / `LOCKED` / `CANCELLED`); subcaption is the **plan** (proposed or locked slot as a monumental time, else the prompt). Never a generic `plot`.
- Live layout (app installed): first paint is a Signal slab from the **message itself** (status word + prompt on the URL). Do not wait for Convex — a live layout snapshot happens before auth, and ink compose on dark Messages reads as an empty bubble. Fill encodes status once the query lands (plotting `hot`, locked `lime`, cancelled `ink`). Payload is the plan: locked time, else proposed time, else the prompt. Counts as meta. Type starts after an icon-safe inset so the app icon does not cover `PLOTTING`.
- Tap the bubble: compact and expanded both stay on that Plot. Expanded is a status drawer — StatusSlab with the plan, counts, prompt if the payload is a time, then `OPEN IN APP`. Not compose. RSVP stays in the host Plot detail.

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
