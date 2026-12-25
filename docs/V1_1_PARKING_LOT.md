# v1.1+ Parking Lot — status

Ideas parked during Wave 1 scope lock. Checked against the code at v1.31 (December 2026).
`[x]` = built and live. `[ ]` = still open.

## Built since Wave 1

- [x] **Extra city zones:** Rooftop Terrace, Train Station Steps and Winter Plaza are live (`src/data/cityZones.ts`). Winter Plaza has frosty pavers, weak fluffed-up birds, Sunflower Hearts as top bait, and the Ice Pigeon native breed.
- [x] **Hulled sunflower hearts and pigeon grit foods:** both are live pantry foods with a Field Guide card, city bait weights and room perks. Sunflower Hearts shave 3 minutes off recovery (once per case); Pigeon Grit speeds up an incubating egg by 30% (once per egg).
- [x] **Fluffed / respiratory cases, PMV wobble and the cat-bite teaching event:** live as `respiratory_infection` (fluffed posture), `pmv_wobble` (permanent Sanctuary Resident) and `puncture_vet` (urgent vet van return with a Field Guide badge).
- [x] **Extra fancy breeds:** King and Oriental Frill are live breeds and Mystery Rescue Crates.
- [x] **Extra paint swatches:** extra wall and floor swatches unlock with levels and work in Room 1 and Room 2.
- [x] **Seasonal loft decor:** live as four Store decor pieces, one for each real-world season (v1.32; see `docs/TODO.md`).
- [x] **Outdoor screened aviary:** live as the Outdoor Aviary (`aviary_1`), a sunny screened flight room for healthy grown-up Sanctuary Residents.
- [x] **Weather looks:** live as Aviary Weather in the Outdoor Aviary: Morning, Golden Hour, Dusk, Soft Rain and Snowfall. Cosmetic only, with weather-joy bird moods.
- [x] **Cloud save and manual save backup:** email cloud save exists (v1.23), but it is parked (`CLOUD_ACCOUNTS_ENABLED = false`) until the future login screen. Save code export/import and the two-step Restore backup save are live (v1.28).

## Still open

- [ ] **Custom/Suno music stems in `public/audio/`.** No stems or `manifest.json` ship. An optional custom-music hook exists in the code and `public/audio/README.txt`; the synth soundtrack plays by default.
- [ ] **Capacitor native wrappers.**
- [ ] **Haptics.**
- [ ] **QR save backup.**
- [ ] **Optional care-guide links** (the game has no external guide links).
- [ ] **Pigeon "loaf of the day" photo scrapbook** and other purely cosmetic ideas.

## Related open items

See `docs/TODO.md`:

- [ ] Login screen with **Login with Facebook** or **Play as guest** (planned).
- [ ] Cloud save live test on a real phone (parked until the login screen).
