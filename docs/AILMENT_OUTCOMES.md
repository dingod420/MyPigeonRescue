# My Pigeon Rescue — every rescue case, its care, and its after-care options

This list is checked against the code by `tests/ailmentOutcomes.test.ts`, which runs all 22 diagnosis cards through the real store (bench start → recovery timer or timed doses or vet van → completion → release / adoption / keep). The numbers below come from `src/data/ailments.ts`, `src/data/balance.ts` and `src/state/store.ts`.

## Three ways care finishes

| Finish style | Cases | What the player does | When it pays |
|---|---|---|---|
| **Final check-in** (at the Care Bench; unwrap day first for wrapped wings, legs and scrapes) | 16 | Tap the bird, then 🩺 Care Bench check-in (or the "Check-in ready" room reminder) when the timer ends | RP and +35 XP at bench start; outcome, +8 Happiness, Recovered pin, confetti/hearts and the next-step button when the check finishes |
| **Timed treated-water doses** (quarantine tote) | 4: Canker, Respiratory Infection, Coccidiosis, Internal Worms | Bench sets dose 1. Each later dose is a timed check-in (Care Bench or the room reminder, or the Outbreak checklist → Log check-in now) | RP (+35 XP) at bench start, except Internal Worms pays 75 RP at the clear. The last dose clears the bird, gives +10 Happiness, the Recovered pin and a confetti pop |
| **Avian vet van** (overnight, wall-clock, ticks offline) | 2: Cat-Bite / Puncture Emergency, Hit by Car | Bench mini-game calls the van. The bird leaves the room and returns by itself after 8 hours | RP and +35 XP when the van leaves. On return: +15 Happiness, +10 Trust, Recovered pin, confetti/hearts and its Field Guide badge |

**At every finish:** Health becomes 100%, the ailment and any wrap are removed, the contagious flag is cleared, the bird is back in its Rescue Room, and a toast names the outcome and what to do next. Every finished bird gets a **Recovered ✨ sticker** on its Flock Album pin (this audit added the pin for treated-water clears and vet returns, which had been missing).

## All 22 rescue cases

