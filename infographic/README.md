# My Pigeon Rescue — interactive infographic overview (PDF source)

The deliverable is `My-Pigeon-Rescue-Overview.pdf` in the project root: an 18-page, A4, infographic-style overview of My Pigeon Rescue — By PigeonLife.org (v1.62, December 2026).

## What is interactive
- **100 internal jumps**: contents tiles, cover chapter links, footer Contents / Prev / Next buttons, page-number links, "Jump back in" list.
- **15 external links**: play the game, privacy policy, data deletion, GitHub issues, email (mailto) in three places, Palomacy donate page.
- **128 PDF bookmarks** generated from the page headings, plus document title metadata.
- Works in any standard PDF viewer (browser, Acrobat, Preview, mobile). No JavaScript is needed inside the PDF.

## Phone view
On screens up to 820px wide the same `index.html` becomes a phone view: one readable column with no fixed A4 height, larger type, stacked cards, swipeable screenshots, sideways-scrolling pay tables and big footer buttons. `phone.js` adds a fixed top bar (chapter progress + a **☰ Chapters** button) and a full-screen chapter sheet with Play, PDF and Top buttons. On wider screens the A4 pages sit centred on a warm backdrop. The printed PDF ignores `phone.css` (loaded with `media="screen"`) and `phone.js` (it matches `screen and (max-width: 820px)` only, so Chromium's print pass never builds the phone bar or swaps in phone wording).

- Hosted phone view (Freebuff Sites): https://pigeon-rescue-overview-id7g87-preview.freebuff.site (preview) and https://pigeon-rescue-overview-id7g87.freebuff.site (production, published Dec 26, 2026)
- Screenshots at 390 × 844: `preview-phone-cover.jpg`, `preview-phone-chapters.jpg`.
- To update the hosted copy, refresh `freebuff-sites-build-overview/assets/` (index.html, CSS, JS, breeds files, assets, PDF), then deploy its `manifest.json` with Freebuff Sites. Latest deploys: `ov-v161-prev-20261227` (preview) and `ov-v161-prod-20261227` (production) on Dec 27, 2026 (v1.61 page 18 version and test count).

## Review pass (Dec 25, 2026)
An external page-by-page review was checked against the game source. Fixed in `index.html` and the rebuilt PDF: page count wording, "every case unlocks a related Field Guide card" (22 cases share the 16 ailment/human-harm cards), Internal Worms' 75 RP at the clear, Epic Spin defined (12 pins → 150 RP + 1 Epic Spin; 20% gold Legendary / 40% blue Rare / 40% green Common), the 6th food row (Pigeon Grit · 35), water-course chips as "3 doses · 10 min each" etc., Partially Blind "cannot be released safely", mixed-origin bonded pairs (two wild ferals fly free, a feral bonded to a resident stays, pairs are adopted together), coo pages rebuilt on the stable hidden sex (no "unknown sex" band; a not-DNA-tested example bird already sounds male), Lineage split into bond rule + 30% trait odds, "4% rare wild morphs" + white-bird tell, US-law note, offline font credit, and "Public source on GitHub" (no licence yet). `gen-breeds.mjs` has a `PDF_COPY` override so the PDF says "Rare wild city morph." for Spread Black without touching the game. False alarms: page 10 never had LaTeX or "81 min", the GitHub URL text has no spaces, and the missing dots/dashes/arrows were text-extraction artifacts.

## Follow-up (Dec 26, 2026)
User decisions applied: US English in the PDF (colours/favourite/grey/centre/… → colors/favorite/gray/center/…), `spread_black` blurb is now "Rare wild city morph." in the game and the PDF (rarity label `rare`, matching the other 4% pool morphs), MIT `LICENSE` added so page 4 reads "Free & open on GitHub", sponsor email `Ngdingo@gmail.com` added on pages 17 and 18 (3 mailto links), test count updated to 539, and the page 8 phone screenshot was re-taken from the live fixed game (one adoption toast, no duplicate). `breeds-data.js` is generated from the game again with no PDF-only copy override.

## Safety claim fixes (Dec 26, 2026)
Safety-card claims were checked against the game code and real-world sources. Fixed in `index.html` and the rebuilt PDF: page 5 "Most safety cards are open from the start" (the emergency card unlocks at Level 4, hygiene at Level 2), the "Two lessons" line ("In the game, a diluted white vinegar spray cleans and Mite Mist treats feather mites. The game never uses bleach."), and page 14 "wire-mesh aviaries" plus "short joy flights inside the aviary". The matching Field Guide card copy changed in `src/data/fieldGuide.ts`.

## New game URL (Dec 26, 2026)
The game moved to the Freebuff site "My Pigeon Rescue": https://my-pigeon-rescue-bdy930.freebuff.site (preview: https://my-pigeon-rescue-bdy930-preview.freebuff.site). The old `this-game-fnkcme.freebuff.site` site is unpublished. Links on pages 17 and 18, the phone menu Play button, the privacy page and `PRIVACY_POLICY_URL` use the new address.

## Version refresh (Dec 26, 2026)
Page 18 now reads "Accurate to the live game (v1.55, December 2026)" and "609 tests, all passing" (was v1.38 and 539 tests), and `README.md` / this file say v1.55. The PDF was rebuilt (`My-Pigeon-Rescue-Overview.pdf`, 18 A4 pages, 5.72 MB, fonts embedded, text extractable, 100 internal + 15 external links, smallest free gap 92 px on page 15) and copied to both places: the project root and `freebuff-sites-build-overview/assets/`. The overview site preview and production were redeployed (`ov-v155-prev-20261226`, `ov-v155-prod-20261226`) and checked live: HTML shows v1.55 and 609 tests, and the hosted PDF matches the local file byte for byte.

## v1.59 byline refresh (Dec 27, 2026)
The game is now credited "By PigeonLife.org": the cover has a "By PigeonLife.org" pill under the title, page 2's kicker and all 17 page footers read "My Pigeon Rescue · By PigeonLife.org · Overview · Dec 2026", the page 17 About card says "made by PigeonLife.org" with a byline chip, the page 18 quote credit names PigeonLife.org, and page 18 now reads "Accurate to the live game (v1.59, December 2026)" and "623 tests, all passing" (was v1.58 and 619 tests). `README.md` / this file say v1.59. The PDF was rebuilt (`My-Pigeon-Rescue-Overview.pdf`, 18 A4 pages, 5.73 MB, fonts embedded, text extractable, 115 link annotations, no overflow, smallest free gap 92 px on page 15, 6,004,943 bytes, sha256 b1bea267a8bf7811…) and copied to both places: the project root and `freebuff-sites-build-overview/assets/`. The overview site preview and production were redeployed (`ov-v159-prev-20261227`, `ov-v159-prod-20261227`) and checked live: HTML shows v1.59, 623 tests and the byline, and the hosted PDF matches the local file byte for byte.

## v1.62 multi-platform HTML5 builds (Dec 27, 2026)
Facebook Instant Games is removed: the three HTML5 build modes (web PWA, portal, stripped) replace it, with `scripts/package-builds.mjs` writing `releases/` and running the preflight checks. Overview copy on pages 2 and 18 now names the web, portal (itch.io, Newgrounds, Game Jolt, Mayavoo) and stripped (Coolmath Games, Kongregate) editions instead of the Facebook build, and page 18 reads `(v1.62, December 2026)` and `609 tests, all passing`.
- `infographic/index.html`: page 2 rule "No sign-up, no tracking" and page 18 About/sponsor lines updated for the portal and stripped builds (sponsor credit stays off the stripped build); no links added or removed. Page 18 version and test count updated to v1.62 / 609 tests.
- The PDF was rebuilt (`My-Pigeon-Rescue-Overview.pdf`, 18 A4 pages, 5.73 MB, 6,005,140 bytes, sha256 feb99a4aff757ef3…, 115 link annotations, errors none, smallest free gap 92 px on page 15; 0 "Facebook" in the extracted text; the hosted overview copy was not redeployed in this step).

## v1.61 Facebook submission prep (Dec 27, 2026)
Store images, a Terms of Service page and listing doc updates for the Facebook Instant Games submission; no game logic or game copy changed.
- Images in `store-assets/` (all under Meta's 1 MB limit): `icon-800.png` (800×800 PNG, 775,782 bytes, resized from `icon-1024.png`; no text, no rounded corners); `cover-landscape-1200x630.png` (1200×630, 379,180 bytes; logo, tagline "A cozy 3D pigeon rescue game", byline "By PigeonLife.org" and hero art in a tilted card, all inside the 1000×500 center safe zone; no "Free" / "Play now" badges); `cover-square-1080x1080.png` (1080×1080, 589,863 bytes; recomposed square layout inside the 900×900 center safe zone); `banner-1200x400.png` (1200×400, 261,339 bytes; wide version of the landscape cover). `icon-1024.png` stays the app-level icon and `banner-1702x630.png` the Facebook Page cover.
- New `/terms` page: `public/terms.html` is a standalone page like `privacy.html` (no scripts, no outside assets; last updated December 27, 2026). It covers both versions: the game is not veterinary advice, save and reset, free play and the optional Palomacy donation link, acceptable use, ownership and MIT License for the code, outside links, no warranty, changes and contact. It links `/` and `/privacy`; `privacy.html` now has a "Terms of Service" footer link. `vite.config.ts` adds `/^\/terms/` to the service worker `navigateFallbackDenylist`; `scripts/zip-fb.mjs` keeps `terms.html` out of the Facebook ZIP; `hostgator/.htaccess` adds `RewriteRule ^terms/?$ terms.html [L]` and `package-hostgator.mjs` checks `terms.html` and the rule.
- `docs/FACEBOOK_APP_LISTING.md`: Live pages and section 1 add the Terms of Service URL `https://my-pigeon-rescue-bdy930.freebuff.site/terms` (Settings → Basic); section 5 now lists the 800×800 icon, landscape cover, square cover, 1200×400 banner and Terms page as ready, and keeps phone screenshots, gameplay video and the App Dashboard steps open. No listing copy changed.
- Page 18 now reads "Accurate to the live game (v1.61, December 2026)" and "634 tests, all passing" (was v1.60 and 629 tests); `README.md` / this file say v1.61. New `tests/v161.test.ts` (5 tests) locks the Terms page, store image sizes, FB exclusion, host rules and listing doc; `tests/fbBundle.test.ts`, `tests/hostgator.test.ts`, `tests/v151.test.ts` and `tests/v160.test.ts` were updated for the new file and version.
- Checks: `npm run typecheck` passes; `npx vitest run` 61 files / 634 tests pass; `npm run test:interaction` 22/22 checks pass; FB ZIP 40 files (2,034,868 bytes; no `terms.html`, `privacy.html` or manifest); HostGator ZIP 46 files (2,053,670 bytes; includes `terms.html` and the new `.htaccess` rule); web build `assets/index-BfbeugY6.js` 1,522,730 B, `assets/index-oRntrq0T.css` 175,105 B, precache 48 entries.
- The PDF was rebuilt (`My-Pigeon-Rescue-Overview.pdf`, 18 A4 pages, 6,004,857 bytes, sha256 ba3b1065adc44648…, 115 link annotations, errors none, smallest free gap 92 px on page 15) and copied to both places: the project root and `freebuff-sites-build-overview/assets/`. Page 18 was rendered and viewed: layout fine.

## v1.60 review fixes (Dec 27, 2026)
A second page-by-page review of the v1.59 PDF was checked against the game source and the live files. Fixed in `index.html`, `src/data/breeds.ts` and the rebuilt PDF:
- Health wording (kept the game rule, fixed the overview): page 6 now says "Wrong guesses and slips cause a small, gentle dip (at most −5 Health, −8 Happiness). Health never drops below 5." and its pay table says "Mini-game slips give a small, gentle dip only." Page 3 says "Slips cause a small, gentle dip only — never death." and page 8 says "small, gentle dip (−5 Health, −8 Happiness)". The game applies −5 Health and −8 Happiness for a wrong diagnosis, Health clamps at 5, the harshest mini-game slip is −5 Health, and finishing care sets Health to 100%. The old "never cost Health" / "never hurt Health" / "Slips only dip Happiness" lines were wrong and are gone.
- Homing Pigeon blurb (page 13) tightened in the game and the overview: "Found exhausted after getting lost during a race — rescued here, never raced." `breeds-data.js` was regenerated with `gen-breeds.mjs`.
- Copy: "Synthesized live" (page 15); "Sponsorship inquiries" and lowercase `ngdingo@gmail.com` on pages 17 and 18 (mailto links match); Partially Blind and Blind Pigeon both read "cannot be released safely. Release locked." (page 11).
- Already correct in v1.59 (re-checked, no change needed): Spread Black is Rare with "Rare wild city morph." and Red Bar says "soft gray coat" (page 12); page 3 already says "max 200 RP/day"; page 8 already renders egg → squab → fledgling → adult; the page 18 visible text is `github.com/dingod420/MyPigeonRescue/issues` with no space and all 3 link annotations use `https://github.com/dingod420/MyPigeonRescue/issues`; the GitHub repo is public with the MIT license.
- Page 18 now reads "Accurate to the live game (v1.60, December 2026)" and "629 tests, all passing" (was v1.59 and 623 tests); `README.md` / this file say v1.60. New `tests/v160.test.ts` (6 tests) locks the wording, breed data, US copy and link checks.
- The PDF was rebuilt (`My-Pigeon-Rescue-Overview.pdf`, 18 A4 pages, 5.73 MB, 6,004,860 bytes, sha256 5710db188e1d0e36…, 115 link annotations, errors none, smallest free gap 92 px on page 15) and copied to both places: the project root and `freebuff-sites-build-overview/assets/`. Rendered pages 3, 6, 8, 11, 13, 15, 17 and 18 were viewed: layout fine, no overflow.
- Facebook build check: the v1.60 Instant Games ZIP (40 files) has no external link to PigeonLife.org and no clickable pigeonlife.org URL (the byline is plain text only), and no support links, mailto or Palomacy text. The live URL stays `https://my-pigeon-rescue-bdy930.freebuff.site`; `this-game-fnkcme` appears only in historical notes.
- The overview site preview and production were redeployed (`ov-v160-prev-20261227`, `ov-v160-prod-20261227`) and checked live: HTML shows v1.60 and 629 tests, and the hosted PDF matches the local file byte for byte.

## v1.58 refresh (Dec 26, 2026)
A short Play section was added to the bird life page: "Tap 🌿 Play on a bird's card to tug a twig together in a short tug-of-war mini-game." Page 18 now reads "Accurate to the live game (v1.58, December 2026)" and "619 tests, all passing" (was v1.57 and 614 tests), and `README.md` / this file say v1.58. The PDF was rebuilt (`My-Pigeon-Rescue-Overview.pdf`, 18 A4 pages, 5.72 MB, fonts embedded, text extractable, 115 link annotations, no overflow, smallest free gap 92 px on page 15, 6,000,949 bytes, sha256 4319724a7d9c68d0…) and copied to both places: the project root and `freebuff-sites-build-overview/assets/`. The overview site preview and production were redeployed (`ov-v158-prev-20261226`, `ov-v158-prod-20261226`) and checked live: HTML shows v1.58 and 619 tests, and the hosted PDF matches the local file byte for byte.

## v1.57 refresh (Dec 26, 2026)
Page 18 now reads "Accurate to the live game (v1.57, December 2026)" and "614 tests, all passing" (was v1.56 and 609 tests), and `README.md` / this file say v1.57. Only that page 18 text changed. A breed re-check confirmed that all 35 breeds in the overview (18 wild + 17 domestics & fancy) are the game's own 35 `MORPHS` entries: `gen-breeds.mjs` reads `src/data/breeds.ts`, and all 35 ids and names match. The PDF was rebuilt (`My-Pigeon-Rescue-Overview.pdf`, 18 A4 pages, 5.72 MB, fonts embedded, text extractable, 100 internal + 15 external links, smallest free gap 92 px on page 15, sha256 700942de816cf181…) and copied to both places: the project root and `freebuff-sites-build-overview/assets/`. The overview site preview and production were redeployed (`ov-v157-prev-20261226`, `ov-v157-prod-20261226`) and checked live: HTML shows v1.57 and 614 tests, and the hosted PDF matches the local file byte for byte.

## Pages
1. Cover (clickable chapter map) · 2. Contents · 3. At a glance · 4. Purpose · 5. Education: the Field Guide · 6. Rules of the sanctuary · 7. How to play: the rescue loop · 8. How to play: Care Bench & after-care · 9. Ailments: injuries & accidents (9 cases) · 10. Ailments: illnesses, parasites & digestion (7 cases) · 11. Ailments: lasting quirks & human harm (6 cases) + the three exits · 12. Breeds: the wild city flock (18) · 13. Breeds: lost domestics & fancy showbirds (17) · 14. Our stance on pigeon rescue & education · 15. Every pigeon has its own coo · 16. Personality, pastimes & actions · 17. About & sponsorship opportunities · 18. Link hub & credits.

## Files
- `index.html`, `style.css` — the 18 pages and all print styling (A4, page breaks, fonts).
- `phone.css`, `phone.js` — screen-only phone view (≤ 820px): single-column layout, fixed top bar, chapters sheet.
- `breeds-data.js` — generated from `src/data/breeds.ts` by `gen-breeds.mjs` (35 breeds: names, blurbs, rarities, colours, weights, breed traits).
- `breeds.js` — draws each breed tile as an SVG pigeon from the real in-game palette and breed add-on (bars, checkers, pied, lacing, fantail, hood, crest, muffs…), and fills the coo-page avatars.
- `assets/` — real game screenshots and store banner, two AI-assisted illustrations (`stance.png`, `indiv.png`), and the web fonts (Fredoka, Nunito, Noto Color Emoji).
- `build.mjs` — loads `index.html` in headless Chromium (playwright-core) and prints the PDF, per-page previews and an overflow report.
- `gen-breeds.mjs` — rebuilds `breeds-data.js` if `src/data/breeds.ts` changes.

## Rebuild
```bash
node infographic/gen-breeds.mjs          # only when breeds.ts changes
PLAYWRIGHT_BROWSERS_PATH="$HOME/.cache/ms-playwright" node infographic/build.mjs
```
`build.mjs` needs `playwright-core` and a Chromium headless shell. On a minimal Linux image Chromium also needs system libraries (fontconfig, glib, nss, gtk deps); on a normal desktop or CI image with Playwright installed it runs as is.

## Facts used (all from the repo)
- 22 rescue cases, finish styles, after-care options and payouts: `docs/AILMENT_OUTCOMES.md` (checked by `tests/ailmentOutcomes.test.ts`).
- Field Guide cards: `src/data/fieldGuide.ts` (32 cards, titles and themes).
- Safety stance: `SAFETY_STANCE_LINE`, `SAFETY_STANCE_SHORT` and the `safety_stance` / `native_wildlife` / `indoor_hazards` cards in `fieldGuide.ts`.
- Coo voices: `src/systems/coos.ts` (pitch ranges, note lengths, 2–3 notes, rhythms, gaps, room chorus limits).
- Personalities, pastimes, names, favourites, breeds: `src/data/breeds.ts`; traits and lineage: `src/data/balance.ts`, `src/systems/genetics.ts`; actions: `src/engine/pigeonRig.ts`.
- Settings (sound sliders, reduced motion, save code): `docs/FEATURES_AND_HOW_TO_PLAY.md` and `src/ui/modals.ts`.
- Support links: `src/data/supportLinks.ts` (Palomacy, 501(c)(3), EIN 87-2836252) and `docs/FACEBOOK_APP_LISTING.md`.
- Sponsor principles follow the listing guardrails: no ads, sponsor never changes care or rewards, web build only, no funds handled in-game. The sponsorship section is labelled as a proposal; no sponsor programme is live today.

## Notes
- Breed cards are colour-and-trait drawings from the game's data, not 3D renders; the 3D game look appears in the screenshots (pages 3, 7, 8) and section art.
- To update numbers (cases, breeds, payouts), edit `index.html` (and `docs/AILMENT_OUTCOMES.md` when the game changes), then rebuild and check the `free=` output: keep every page above ~90 px so nothing crowds the footer.
