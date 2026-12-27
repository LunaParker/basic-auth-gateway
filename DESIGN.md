---
name: Basic Auth Gateway options page
description: A calm settings page in the manner of the browser's own settings - hairline cards, one violet for actions, status stated plainly.
colors:
  action-violet: "#6b4fbb"
  action-violet-dark: "#b8a4f4"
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
  caution-amber: "#a35800"
  caution-amber-tint: "#fef7e0"
  scrim: "rgba(32, 33, 36, 0.6)"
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
  scrim-dark: "rgba(0, 0, 0, 0.6)"
  violet-soft: "#e4dcfb"
  violet-tint: "#f1edfd"
  badge-red: "#b3261e"
typography:
  brand-display:
    fontFamily: "Rubik, sans-serif"
    fontSize: "42px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.015em"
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
  store-lede:
    fontFamily: "Rubik, sans-serif"
    fontSize: "30px"
    fontWeight: 400
    lineHeight: 1.35
  store-tile-title:
    fontFamily: "Rubik, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.2
  store-subline:
    fontFamily: "Rubik, sans-serif"
    fontSize: "22px"
    fontWeight: 400
    lineHeight: 1.45
  store-note:
    fontFamily: "Rubik, sans-serif"
    fontSize: "19px"
    fontWeight: 400
    lineHeight: 1.5
  store-body:
    fontFamily: "Rubik, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.4
  store-mono:
    fontFamily: "'SF Mono', Menlo, ui-monospace, monospace"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  field: "4px"
  card: "8px"
  chip: "14px"
  badge: "12px"
  store-bar: "36px"
  store-tile: "24px"
  store-callout: "20px"
  store-frame: "14px"
  store-badge: "5px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
components:
  button-primary:
    backgroundColor: "{colors.action-violet}"
    textColor: "{colors.on-action}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    padding: "0 16px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.card}"
    textColor: "{colors.action-violet}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    padding: "0 16px"
    height: "36px"
  button-secondary-hover:
    backgroundColor: "{colors.card-head}"
  button-disabled:
    backgroundColor: "{colors.card}"
    textColor: "{colors.mute}"
    rounded: "{rounded.field}"
    padding: "0 16px"
    height: "36px"
  button-primary-disabled:
    backgroundColor: "{colors.card}"
    textColor: "{colors.mute}"
    rounded: "{rounded.field}"
    padding: "0 16px"
    height: "36px"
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
  input-readonly:
    backgroundColor: "{colors.card-head}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "0 12px"
    height: "36px"
  input-invalid:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "0 12px"
    height: "36px"
  textarea:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    typography: "{typography.code}"
    rounded: "{rounded.field}"
    padding: "7px 12px"
  dialog:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    width: "min(32rem, 100vw - 32px)"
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
  paused-alert:
    backgroundColor: "{colors.caution-amber-tint}"
    textColor: "{colors.caution-amber}"
    rounded: "{rounded.field}"
    padding: "8px 12px"
---

# Design System: Basic Auth Gateway options page

## Overview

**Creative North Star: "The Settings Page"**

A category-standard settings page, built to the craft level of the browser's own settings. It states status plainly and refuses ornament and any metaphor a reader would have to learn. White page (graphite in dark), cards with a hairline border and soft radius, rows divided by hairlines, one violet for actions, focus and links, grey secondary text. Colour carries meaning only: red for refusals, invalid fields and destructive actions, green for a connected host, amber for a trust caution.

Density is moderate and the page is read in passes: the status banner first, then each profile card's password state and last refusal, then the forms. The page is visited rarely, so every state is labelled in words; colour never works alone.

**Key Characteristics:**
- One violet (action, focus, links); semantic colours are state, never decoration.
- Cards with a tinted header band and hairline dividers; no shadows.
- System UI font throughout (the extension content security policy allows no web fonts); monospace only for ids, usernames and host rules.
- Every colour is a token with a dark-theme counterpart, switched by `prefers-color-scheme`.
- No motion beyond control state changes.

