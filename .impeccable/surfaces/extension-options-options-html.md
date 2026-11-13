---
version: 1
slug: "extension-options-options-html"
primary_target: "extension/options/options.html"
related_targets: []
---

Scope: the extension's options page (extension/options/options.html), Operate mode. Audience: teammates who set it up once and return when the shared password rotates or a host needs adding. Job: see at once whether the host is connected and each profile has a password, then fix what is wrong.

## Direction contract

THESIS: The category standard, executed at the craft level of Chrome's own settings: a calm settings page that states its status plainly. It refuses ornament and any metaphor the reader would have to learn.

OWN-WORLD: White page (dark: neutral graphite), cards with a hairline border and soft radius, rows divided by hairlines, Google-settings blue for the primary action, focus and links; grey secondary text; red only for refusals and destructive actions, green only for a connected host. System UI font throughout, monospace only for host rules and ids.

STORY: She sees the host status banner, scans each profile card's password state and last refusal, sets a new password or adds a host, and imports a preset after reviewing exactly what will change.

FIRST VIEWPORT: Title and status banner at the top; an "Import a preset" card; then one card per profile with a header row (label, id, user), a status row (password, last refusal), the password form, hosts lists and the add-host form, with Remove profile as a quiet destructive button.

FORM: Category standard (canon), chosen by the owner; benchmark Chrome's own settings. seed:8cc6237ed6917a5e

Signature interaction: the import preview lists each profile as new or changed, and marks any existing profile whose hosts or username change before host access is requested. Motion: none beyond control state transitions.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
