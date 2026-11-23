---
version: 1
slug: "store-1-options-html"
primary_target: "store/1-options.html"
related_targets: ["store/2-how-it-works.html","store/3-add-profile.html","store/4-import.html","store/5-refused.html","store/promo-small.html","store/frame.css","docs/wordmark-light.svg","docs/wordmark-dark.svg"]
---

# Store screenshots and README wordmark

Scope: the five Chrome Web Store screenshots (`store/*.html`, rendered to `store/screenshots/`), the 440x280 small promo tile (`store/promo-small.html`, rendered to `store/promo/small-tile.png`) and the README wordmark (`docs/wordmark-*.svg`). Mode: Persuade for the screenshots and the tile, Read for the README header.

Audience: a developer on a small team deciding, from the store listing, whether to install an extension that handles a shared DEV-site password. Proof is the real options page (rendered from `extension/options/options.html` with `store/mock.js`), never a redrawn imitation; hosts are `example` domains only.

Chosen direction: Luna picked option B ("Violet field") from three, in Rubik over Atkinson Hyperlegible Next.

## Direction contract

THESIS: The icon's password field, blown up to a headline bar on a Gateway Violet field, frames the real extension at work; it refuses the category default of a pale gradient with a floating device mock.

OWN-WORLD: Drenched #6b4fbb ground; a white 36px-radius bar holding three violet dots and a Rubik SemiBold ink headline; #e4dcfb sublines with white emphasis; the light options page in a 14px-radius white frame bleeding off the bottom; flat, no shadows; white tiles with tinted chips for the diagram.

STORY: The visitor learns it removes the Basic Auth prompt on DEV sites, believes the password stays in the OS store because they see how, and sees setup, team presets and failure states before installing.

FIRST VIEWPORT: 1280x800. Bar at 72/64 to 1208/188; centred two-line subline at 216; page frame 198 to 1082 from 316, bleeding down, the page's own 1040px viewport at 85% so its full header shows and the crop lands in the gap above the password form (the page reads at about 12px, accepted: the bar carries the message, the page is proof). Screenshot 3 splits: lede left, dialog right at 80%. Screenshot 5 shares the subline row with the toolbar callout, subline left at 198, callout right at 1082. The 440x280 promo tile carries no page: the headline bar alone, sized to "No login prompt" (84px high, 24px radius, 18px dots, 30px type, 30px padding), centred above the name in Rubik SemiBold 30px Violet Soft, both legible at Google's half-size check.

FORM: B of three dealt by hand (A Settings, B Violet field, C Request log); seed: none (pinned) "I think I actually like B as-is (the original one you showed me) better."

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
