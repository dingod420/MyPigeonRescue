# My Pigeon Rescue

**By PigeonLife.org**

A cozy, cel-shaded 3D rescue game about pigeons. Scout the city, bring sick and injured pigeons home,
treat them at the Care Bench, care for them in your rescue rooms, and help healthy birds back to the sky.

It runs in a phone or computer browser, installs to the home screen, and plays offline. It is free,
has no ads and no real-money purchases. Your sanctuary saves on your own device.

## Play now

- **Game (web):** https://my-pigeon-rescue-bdy930.freebuff.site
- **Privacy Policy:** https://my-pigeon-rescue-bdy930.freebuff.site/privacy
- **Terms of Service:** https://my-pigeon-rescue-bdy930.freebuff.site/terms
- **Overview site (phone friendly):** https://pigeon-rescue-overview-id7g87.freebuff.site
- **Overview PDF (18 pages):** [My-Pigeon-Rescue-Overview.pdf](My-Pigeon-Rescue-Overview.pdf)
- **HostGator copy (subdomain root, for example `play.pigeonlife.org`):** `npm run package:hostgator` builds `hostgator/My-Pigeon-Rescue-hostgator.zip`; see [hostgator/README.md](hostgator/README.md).
- **Facebook Instant Games:** `npm run package:fb` builds the upload ZIP at `fb-bundle/my-pigeon-rescue-instant-games.zip`.

## What is inside

- 22 rescue cases with real signs, treatments, after-care options and outcomes
- 35 pigeon breeds with their own colors, weights and traits
- 32 Field Guide cards on care and safety
- Rescue rooms, an outdoor aviary, decorations and room activities for the birds
- A gentle tug-of-war Play mini-game on every bird's card
- A gentle rescue and education stance: no racing, no releases, no bird sales
- Small daily rewards: Coo of the Day, golden feather hunts, combo chains and more
- Offline play and home-screen install as a PWA (web build)
- A Facebook Instant Games build that saves through Facebook player data

Version 1.0.0 (build v1.61) · December 2026 · MIT License

## A gentle game, not veterinary advice

My Pigeon Rescue is a game, not veterinary advice. Sick or injured real birds need a vet or a
licensed wildlife rehabilitator. The game's About page links to
**Palomacy** (Pigeon and Dove Rescue, a real 501(c)(3) nonprofit, EIN 87-2836252) for people
who want to help real pigeons: https://pigeonrescue.org/donate/

## How it is built

TypeScript, Three.js, Vite, vite-plugin-pwa and Vitest. There is no backend: the web build is
about 3.4 MB of static files and saves progress in the browser on the device.

```bash
npm install
npm run dev                 # local dev server on port 3000
npm test                    # Vitest
npm run typecheck           # tsc --noEmit
npm run test:interaction    # real-browser UI checks on dist/ (needs playwright-core and its Chromium headless shell, see scripts/interaction-test.mjs)
npm run build               # default web PWA build -> dist/ (Freebuff web copy)
npm run package:fb          # Facebook Instant Games ZIP -> fb-bundle/
npm run package:hostgator   # HostGator ZIP -> hostgator/
```

### Folder layout

| Path | What is there |
| --- | --- |
| `src/` | Game code: engine, scenes, UI, state and data |
| `public/` | Static files: icons, art, audio, `privacy.html`, `fbapp-config.json` |
| `tests/` | Vitest tests for game logic, copy, safety stance and builds |
| `infographic/` | Source of the 18-page overview site and PDF |
| `hostgator/` | `.htaccess`, upload steps and the HostGator ZIP output |
| `scripts/` | Packaging scripts for the Facebook and HostGator ZIPs, and the browser interaction test |
| `docs/` | Feature list, how to play, todo list, playtest checklist and more |

### Docs

- [Features and how to play](docs/FEATURES_AND_HOW_TO_PLAY.md)
- [Rescue cases and outcomes](docs/AILMENT_OUTCOMES.md)
- [Todo list and change history](docs/TODO.md)
- [Facebook app listing](docs/FACEBOOK_APP_LISTING.md)
- [Playtest checklist](docs/PLAYTEST_CHECKLIST.md)
- [Overview PDF source and rebuild guide](infographic/README.md)

## Privacy

The game has no accounts, no ads, no analytics and no tracking on the web. Progress stays in the
browser on your device. Read the full [Privacy Policy](https://my-pigeon-rescue-bdy930.freebuff.site/privacy).

## License

MIT © 2026 PigeonLife.org. See [LICENSE](LICENSE).
