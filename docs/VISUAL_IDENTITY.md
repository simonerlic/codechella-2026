# Visual identity — Signal

Rivian vehicle OS × gen-z/alpha. **Color is structure. Type is hierarchy. Geometry is square.**

If a screen could be a screenshot from iOS Settings, a Dribbble glass card, or a rounded "chat bubble" mock, it is wrong.

## Layout law

Non-negotiable. Reviewers reject PRs that break these.

1. **Corner radius is 0.** `clipShape(Rectangle())`. No `RoundedRectangle`, no `Capsule`, no continuous-corner buttons, no squircle app-icon chrome inside the UI.
2. **No borders.** No `stroke`, no `overlay` hairlines, no `divider` as a 0.5pt line. Separation is a gap of background **or** two different fills butted flush.
3. **No shadows, no materials, no blur.** No `.shadow`, no `ultraThinMaterial`, no `glassEffect`.
4. **Full-bleed slabs.** The screen edge is a color field. Do not inset a card on a grouped background.
5. **System chrome is hostile.** Do not ship default `List` / `Form` grouped insets, default `NavigationTitle` large title with system font weight leftovers, default tab bar, default map pin. Replace or restyle until it obeys this file.
6. **Map annotations are squares.** 16×16 pt minimum, 24×24 preferred. No `MKPinAnnotationView`. Callouts are slabs, not balloons.
7. **One signal color per view.** A screen is ink or paper plus **one** of lime / hot / blue doing work. A plotting screen may be hot. A Down-on screen may be lime. Do not rainbow.

## Color

Name: **Signal**. Use these tokens only. Define them once in `Shared/Design/Signal.swift` (or equivalent) as `Color` + `UIColor`.

| Token | Hex | Swift name | Use |
|---|---|---|---|
| ink | `#0B0B0B` | `Signal.ink` | Primary fill, type on paper, cancelled |
| paper | `#F3EFE4` | `Signal.paper` | Background, type on ink, fields |
| lime | `#C8FF00` | `Signal.lime` | Down, go, live, Imp, locked |
| hot | `#FF2B1B` | `Signal.hot` | Plotting, you, alert, destructive |
| blue | `#3D8BFF` | `Signal.blue` | Friends, secondary people |
| mute | `#8A867A` | `Signal.mute` | Disabled, meta on paper |

Contrast:

- Type on `ink` or `hot` or `blue`: `paper` (not white).
- Type on `paper` or `lime`: `ink`.
- `mute` is only for meta on `paper`. Never put `mute` on `ink`.

Do not introduce gray-5, system blue, separator color, or brand gradients.

## Type

- Face: **SF Pro Display**.
- Width: `.width(.condensed)` on all display and label styles.
- Tracking: display −0.04 em, body −0.02 em, labels +0.08 em (uppercase).
- No custom bundled font in v1.
- No italic. Weight is the emphasis.

| Style | Size | Weight | Width | Tracking | Usage |
|---|---|---|---|---|---|
| `displayXL` | 64 | bold | condensed | −0.04em | times ("4P"), big status |
| `displayL` | 40 | bold | condensed | −0.04em | screen titles ("DOWN") |
| `title` | 24 | semibold | condensed | −0.03em | Plot names, section heads |
| `body` | 17 | regular | standard | −0.02em | sentences, Thread |
| `label` | 13 | semibold | condensed | +0.08em | uppercase chrome (`AGREE`) |
| `meta` | 13 | regular | standard | 0 | TTL, "4 people" |

Times: `displayXL` with a day token (`SAT`) in `label` stacked above or beside. Do not write "Saturday at 4:00 PM" as the hero.

Thread Imp names: `label`. Thread body: `body`.

## Space

4 pt grid.

| Token | Pt |
|---|---|
| `gutter` | 8 (visible paper/ink gap between sibling slabs) |
| `pad` | 16 (type inset inside a slab) |
| `padL` | 24 |
| `blockH` | 56 (BlockButton, single-line slab) |
| `blockH2` | 88 (status slab with two lines) |
| `chip` | 24 |

Flush is allowed: two slabs of different color with **0** gap. Same-color slabs must have a `gutter` or they read as one.

