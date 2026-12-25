# Wave 1 Scope Freeze + Balance Sign-Off

## Playable loop
Rescue Room (pick loadsout at the front door) → Park Plaza (drag-to-aim scatter, scan tells, calm & towel-drop) → Rescue Room Care Bench (tare & weigh, inspect, ailment mini-game, recovery support, optional quarantine) → Rescue Room floor (feed, water hygiene, enrichment, twig nests, fegg swaps, unwrap day) → 100% healthy wild release + reward draw, or keep forever.

## Wave 1 feature list (frozen)
- City: Park Plaza with fountain curb, two benches, planters, sidewalks and three retry ledges (fountain lip, planter cap, bench back).
- Capture: shrinking-ring gentle towel drop; favorite-food calm boost; healthy mis-catch auto-release; missed sick bird moves to a retry ledge; carrier tiers 1–3; carrier-full swap flow.
- Foods: basic seed, safflower, peanuts, maple peas; NPC bread hazard with real nutrition tip.
- Ailments: Stringfoot, Injured Wing, Injured Leg, Canker (contagious), Banded Lost Domestic.
- Care Bench: 5 stages, calm meter, towel rest, weight-bound dropper, tool upgrades, patterned vet wraps.
- Room life: Play / Decorate, grid furniture, tile-swap screened windows with sunbeams, messes (10 cap), vinegar cleaning, liners, bowls, enrichment props (25 cap), fresh-toy novelty, trust, attitudes, pair bonding, eggs/feggs/squabs, Room 2.
- Meta: XP levels, RP, Enrichment Draws, Legendary Gacha with 10-spin hard pity, 5-release pity, Golden Feather Tokens and trade-in shelf, achievements, Field Guide, offline PWA.

## Not in Wave 1
Extra city zones, Wave 2 foods/ailments, aviary, weather, Photo Mode, custom music drop-in, `.glb` replacement, native wrappers, cloud saves, payments, ads, login, multiplayer, leaderboards.

## Starting balance (signed off; single source: `src/data/balance.ts`)
- Capture calming: favorite offered food +22 calm; matching thrown bait +10 calm; base success window 26% of ring width, +10% for favorite food.
- Heal timers: Stringfoot 10m; Wing 25m; Leg 25m; Canker 3 × 10m water check-ins; Banded 5m. Glucose + vitamin sip shaves 15%.
- Outcomes: Stringfoot 85% full heal / 15% stub-toe; Wing 75% / 25% wing droop; Leg 80% / 20% mild limp; Canker clears fully; Banded is always a permanent resident.
- Contagion: active play only; bowl flag after ~8s of a contagious floor bird near a bowl; 90s roll per healthy floor bird at 20%.
- Genetics: egg 15m active; fegg 45m active or 3.5h wall-clock shortcut; squab 20m active; fledgling 25m active; morph 50% / 40% / 10%; squab drains bowls 2×.
- Draws: release gives 1 Enrichment Draw with 10% (+5% High-Care) Gold Upgrade chance; every 5th release gives a Legendary spin; 10th Legendary spin guarantees an unowned entry; duplicates yield 15 (Legendary) / 3 (Enrichment) tokens; token shelf 50 / 80 / 10.
- Caps: 12 birds per room (hatching may show 13/12 Crowded with −10 Happiness offset), 10 messes, 25 loose props, 10 recent alumni.

## Acceptance checks
- Typecheck + Vitest + production build pass.
- Portrait and wide viewports start cleanly, render the 3D scenes, and run the core interactions.
- Offline service worker precaches the built bundle.
- Real 3–5 day playtests on physical iOS/Android phones are still required before public launch; see `docs/PLAYTEST_CHECKLIST.md`.