## Colors

A near-neutral grey and white palette with a single violet accent, shared with the toolbar icon, and three semantic tint pairs. Light values are listed first; the dark set maps role for role (frontmatter keys ending `-dark`).

### Primary
- **Gateway Violet** (#6b4fbb; dark #b8a4f4): primary button fill, links, focus rings, text on secondary buttons, text selection tint, form accent and caret, and the toolbar icon's tile. The dark value is lighter so it holds contrast on graphite; the primary label flips to graphite (#202124) there. Contrast: 6.07:1 on white and under a white label; dark 6.60:1 on the card and 7.40:1 under the graphite label.

### Neutral
- **Page White** (#ffffff; dark #202124): page background.
- **Card Surface** (#ffffff; dark #292a2d): cards, inputs, secondary buttons, neutral badges.
- **Header Band Grey** (#f8f9fa; dark #2f3033): card header band, info banner, button hover, read-only inputs.
- **Ink** (#202124; dark #e8eaed): body text.
- **Quiet Grey** (#5f6368; dark #9aa0a6): secondary text, labels, placeholders, descriptions, help lines and disabled button labels.
- **Hairline** (#dadce0; dark #3c4043): card and dialog borders, row dividers, chip and button borders, the profile footer rule, disabled button borders.
- **Scrim** (rgba(32, 33, 36, 0.6); dark rgba(0, 0, 0, 0.6)): the backdrop behind the add and edit dialog, the only overlay; it stands in for a shadow.
- **Field Stroke** (#80868b; dark #9aa0a6): input borders only, darker than the hairline so fields read as editable.

### Semantic
- **Refusal Red** (#c5221f; dark #f28b82) on **Red Tint** (#fce8e6; dark #3c2a29): refusals, missing password, problem banner and messages, the remove action, invalid fields and their error lines.
- **Connected Green** (#137333; dark #81c995) on **Green Tint** (#e6f4ea; dark #233b2c): a connected host and success messages.
- **Caution Amber** (#a35800; dark #fdd663) on **Amber Tint** (#fef7e0; dark #3c3420): a trust caution. Changed profiles in the import preview and their trust note, a new ID that may already have a stored password, and a paused profile with its reason. The light value holds 4.96:1 on the tint and 5.31:1 on white.

### Named Rules
**The Meaning-Only Colour Rule.** Red, green and amber appear only when they state something: refusal or destruction, connection or success, a trust change or a pause. A neutral state is grey, never tinted.

**The Words-Beside-Colour Rule.** Every tinted state also carries a text label (Paused, Refused, No password, Changes, the banner sentence). Colour is never the only signal.

## Typography

**Display / Body Font:** the platform UI font (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`)
**Mono Font:** `ui-monospace, "SF Mono", Menlo, Consolas, monospace`
**Brand Display Font:** Rubik SemiBold (600, OFL), for the README wordmark and the store screenshots only. The options page never uses it: the extension's content security policy allows no web fonts.

**Character:** Plain and platform-native, the way the browser's own settings read. Weight 500 gives hierarchy; size steps are few.

### Hierarchy
- **Title** (500, 20px, 1.45): page title in the 56px top bar.
- **Headline** (500, 16px, 1.45): card headings and the dialog title.
- **Body** (400, 14px, 1.45): default text, inputs, buttons (500).
- **Label** (400, 12px): field labels, fact terms, list labels, help and error lines, badges (500).
- **Code** (400, 12.5px mono): profile ids, usernames, host rules, host chips; the dialog's ID, username and hosts fields use 13px.

### Named Rules
**The Mono-For-Machine-Text Rule.** Monospace marks values the reader might copy or compare (ids, usernames, host rules); never headings or prose.

## Layout

A single centred column, `max-width` 62.5rem, 16px side padding, 20px above and 48px below. A 56px top bar holds the title over a hairline. Cards stack with a 14px gap. Inside a card, the body pads 14px 16px 16px.

The facts grid is four equal columns with the first fact (user) spanning two, 12px by 20px gaps; terms are small grey labels above values, so values align on a common baseline across cards. The forms grid is auto-fill columns with a minimum of 18rem (or half the width), 16px by 20px gaps, set off by a hairline above; auto-fill keeps the lone password form at half width. Below 40rem the facts collapse to one column. The profile footer sits under a hairline (16px above, 12px padding). The dialog is min(32rem, 100vw - 32px) wide, padded 20px, with 14px between field groups. Lede text is capped at 40rem. Spacing runs on 4, 8, 12, 16, 20.

## Elevation & Depth

Flat. There are no shadows, the dialog included: it takes a hairline border over a scrim backdrop. Depth is tonal and linear: the header band is a slightly darker grey than the card body, and hairlines separate cards and rows. In dark mode the card surface is lighter than the page. State changes (hover, armed, focus) alter fill, border or outline, never lift.

### Named Rules
**The Hairline-Not-Shadow Rule.** Separate surfaces with a 1px hairline and a tonal step. Do not add shadows.

## Shapes

Soft but restrained. Cards and banners use 8px; the card header band follows with 8px top corners so it sits inside the border. Inputs, textareas, buttons, the caution note and the paused and refusal alerts use 4px; the dialog uses 8px like the cards. Badges are 12px and host chips 14px pills. The banner status marker is a 10px CSS circle. Borders are always 1px and solid.

## Components

### Buttons
- **Shape:** 4px radius, 36px high, 16px side padding, 14px weight 500, no wrap.
- **Primary:** Gateway Violet fill, white label (graphite in dark); hover brightens by 8%. One per form: Save password, Import and allow these hosts, and the dialog submit (Add profile, Save changes; "Saving…" while pending).
- **Secondary:** card surface, hairline border, violet label; hover fills with the header band grey (Add profile, Import preset…, Export all, Edit, Export, Cancel).
- **Disabled:** card surface, hairline border, grey label, not-allowed cursor, no hover change. A disabled primary goes grey too, so it never reads as available (Export all with no profiles, the dialog Cancel while saving).
- **Danger (two-click remove):** card surface, red label. First click arms it: red tint fill, red border, label changes to "Click again to remove", and it disarms after 5 seconds. The second click removes.
- **Focus:** 2px violet outline with a 2px offset on buttons and links.

### Cards / Containers
- **Corner Style:** 8px; 1px hairline border; no shadow.
- **Header band:** header grey, 12px 16px padding, hairline below, heading left and badges right, space between.
- **Body:** 14px 16px 16px padding. Profile cards show a heading with the id in mono beneath, the paused alert when the profile is paused, a facts grid, labelled read-only host lists, the forms grid, then a footer under a hairline holding Edit, Export and Remove profile with a status line for add, edit and export messages. The top card is headed "Profiles" and carries Add profile, Import preset… (opens a hidden file input) and Export all.

### Badges
Pill, 12px weight 500, 2px 10px padding. **Neutral** (New, No change): card surface, hairline border, grey text. **Bad** (Refused, No password): red on red tint, no border. **Warn** (Paused, Changes): amber on amber tint. In a profile header the order is Paused, Refused, No password. **Good**: green on green tint, defined in the stylesheet but not currently used by the page.

### Status banner
Full-width row, 8px radius, 10px 16px padding, with a 10px dot in the current text colour. Info (checking): grey on header grey. Ok (connected): green on green tint. Problem: red on red tint. It is a polite status region; text always names the state. When the helper program is missing or doesn't match, the sentence carries one violet link to the download page; the sentence and link wrap as one block beside the dot.

### Host chips
Wrapping row, 6px gaps. Each chip is a 14px pill with a hairline border, 2px 10px padding, mono 12.5px host rule; chips are read-only (hosts change in the dialog). An empty group is hidden, and a profile with no preset hosts titles its list "Hosts". Lists are titled with a 12px grey list label.

### Inputs / Fields
- **Style:** 36px high, 12px side padding, 1px field-stroke border, 4px radius, card surface, 14px.
- **Label:** a 12px grey label above, 4px gap; the input and its submit button sit in one row (8px gap), input flexing.
- **Focus:** border turns violet and a 2px violet outline is drawn inset (-1px offset).
- **Placeholder:** grey at full opacity.
- **Read-only:** header band grey fill with a hairline border (the profile ID when editing).
- **Invalid:** red border, and a red focus outline in place of violet.
- **Textarea:** same stroke, radius and focus as the input, 13px mono, 6.5rem minimum, resizes vertically only.

### Add / edit dialog
A native `<dialog>`, flat like the cards: 1px hairline border, 8px radius, no shadow, scrim backdrop, min(32rem, 100vw - 32px) wide. A 16px/500 title, then field groups (Name, ID, Username, Hosts, Password), each a 12px grey label, the control, a 12px red error line, then a 12px grey help line; empty lines take no space. A message line sits between the groups and the buttons, outside the part that goes inert, so a failed save is announced. Cancel (secondary) and the primary submit sit bottom right. While saving, the field groups go inert, the submit reads "Saving…", Cancel is disabled and Escape is held; afterwards focus returns to the first invalid field or the submit.

### Paused alert
A paused profile answers no login challenge until the user finishes something, and the alert says so at the top of its card body, above the refusal alert and the facts grid, with 12px below. Amber on amber tint, 4px radius, 8px 12px padding, no border; a wrapping row with 8px by 12px gaps, the text flexing from 20rem. The text opens with "Paused" and gives the reason in words (the last password save failed, a password is already stored under this ID on this computer, or the credential store couldn't be checked) and how to finish. When a stored password is known to exist, a secondary Use stored password button sits beside the text and wraps beneath it on a narrow card. It pairs with the amber Paused badge in the header.

### Access alert
The same amber alert, above the paused one, when the browser doesn't let the extension work on some or all of a profile's hosts. The text opens with "No access" or "Partial access" and says what that stops, with a secondary Allow access button beside it. It pairs with an amber Needs access badge.

### Facts grid
Definition list of small grey terms over values (Username, Password, Last refusal), wrapping long values anywhere; the refusal fact is hidden when there is none and a red refusal alert (4px radius, red on tint) appears above the grid when one exists.

### Import preview rows
A list under a top hairline, rows divided by hairlines, 10px vertical padding. Each row: a head (profile name weight 500, then a badge for New, No change or Changes), a grey detail line with inline mono code, and, for a changed profile, an amber caution note (6px 10px, 4px radius) stating the hosts that will receive the stored password, any username change, and the trust warning. A new profile whose ID may already have a stored password gets the same amber caution, saying it starts paused until the user uses that password or sets a new one, or that the credential store couldn't be checked when the host is unavailable. Actions (primary Import, secondary Cancel) follow with a 12px gap.

### Messages
Inline text under forms and in the profile footer: green for success, red for problems, announced through status or alert regions; empty messages take no space.

### Toolbar icon
A white password field holding three dots, on a Gateway Violet tile (7/32 corner radius); it pictures the prompt the extension answers. The same tile serves both toolbar themes, and the red `!` badge sits over its bottom-right corner. 32, 48 and 128 render from `icon/icon.svg` (128 is 96px art inside 16px of clear padding, as the store asks); 16 has its own pixel-snapped drawing, `icon/icon-16.svg`, so the dots stay crisp 2px squares. `icon/render.sh` writes the PNGs to `extension/icons/`.

## Brand and Store Art

Outside the options page, Gateway Violet becomes the ground rather than the action colour, and Rubik carries the name. The page's own rules (violet for actions, system font, no shadows) still hold inside every screenshot, because the screenshots show the real page.

### Wordmark
The 64px icon, an 18px gap, then "Basic Auth Gateway" in Rubik SemiBold at 36px with -0.015em tracking, its cap height centred on the icon. The text is Gateway Violet on light backgrounds and the dark violet (#b8a4f4) on dark ones; the icon tile stays #6b4fbb in both. `icon/wordmark.py` sets the text as outlines, kerned by HarfBuzz, into `docs/wordmark-light.svg` and `docs/wordmark-dark.svg`, because GitHub renders README images without web fonts. The README picks between them with `<picture>` and `prefers-color-scheme`, and its alt text carries the name.

### Store screenshots
1280 by 800, rendered by `store/render.sh` from `store/[0-9]-*.html`. Each sits on a full Gateway Violet field under a white headline bar: 36px radius, three 26px violet dots, the headline in Rubik SemiBold 42px ink. It is the icon's password field at headline scale. A centred two-line subline follows in Violet Soft (#e4dcfb, 5.0:1 on the violet) with white emphasis. Below, the real options page (light theme, its own 1040px viewport at 85% zoom) sits in an 884px white frame with 14px corners, centred, bleeding off the bottom edge. The page's full header always shows, and the crop falls in a gap between rows, never through text. At that scale the page reads at about 12px, which is accepted: the bar carries the message and the page is the proof. The diagram centres its tiles and closing note as one block under the subline. The tiles are white with 24px corners, and every tile takes a two-line heading and a two-line detail, so all four match in height. Chips are Violet Tint (#f1edfd), green on green tint only for `200 OK`, and the stored password is drawn as the icon's three dots. The add-profile shot splits into a lede column and the dialog at 80%, because the dialog is taller than the space under the headline. `render.sh` captures that dialog first, in the page's own 695px layout at device scale 0.8, because a dialog inside a scaled iframe paints only partly in headless Chrome. In the refused shot, the subline aligns to the frame's left edge and shares its row with the toolbar callout on the violet. The callout is a white 20px-radius pill, not overlapping the frame, with the 16px icon at 2.5x, the extension's real badge (#b3261e, "!") and its real tooltip text. All art is flat, with no shadows, rings or gradients. Every host is an `example` domain, and the render pins `TZ` and `--lang` so dates come out the same on any machine.

### Small promo tile
440 by 280, rendered by the same `render.sh` from `store/promo-small.html` into `store/promo/small-tile.png`. It shows no page, only the headline bar on the violet field, sized to "No login prompt": 84px high with a 24px radius, 18px dots and 30px type, keeping the screenshots' bar proportions. The bar is centred above the name in Rubik SemiBold 30px Violet Soft. Both lines stay legible at the half size Google uses to check tiles.

## Do's and Don'ts

### Do:
- **Do** use Gateway Violet only for primary actions, focus, links and secondary button labels.
- **Do** pair every tinted state with a text label and keep each semantic colour to its one meaning.
- **Do** define every new colour as a light token with a dark counterpart and switch through `prefers-color-scheme`.
- **Do** separate surfaces with hairlines and the header band grey; keep cards flat.
- **Do** keep dialogs flat with a hairline and a scrim, and show a disabled control in grey with a not-allowed cursor.
- **Do** keep controls 36px high with a 4px radius, and 8px radius on cards and banners.
- **Do** show every trust-changing consequence in an amber caution before the user confirms, and make destructive actions two-step.
- **Do** use the system UI font and reserve monospace for ids, usernames and host rules.

### Don't:
- **Don't** let a disabled primary keep its violet fill.
- **Don't** add shadows, gradients or decorative motion; the page animates nothing beyond control states.
- **Don't** use red for anything but refusals and destruction, or green for anything but connection and success.
- **Don't** load web fonts or remote assets; the extension content security policy forbids them.
- **Don't** introduce a second accent colour alongside the violet.
- **Don't** show or imply a password value anywhere on the page.
