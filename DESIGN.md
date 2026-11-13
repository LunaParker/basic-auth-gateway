---
name: Basic Auth Gateway options page
description: A calm settings page in the manner of the browser's own settings - hairline cards, one blue for actions, status stated plainly.
colors:
  action-blue: "#1a73e8"
  action-blue-dark: "#8ab4f8"
  on-action: "#ffffff"
  page: "#ffffff"
  card: "#ffffff"
  card-head: "#f8f9fa"
  ink: "#202124"
  mute: "#5f6368"
  hairline: "#dadce0"
  field-stroke: "#80868b"
  refusal-red: "#c5221f"
  refusal-red-tint: "#fce8e6"
  connected-green: "#137333"
  connected-green-tint: "#e6f4ea"
  caution-amber: "#b06000"
  caution-amber-tint: "#fef7e0"
  page-dark: "#202124"
  card-dark: "#292a2d"
  card-head-dark: "#2f3033"
  ink-dark: "#e8eaed"
  mute-dark: "#9aa0a6"
  hairline-dark: "#3c4043"
  refusal-red-dark: "#f28b82"
  refusal-red-tint-dark: "#3c2a29"
  connected-green-dark: "#81c995"
  connected-green-tint-dark: "#233b2c"
  caution-amber-dark: "#fdd663"
  caution-amber-tint-dark: "#3c3420"
typography:
  title:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "20px"
    fontWeight: 500
    lineHeight: 1.45
  headline:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.45
  body:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.45
  code:
    fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  field: "4px"
  card: "8px"
  chip: "14px"
  badge: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
components:
  button-primary:
    backgroundColor: "{colors.action-blue}"
    textColor: "{colors.on-action}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    padding: "0 16px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.card}"
    textColor: "{colors.action-blue}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    padding: "0 16px"
    height: "36px"
  button-secondary-hover:
    backgroundColor: "{colors.card-head}"
  button-danger:
    backgroundColor: "{colors.card}"
    textColor: "{colors.refusal-red}"
    rounded: "{rounded.field}"
    padding: "0 16px"
    height: "36px"
  button-danger-armed:
    backgroundColor: "{colors.refusal-red-tint}"
    textColor: "{colors.refusal-red}"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
  card-header:
    backgroundColor: "{colors.card-head}"
    textColor: "{colors.ink}"
    padding: "12px 16px"
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "0 12px"
    height: "36px"
  badge-neutral:
    backgroundColor: "{colors.card}"
    textColor: "{colors.mute}"
    rounded: "{rounded.badge}"
    padding: "2px 10px"
  badge-good:
    backgroundColor: "{colors.connected-green-tint}"
    textColor: "{colors.connected-green}"
    rounded: "{rounded.badge}"
    padding: "2px 10px"
  badge-bad:
    backgroundColor: "{colors.refusal-red-tint}"
    textColor: "{colors.refusal-red}"
    rounded: "{rounded.badge}"
    padding: "2px 10px"
  badge-warn:
    backgroundColor: "{colors.caution-amber-tint}"
    textColor: "{colors.caution-amber}"
    rounded: "{rounded.badge}"
    padding: "2px 10px"
  banner-info:
    backgroundColor: "{colors.card-head}"
    textColor: "{colors.mute}"
    rounded: "{rounded.card}"
    padding: "10px 16px"
  banner-ok:
    backgroundColor: "{colors.connected-green-tint}"
    textColor: "{colors.connected-green}"
    rounded: "{rounded.card}"
    padding: "10px 16px"
  banner-problem:
    backgroundColor: "{colors.refusal-red-tint}"
    textColor: "{colors.refusal-red}"
    rounded: "{rounded.card}"
    padding: "10px 16px"
  host-chip:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    typography: "{typography.code}"
    rounded: "{rounded.chip}"
    padding: "2px 10px"
  caution-note:
    backgroundColor: "{colors.caution-amber-tint}"
    textColor: "{colors.caution-amber}"
    rounded: "{rounded.field}"
    padding: "6px 10px"
---

# Design System: Basic Auth Gateway options page

## Overview

**Creative North Star: "The Settings Page"**

A category-standard settings page, built to the craft level of the browser's own settings. It states status plainly and refuses ornament and any metaphor a reader would have to learn. White page (graphite in dark), cards with a hairline border and soft radius, rows divided by hairlines, one blue for actions, focus and links, grey secondary text. Colour carries meaning only: red for refusals and destructive actions, green for a connected host, amber for a trust caution.

