# Glossary

These words are canonical. Agents use them in code, copy, schema comments, and board cards. Do not invent synonyms.

| Term | Meaning |
|---|---|
| **Plotting with Friends** | The product. App display name. Bundle-facing name may be `PlottingWithFriends`. |
| **Imp** | The user's agent. Always capitalized in UI labels (`IMP`). Lowercase in sentences ("your imp is talking"). Never "assistant", "bot", "AI", or "copilot". |
| **Device Imp** | The on-device half of an Imp. Apple Foundation Models + EventKit. Produces a Brief. Never talks to other Imps directly. |
| **Convoy Imp** | The Convex-hosted half of an Imp. `@convex-dev/agent` instance that negotiates inside a Plot. Only sees Briefs, never raw calendars. |
| **Brief** | Structured availability a Device Imp (or the user, manually) uploads to Convex. Busy intervals, free windows, constraints, vibe tags. Not a calendar export. |
| **Plot** | One attempt to get a group to do one thing. Created from the iMessage extension or the app. Has a prompt, participants, status, and an Imp thread. |
| **Prompt** | The human sentence that starts a Plot. Example: "saturday, outside, not dinner". Not an LLM system prompt. |
| **Down** | Opt-in, time-boxed live presence. You are free to hang *right now* and friends who have plotted with you can see a coarse location on the map. Not "available", "online", or "active". |
| **Lock** | A Plot moving from `plotting` to `locked` with a chosen slot (and optional activity). The plan is set. |
| **Slot** | A concrete time window `{ start, end }` in unix ms. Produced by the **solver**, not by an LLM. |
| **Solver** | Deterministic Convex function that intersects Briefs. The only thing allowed to pick times. |
| **Thread** | The durable Imp-to-Imp conversation for a Plot. Stored by `@convex-dev/agent`. Humans can read it. |
| **Friend** | Another user who has co-participated in at least one Plot with you (including Plots still `plotting`). Not a Contacts import, not a follower graph. |
| **Signal** | The visual identity name. Tokens live in `docs/VISUAL_IDENTITY.md`. |
| **Slab** | A full-bleed rectangular color field. The primary UI atom. Radius 0, no border. |
| **Chip** | A square map annotation for a Down friend. Not a pin. |
| **Bubble** | The iMessage compact/live view of a Plot. Still a slab, not a rounded iMessage card we restyle poorly. |
| **Host app** | The iOS application target. Tabs: Down, Plots, Imp. |
| **Extension** | The iMessage app extension target. Compose + live status. |
| **Standing block** | Recurring local-time busy window on the Imp (weekdays + start/end minutes). Always busy, independent of calendar. Stored on `users.standingBusy`. |
| **Place** | Optional text for where a Plot happens ("dolores park"). Not GPS, not an EventKit location, not Down. Stored on `plots.place`. |
| **App Group** | Shared container + keychain access group used so host and extension share Convex auth. |
| **Overseer** | The coordinating agent. Owns `BOARD.md` status `done`, doc changes, and spawning workers. |
| **Card** | One row in `BOARD.md` (`PWF-NNN`). The unit of work. |

## Status enums (do not extend without a doc change)

**Plot.status**

- `plotting` — Imps are working; no slot locked.
- `locked` — slot chosen; humans have a plan.
- `cancelled` — dead.

**plotParticipants.rsvp**

- `invited` — in the Plot, no Brief yet (or user unbound).
- `briefed` — Brief present for the Plot's window.
- `agreed` — accepted the current proposal.
- `declined` — out.

**Brief.source**

- `deviceImp` — Foundation Models + EventKit.
- `manual` — user-tapped availability grid.

**Presence**

- A presence document exists only while Down is on and `expiresAt` is in the future. Absence of a document means not Down.

## Things we are not

| Don't say | Say instead |
|---|---|
| event, hangout, meetup, session | Plot |
| availability payload, free/busy dump | Brief |
| chatbot, LLM call, agent log | Thread / Imp chat |
| sharing location, GPS, check-in | Down |
| confirm the time | Lock |
| iMessage activity / SharePlay | Extension (v1) |