| Case | Care at the bench | Recovery | How it finishes | Outcome | After-care options |
|---|---|---|---|---|---|
| 🧵 Stringfoot | Warm soak, snip and lift each thread, dab dry | 10 min | Final check-in (toe check) | Mild intake: full heal. Severe: 85% full heal · 15% stub-toe quirk | Heal → **Release**. Stub toe → **Sanctuary Resident**: Find an adopter (pigeon expert + special-needs ready + home fits attitude) or keep |
| 🪽 Broken Wing | Towel, align wing, figure-8 wrap | 25 min + unwrap day | Unwrap, then final check-in | Mild: straight heal. Severe: 65% heal · 35% wing droop | Heal → **Release**. Droop → **Resident**: Find an adopter or keep |
| 🦵 Broken Foot / Leg | Towel cradle, align leg, padded splint, spiral wrap | 25 min + unwrap day | Unwrap, then final check-in | Mild: full heal. Severe: 70% heal · 30% mild limp | Heal → **Release**. Limp → **Resident**: Find an adopter or keep |
| 🩹 Open Wound (scrape) | Care Ointment, non-stick pad, gentle spiral wrap | 20 min + unwrap day | Unwrap, then final check-in | Always heals clean | **Release** |
| 🦠 Canker | Mouth swab, weight-set dropper, 3 swallow pulses, Anti-Canker Drops | 3 × 10 min treated-water doses; quarantine | Last dose check-in | Always clears clean and stops being contagious | Leave quarantine → **Release** |
| 💍 Banded Lost Domestic | Feather mask, scan band code, crop check + vitamin sip | 5 min settle | Final check-in (settle check) | Always a **Sanctuary Resident** (domestic lineage, no lasting quirk) | **Find an adopter** (any home that fits its attitude) or keep; Release stays locked |
| 🧫 Coccidiosis | Anti-Cocci Drops, first dose, 2 more timed refreshes + vinegar tray scrub | 3 × 8 min doses; quarantine | Last dose check-in | Always clears | Leave quarantine → **Release** |
| 🍋 Sour Crop (Yeast) | Antifungal Crop Drops (not antibiotics), slow swallow pulse, soft-bowl rest | 20 min | Final check-in | Always clears | **Release** |
| 🪶 Feather Mites | Mite Mist, part feathers and mist the specks | 15 min | Final check-in (mite check) | Always clears | **Release** (contagious flag clears at the check — fixed in this audit) |
| 🫧 Respiratory Infection | Broad-Spectrum Mix, warmth dial into the green zone, 3 timed doses | 3 × 10 min doses; quarantine | Last dose check-in | Always clears clean and stops being contagious | Leave quarantine → **Release** |
| 🌀 PMV / Neurological Wobble | Towel-bumper nest, slow hand-feeding rhythm, Glucose + Vitamins | 40 min | Final check-in (wobble check-up) | Always a **Sanctuary Resident** with a wobble (cannot fly; Release locked) | **Find an adopter** (special-needs ready + pigeon expert + home fits attitude) or keep |
| 🩹 Cat-Bite / Puncture Emergency | Gauze pressure, then call the urgent avian vet van | 8 h (bird is away) | Vet van returns on its own | Returns healthy, no lasting quirk | **Release** |
| 🕊️ Event-Released Domestic | Towel snuggle, optional hydration sip, quiet corner | 10 min settle | Final check-in (settle check) | Always a **Sanctuary Resident** (captive-bred; Release locked) | **Find an adopter** (any home that fits its attitude) or keep |
| 🌀 Internal Worms | Anti-Worm Drops, oral dropper step, vinegar tray scrub | 2 × 25 min doses; quarantine required | Last dose check-in | Always clears | Leave quarantine → **Release** |
| 📌 Blow-Dart Injury (human harm) | Towel, steady, one smooth straight pull, Care Ointment | 20 min | Final check-in (dart-site check) | 75% full heal · 25% lasting wing droop (mild or severe) | Heal → **Release**. Droop → **Resident**: Find an adopter (expert + special needs) or keep |
| 🎨 Painted Event-Release (human harm) | Warm soak, soft circles over 6 dyed patches, rinse and pat dry | 15 min quiet corner | Final check-in (paint-wash check) | Always a **Sanctuary Resident** (paint gone; Release locked) | **Find an adopter** or keep |
| 👁️ Partially Blind (cloudy eye) | Soft towel cuddle, cover each eye + offer a treat, pick the cloudy eye | 15 min settle | Final check-in (comfort check) | Always a **Sanctuary Resident** with partial blindness (cannot be released safely; Release locked) | **Find an adopter** (special-needs ready + pigeon expert + home fits attitude) or keep |
| 🌑 Blind Pigeon | Towel under the feet, soft chimes in a line, shallow bowl by feel | 15 min settle | Final check-in (comfort check) | Always a **Sanctuary Resident**, blind (cannot be released safely; Release locked) | **Find an adopter** (special-needs ready + pigeon expert + home fits attitude) or keep |
| 🍞 Crop Blockage (too much bread) | Warm compress, slow circles on the crop ring, tiny water drops | 20 min | Final check-in (crop check) | Always clears | **Release** |
| 🚗 Hit by Car | Towel under the bird, cover eyes + padded carrier, call the vet van | 8 h (bird is away) | Vet van returns on its own | Returns healthy, no lasting quirk | **Release** |
| 🦅 Hawk Attack (near miss) | Dim the lamp to the green band, towel + 4 slow breaths, Care Ointment | 20 min | Final check-in (scratch check) | Mild: always full heal. Severe: 85% heal · 15% wing droop | Heal → **Release**. Droop → **Resident**: Find an adopter or keep |
| 🪶 Bullied & Pecked | 6 soft saline dabs, 6 Care Ointment dabs, quiet corner + bowl | 15 min | Final check-in (feather check) | Always heals clean | **Release** |

**Healthy visitors (no ailment):** a healthy wild feral shows **Release**; a healthy domestic, banded, event-release, painted or disabled resident shows **Find an adopter**.

## The three after-care exits and what they pay