Density is moderate and the page is read in passes: the status banner first, then each profile card's password state and last refusal, then the forms. The page is visited rarely, so every state is labelled in words; colour never works alone.

**Key Characteristics:**
- One blue (action, focus, links); semantic colours are state, never decoration.
- Cards with a tinted header band and hairline dividers; no shadows.
- System UI font throughout (the extension content security policy allows no web fonts); monospace only for ids, usernames and host rules.
- Every colour is a token with a dark-theme counterpart, switched by `prefers-color-scheme`.
- No motion beyond control state changes.

## Colors

A near-neutral grey and white palette with a single Google-settings blue and three semantic tint pairs. Light values are listed first; the dark set maps role for role (frontmatter keys ending `-dark`).

### Primary
- **Settings Blue** (#1a73e8; dark #8ab4f8): primary button fill, links, focus rings, text on secondary buttons, text selection tint, form accent and caret. The dark value is lighter so it holds contrast on graphite; the primary label flips to graphite (#202124) there.

### Neutral
- **Page White** (#ffffff; dark #202124): page background.
- **Card Surface** (#ffffff; dark #292a2d): cards, inputs, secondary buttons, neutral badges.
- **Header Band Grey** (#f8f9fa; dark #2f3033): card header band, info banner, button hover.
- **Ink** (#202124; dark #e8eaed): body text.
- **Quiet Grey** (#5f6368; dark #9aa0a6): secondary text, labels, placeholders, descriptions.
- **Hairline** (#dadce0; dark #3c4043): card borders, row dividers, chip and button borders.
- **Field Stroke** (#80868b; dark #9aa0a6): input borders only, darker than the hairline so fields read as editable.

### Semantic
- **Refusal Red** (#c5221f; dark #f28b82) on **Red Tint** (#fce8e6; dark #3c2a29): refusals, missing password, problem banner and messages, the remove action.
- **Connected Green** (#137333; dark #81c995) on **Green Tint** (#e6f4ea; dark #233b2c): a connected host and success messages.
- **Caution Amber** (#b06000; dark #fdd663) on **Amber Tint** (#fef7e0; dark #3c3420): changed profiles in the import preview and their trust note.

### Named Rules
**The Meaning-Only Colour Rule.** Red, green and amber appear only when they state something: refusal or destruction, connection or success, a trust change. A neutral state is grey, never tinted.

**The Words-Beside-Colour Rule.** Every tinted state also carries a text label (Refused, No password, Changes, the banner sentence). Colour is never the only signal.

## Typography

**Display / Body Font:** the platform UI font (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`)
**Mono Font:** `ui-monospace, "SF Mono", Menlo, Consolas, monospace`

**Character:** Plain and platform-native, the way the browser's own settings read. Weight 500 gives hierarchy; size steps are few.

### Hierarchy
- **Title** (500, 20px, 1.45): page title in the 56px top bar.
- **Headline** (500, 16px, 1.45): card headings.
- **Body** (400, 14px, 1.45): default text, inputs, buttons (500).
- **Label** (400, 12px): field labels, fact terms, list labels, badges (500), small links.
- **Code** (400, 12.5px mono): profile ids, usernames, host rules, host chips.

### Named Rules
**The Mono-For-Machine-Text Rule.** Monospace marks values the reader might copy or compare (ids, usernames, host rules); never headings or prose.

## Layout

A single centred column, `max-width` 62.5rem, 16px side padding, 20px above and 48px below. A 56px top bar holds the title over a hairline. Cards stack with a 14px gap. Inside a card, the body pads 14px 16px 16px.

The facts grid is four equal columns with the first fact (user) spanning two, 12px by 20px gaps; terms are small grey labels above values, so values align on a common baseline across cards. The forms grid is auto-fit columns with a minimum of 18rem (two across when there is room), 16px by 20px gaps, set off by a hairline above. Below 40rem the facts collapse to one column and the forms follow their auto-fit minimum. Lede text is capped at 40rem. Spacing runs on 4, 8, 12, 16, 20.

## Elevation & Depth

Flat. There are no shadows. Depth is tonal and linear: the header band is a slightly darker grey than the card body, and hairlines separate cards and rows. In dark mode the card surface is lighter than the page. State changes (hover, armed, focus) alter fill, border or outline, never lift.

### Named Rules
**The Hairline-Not-Shadow Rule.** Separate surfaces with a 1px hairline and a tonal step. Do not add shadows.

## Shapes

Soft but restrained. Cards and banners use 8px; the card header band follows with 8px top corners so it sits inside the border. Inputs, buttons, file picker button and the caution note use 4px. Badges are 12px and host chips 14px pills. The banner status marker is a 10px CSS circle. Borders are always 1px; the only dashed border is the empty host chip.

## Components

### Buttons
- **Shape:** 4px radius, 36px high, 16px side padding, 14px weight 500, no wrap.
- **Primary:** Settings Blue fill, white label (graphite in dark); hover brightens by 8%. One per form: Save password, Import and allow these hosts.
- **Secondary:** card surface, hairline border, blue label; hover fills with the header band grey (Add host, Cancel).
- **Danger (two-click remove):** card surface, red label. First click arms it: red tint fill, red border, label changes to "Click again to remove", and it disarms after 5 seconds. The second click removes.
- **Focus:** 2px blue outline with a 2px offset on buttons and links.
- **Link button:** text-only, 12px, blue underline with 2px offset.

### Cards / Containers
- **Corner Style:** 8px; 1px hairline border; no shadow.
- **Header band:** header grey, 12px 16px padding, hairline below, heading left and badges right, space between.
- **Body:** 14px 16px 16px padding. Profile cards show a heading with the id in mono beneath, a facts grid, labelled host lists, the forms grid, then a footer row with Remove profile.

### Badges
Pill, 12px weight 500, 2px 10px padding. **Neutral** (New, No change): card surface, hairline border, grey text. **Bad** (Refused, No password): red on red tint, no border. **Warn** (Changes): amber on amber tint. **Good**: green on green tint, defined in the stylesheet but not currently used by the page.

### Status banner
Full-width row, 8px radius, 10px 16px padding, with a 10px dot in the current text colour. Info (checking): grey on header grey. Ok (connected): green on green tint. Problem: red on red tint. It is a polite status region; text always names the state.

### Host chips
Wrapping row, 6px gaps. Each chip is a 14px pill with a hairline border, 2px 10px padding, mono 12.5px host rule. The empty state is a dashed chip in the sans face and grey. Rule lists are titled with a 12px grey list label.

### Inputs / Fields
- **Style:** 36px high, 12px side padding, 1px field-stroke border, 4px radius, card surface, 14px.
- **Label:** a 12px grey label above, 4px gap; the input and its submit button sit in one row (8px gap), input flexing.
- **Focus:** border turns blue and a 2px blue outline is drawn inset (-1px offset).
- **Placeholder:** grey at full opacity. File input uses the secondary button look for its picker button (32px).

### Facts grid
Definition list of small grey terms over values (User, Password, Last refusal), wrapping long values anywhere; the refusal fact is hidden when there is none and a red refusal alert (4px radius, red on tint) appears above the grid when one exists.

### Import preview rows
A list under a top hairline, rows divided by hairlines, 10px vertical padding. Each row: a head (profile name weight 500, then a badge for New, No change or Changes), a grey detail line with inline mono code, and, for a changed profile, an amber caution note (6px 10px, 4px radius) stating the hosts that will receive the stored password, any username change, and the trust warning. Actions (primary Import, secondary Cancel) follow with a 12px gap.

### Messages
Inline text under forms: green for success, red for problems, announced through status or alert regions; empty messages take no space.

## Do's and Don'ts

### Do:
- **Do** use Settings Blue only for primary actions, focus, links and secondary button labels.
- **Do** pair every tinted state with a text label and keep each semantic colour to its one meaning.
- **Do** define every new colour as a light token with a dark counterpart and switch through `prefers-color-scheme`.
- **Do** separate surfaces with hairlines and the header band grey; keep cards flat.
- **Do** keep controls 36px high with a 4px radius, and 8px radius on cards and banners.
- **Do** show every trust-changing consequence in an amber caution before the user confirms, and make destructive actions two-step.
- **Do** use the system UI font and reserve monospace for ids, usernames and host rules.

### Don't:
- **Don't** add shadows, gradients or decorative motion; the page animates nothing beyond control states.
- **Don't** use red for anything but refusals and destruction, or green for anything but connection and success.
- **Don't** load web fonts or remote assets; the extension content security policy forbids them.
- **Don't** introduce a second accent colour alongside the blue.
- **Don't** show or imply a password value anywhere on the page.