Safe area: slabs may go under the status bar (type must not). Bottom tab bar is a 56 pt ink or paper slab; content ends above it.

## Motion

- Duration **120ms**, timing `easeOut`.
- No `.spring`, no bounce, no symbol effects that pulse forever.
- Down toggle: the top slab **swaps fill** ink ↔ lime. Do not crossfade the map.
- Tab switch: instant. No sliding page curl.

## Components (allowed inventory)

Build these in `Shared/Design/`. Do not add a component to this list without a doc change.

### BlockButton

- Height `blockH`, radius 0, fill `ink` | `lime` | `hot`, label `label` in the contrasting type color.
- Full width of parent unless hugging a short verb in a horizontal pair (`AGREE` | `DECLINE` as two equal slabs, 0 gap, hot | ink).
- Pressed: invert (fill becomes the type color, type becomes the old fill) for the 120ms. No opacity dim.

### StatusSlab

- Height at least `blockH2`, full width.
- Fill encodes status: plotting `hot`, locked `lime`, cancelled `ink`, Down-on `lime`, Down-off `ink`.
- Content: `label` status word + `title` or `displayL` payload.

### ImpTranscript

- Not bubbles. Alternating full-width rows: `paper` on `ink` screen or `ink` on `paper` screen.
- Each row: `label` (imp name) then `body`.
- Tool/solver lines are `meta` ("solver: sat 16:00–18:00").
- No avatars. No timestamps per line; a `meta` day break is enough.

### MapChip

- Square `chip` pt, fill `hot` (you) or `blue` (friend).
- Optional initial in `label` if the square is ≥ 24 pt.
- Selected: the chip does not grow a border; a slab callout appears below/above, radius 0.

### PlotBubble (extension)

- Live layout is a StatusSlab. Same colors as Plot detail.
- Template/compact: a raster of a StatusSlab (asset or snapshot). Do not use the default `MSMessageTemplateLayout` image as a cartoon sticker.

### FieldSlab

- Text input: paper fill on ink screen (or ink on paper), `body` type, no rounded `TextField` background. Height `blockH` or taller for prompt.
- Placeholder in `mute`.

### TabBar

- Custom. Three equal slabs. Selected tab: `lime` fill + `ink` label. Unselected: `ink` fill + `paper` label (or the inverse if the screen is paper — pick one per app: **root tab bar is always ink with lime selected**).

### SwitchSlab

- The Down control is the top StatusSlab, not `Toggle`. The whole slab is the hit target.

## Copy in UI

From `docs/PRODUCT.md`: uppercase labels, lowercase sentences, no emoji in chrome, no `!`.

SF Symbols: allowed **as monochrome glyphs** inside slabs (calendar, map). Do not use them in circular fills. Prefer type over icons when the label is one word.

## Forbidden SwiftUI / UIKit (review fail)

```
.cornerRadius(          // any non-zero
RoundedRectangle(
Capsule(
.shadow(
.ultraThinMaterial
.thinMaterial
glassEffect
List {                  // unless .listStyle(.plain) AND fully restyled with zero separators
Form {
Divider()               // hairline
.border(
.overlay(Rectangle().stroke
MKPinAnnotationView
UITabBar appearance defaults left as-is
```

`NavigationStack` is allowed if the bar is hidden or replaced with a slab. `scrollEdgeEffectStyle` / liquid glass: off.

## Screen recipes

**Gate** — full ink. Centered `displayL` "PLOT" in paper. Bottom `BlockButton` lime "SIGN IN".

**Down off** — map full bleed. Top StatusSlab ink "DOWN". Tab bar ink.

**Down on** — same, top StatusSlab lime "YOU ARE DOWN" + `meta` TTL. Your chip hot.

**Plots** — paper screen. Stack of StatusSlabs, `gutter` 8.

**Thread** — ink screen. ImpTranscript paper/ink rows. Bottom action slabs if any.

**Compose (iMessage)** — ink. FieldSlab + lime `PLOT`.

## Asset notes

App icon (when we make one): square Signal slab, lime on ink, no rounded-rect *content* even though iOS will mask the icon. Wordmark not required on the icon; a square lime field is enough.

Do not generate marketing mockups that contradict this file. This file wins.
