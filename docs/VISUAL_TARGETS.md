# Stage 0 — Visual Reference Targets

Open `docs/visual-targets.svg` in a browser for the low-fi mockup board, or read the specification below.

## Target A — Portrait HUD ergonomics
- Upper ~70% of the viewport is reserved for the 3D orbit view; ambient HUD tags float at the top.
- Primary action controls live in the lower arc: a floating four-slot dock and bottom sheets with 48px+ touch targets.
- Outside City: Back to Room pinned top-left; food + carrier chips top-center; drag-to-aim scatter on the 3D scene.
- Care Bench: 3D close-up remains visible and orbitable in the upper portion; mini-game controls sit in a thumb-reachable bottom sheet.
- Rescue Room: Play/Decorate pill, Flock, Store and Go Outside occupy the lower arc; room events appear as a compact top tray.

## Target B — Cel-shaded lighting and readable non-gore tells
- Shared 3-band nearest-filter gradient map + warm-ink (`#33261f`) inverted hulls.
- Room palette: honey wood, cream walls, coral accents, teal textiles, soft sky light.
- City palette: pale blue sky, sage foliage, warm sandstone paving, clear cyan water.
- Tells: coiled teal/cream fibers with a mild rosy toe tint; lowered wing pivot; tucked leg; puffed cheek + pale yellow plaque spots; gleaming metallic band. No blood, wounds, or gore.
- Vet wraps: teal stars, berry stripes, sunshine yellow — visible in the room until unwrap day.

## Target C — Style bans
- No muddy dark shadows or low-contrast murk.
- No flat unlit neon or clashing saturated blocks.
- No photoreal grit, grime, or graphic injury imagery.
- No tappable control under 44×44 CSS pixels.
- No HUD text over busy 3D without a solid or blurred backing plate.
- No auto-reload during triage; updates wait for a player tap.