| Exit | Who can take it | What the player gets |
|---|---|---|
| 🕊️ **Release** | Healthy wild ferals only (no disability, no band, not domestic, adult, no wraps, not raising young, mate ready for bonded pairs). Blind, partially blind, PMV wobble, wing droop and drooped-dart survivors never qualify. | +60 RP, +80 XP, a reward draw (Enrichment Draw; 10% Gold Upgrade to a Legendary draw, +5% with High-Care; every 5th release event adds a Legendary spin — a bonded pair flying free together counts as one release), High-Care bonus +25 XP per bird when Happiness is 75+ and Trust 40+, Released 🕊️ album sticker, and the bird may return to the park as an Alumni visitor. Bonded pairs fly free together. |
| 🏡 **Adopt** | Sanctuary Residents at 100% health: lost/banded domestics, event-release and painted birds, and every bird with a lasting quirk (stub toe, mild limp, wing droop, wobble, partial blindness, blindness). Bonded pairs leave together when both are ready. | Three applicants appear each day and at least one fits. A wrong pick only gives a gentle reason and the bird stays. A match pays +50 RP and +30 XP per bird, +15 XP special-needs bonus, +10 XP bonded-pair bonus, plays the goodbye (a flying lap, or a floor walk with two small hops for a flightless bird), then shows the thank-you card. The bird gets an Adopted 🏡 album sticker and is saved as an alumnus; the room slot frees up. |
| 🏡 **Keep as a resident** | Any Sanctuary Resident. Adoption is always optional: if the player never taps Find an adopter, nothing happens and the bird simply stays. | The bird stays in the room for life and counts toward the daily **Sanctuary Care Stipend**: +50 RP per resident per day (max 200 RP/day). Its Recovered pin counts toward Flock Album pin rewards: 6 pins → 200 RP; 12 pins → 150 RP + 1 Epic Spin; 20 pins → 500 RP + 5 Golden Tokens. Applicants refresh daily, so the player can still adopt the bird out on any later day. |

## Other rewards on the care journey

- **At the bench:** each case pays its RP once (45–75 RP; Cat-Bite 30 RP; Hit by Car 40 RP; Internal Worms pays its 75 RP at the cure) and +35 XP on the first completion. Starting a treatment counts +1 on the rescue streak; **every 3 rescues gives an Enrichment Draw** (vet-van rescues now count too — fixed in this audit).
- **Field Guide unlocks:** Event-Released Domestic → `event_release`; Painted Event-Release → `event_painted`; Blow-Dart → `blow_dart`; Partially Blind, Blind, Crop Blockage, Hit by Car, Hawk Attack, Bullied & Pecked → their own cards; Cat-Bite returns with the `emergency` badge (both vet-van cases unlock it).
- **Flock Album:** every bird gets a pin on its first care, pet, treat, coo, recovery, adoption or release. A finished case always earns its Recovered ✨ sticker.
- **Mini-game slips:** only small Happiness dips (−2 to −6), never Health loss, never a fail.

## Gaps found in this audit and fixed

1. **Healed feather-mites birds were stuck.** A feather-mites rescue started with the contagious flag on, and the final check never turned it off. The healthy bird then failed both exits ("not contagious" release rule, "contagious" adoption rule) and could not even use "Move out of Quarantine". The final check now clears the flag.
2. **Treated-water clears and vet returns skipped the Recovered pin and celebration.** They now call the same album sticker, confetti/hearts effect and First Play Guide step as a final check, so their pins count toward Flock Album rewards.
3. **Treated-water cards only knew about Canker.** Coccidiosis, Respiratory Infection and Internal Worms showed "final check-in is ready now", a canker-only stage count, and a "Care Bench info" button. They now show their own dose count (for example "dose 2 of 2" for worms), the right check-in button, and a "Check-in ready" room reminder when the next dose timer ends.
4. **Vet-van rescues did not count toward the rescue streak** and so never earned the every-3-rescues Enrichment Draw. They now do.
5. **Reward hints:** the bird card now shows what Release pays (+60 RP, +80 XP and a reward draw), what adoption pays (+50 RP and +30 XP per bird, plus bonuses), and that a kept resident counts toward the +50 RP daily stipend. The adopter screen also shows its payout. The reminder labels for final checks now match the case ("comfort check", "crop check", "mite check", and so on) instead of "final toe check" for every bird.
