# My Pigeon Rescue — Master Directive (Working Copy)

This repository implements **Wave 1 / v1.0** of My Pigeon Rescue from the full master directive supplied for this project.

## Locked Wave 1 Scope
- Two 3D scenes: **Outside City — Park Plaza** and **Rescue Room** (plus the Care Bench camera-zoom zone inside the room).
- **Room 1** (12-bird cap, starter resident **Pebble**) and unlockable **Room 2** (1,200 RP, isolated state, shared pantry / Toy Bin / tokens / unlocks).
- **4 playable foods** (`basic_seed`, `safflower`, `peanuts`, `maple_peas`) plus NPC **tourist bread hazard**.
- **5 rescue cases** on **4 reusable mini-game templates**: Stringfoot, Injured Wing, Injured Leg, Canker (contagious), Banded Lost Domestic.
- **Cel-shaded 3D** with 3-band toon gradient, warm-ink inverted-hull outlines, 100% procedural geometry and plumage textures.
- **PWA / offline-first**, versioned save, checksummed export/import, two-step reset.
- **Zero real-money monetization.**

## Permanent Non-Goals
No bird death, starvation death, euthanasia, gore, or cruelty imagery. No bleach or harsh chemical fumes. No runtime CSG wall cutting. No separate vet-clinic scene. No selective-breeding menu. No pay-to-win, energy gates, forced ads, or predatory gambling.

## Stage Plan
| Stage | Scope | Status |
|---|---|---|
| 0 | Scope lock, visual targets, balance sign-off | In repo (`docs/`) |
| 1 | Scaffold, state store, save, clock, toon helpers | Complete |
| 2 | Graybox core loop: City → Capture → Bench → Heal → Release → Draw | Complete |
| 3 | Full Wave 1 ailments, bench upgrades, contagion | Complete |
| 4 | Personalities, trust, bonding, genetics, decorating, Room 2 | Complete |
| 5 | Full food matrix, feggs, Free-Scatter props, draws, pity, tokens | Complete |
| 6 | Audio, Field Guide, particle pools, mobile budget, offline PWA | Complete |
| 7 | Balance and accessibility pass (manual device playtest remains for device owners) | Local QA complete; real-device playtest pending |
| 8 | Wave 1.0 build and installable PWA | Production build + preview; deployment left to owner |
| 9–12 | Post-launch waves, native wrappers, live ops | Extension points/stubs only |

## Extension Points
- `src/data/balance.ts` is the single source of tuning constants.
- Wave 3 Outdoor Aviary shell, weather looks, rain/snow particles and joy flights are live in `src/engine/roomScene.ts`, `src/engine/weatherSystem.ts` and `src/engine/aiDirector.ts`.
- `src/state/save.ts` holds forward-only migration chain logic for later schema versions.
- `src/engine/pigeonRig.ts` and `src/data/catalog.ts` isolate visuals from simulation for a future `.glb` art pass.

See `docs/V1_SCOPE.md`, `docs/VISUAL_TARGETS.md`, and `docs/V1_1_PARKING_LOT.md`.
