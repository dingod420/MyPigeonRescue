export interface FieldGuideCard {
  id: string;
  title: string;
  tag: string;
  emoji: string;
  summary: string;
  paragraphs: string[];
  safetyNote?: string;
  minLevel?: number;
  lockedGuideId?: string;
  /** v1.12: hidden behind a locked placeholder until unlockedFieldGuideIds includes this card (for example on first rescue). */
  requiresUnlock?: boolean;
  /** v1.27: optional lock label shown on play-unlocked cards. */
  unlockHint?: string;
  /** v1.12: render the Stylized Droppings Quick Chart (all 7 clue cards) inside this card. */
  chart?: boolean;
}

export const REHABBER_DISCLAIMER =
  'My Pigeon Rescue is a cozy game, not veterinary advice. For real birds: contact a licensed wildlife rehabilitator or an avian veterinarian for injuries, breathing trouble, suspected fractures, poisoning, or animal bites. Keep wildlife wild and wash your hands after contact.';

export const BLEACH_WARNING =
  'Never use bleach, harsh cleaners, scented aerosols, or fumes near birds. Birds have very sensitive airways. In real life, clean away from birds with a species-safe cleaner, then rinse well.';

/** v1.26: the game's safety stance on pigeon racing, free flying and event releases. */
export const SAFETY_STANCE_LINE =
  'My Pigeon Rescue never supports pigeon racing, free flying or event releases. These birds only appear as rescues.';
/** v1.26: short version shown on the Go Scouting screen before every city trip. */
export const SAFETY_STANCE_SHORT =
  'We never race, free-fly or release birds at events. Those birds only appear as rescues who need care.';

export const FIELD_GUIDE: FieldGuideCard[] = [
  {
    id: 'rehabber',
    title: 'When to call a rehabber',
    tag: 'Real-world safety',
    emoji: '☎️',
    summary: 'Some injuries belong with a licensed wildlife rehabilitator or avian vet — not a home first-aid kit.',
    paragraphs: [
      'Call a licensed wildlife rehabilitator or avian veterinarian for wing or leg fractures, deep wounds, animal bites, breathing trouble, poison exposure, or a bird who cannot stand.',
      'In this game every case has a gentle cartoon path. Real pigeons hide pain well and can get much worse while we guess.',
      'Wash your hands before and after handling any bird, and keep wild birds away from pets and children.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  {
    id: 'safety_stance',
    title: 'Why we never race, free-fly or release at events',
    tag: 'Safety stance',
    emoji: '🛡️',
    summary: 'Racing, free flying and event releases hurt pigeons. In this game those birds only appear as rescues.',
    paragraphs: [
      SAFETY_STANCE_LINE + ' There is no racing, no free-flight training and no ceremony release to tap anywhere in the game.',
      'Racing carries pigeons far from home, often in bad weather. Birds get lost, exhausted, injured or killed on the way. A lost racer who reaches your city is a rescue case here: rest, care and a safe home, never training or a race entry.',
      'Free flying lets domestic pigeons out to fly loose. Hawks, cars, power lines and storms can hurt them, and tame birds may not find their way back. Sanctuary birds in this game stay safe in screened rooms and wire-mesh aviaries. Every cut window gets a safety mesh.',
      'Event releases use captive-bred pigeons and doves at weddings, funerals, memorials and shows. These birds were never taught to forage or watch for predators, so many starve, get hit or stay lost near people. In this game, event-released birds become permanent Sanctuary Residents.',
      'If you find a lost banded or racing pigeon in real life: do not chase it. Note the band, keep it safe in a quiet box with water, and contact a pigeon club, the owner or a local rescue.',
    ],
    safetyNote: 'Real pigeons need safe housing, clean food and water, and vet care — not sport, display or ceremonies.',
  },
  {
    id: 'anatomy',
    title: 'Pigeon anatomy 101',
    tag: 'Know your bird',
    emoji: '🐦',
    summary: 'Cere, beak, crop, keel, wing shoulder, toes and tail fan: what you are looking at.',
    paragraphs: [
      'The cere is the soft, bumpy patch above the beak. It should look pale and clean, not puffy or crusty.',
      'The crop is a food-storage pouch at the base of the neck. A full crop feels like a soft little bean bag after a meal.',
      'Wings fold neatly at the shoulder. One wing sitting lower than the other is a tell that something hurts.',
      'Pigeons have three forward toes and one rear toe on each foot. Threads, hair, and string wrap around those toes and can tighten like a tiny tourniquet.',
      'A poultry-style “pancake loaf” is a relaxed pigeon soaking up warmth. Fluffed into a tight ball while squinting is different: that bird may be cold or unwell.',
    ],
  },
  {
    id: 'scatter',
    title: 'Scatter like a pro',
    tag: 'City scouting',
    emoji: '🌾',
    summary: 'Tight drops pull a crowd. Wide flicks give you clean sightlines.',
    paragraphs: [
      'Drag a short distance in the Park Plaza to drop a tight pile. Birds crowd shoulder to shoulder and sometimes give a harmless wing-slap.',
      'Drag long and wide to broadcast seeds, spreading the flock so you can see every foot and wing clearly.',
      'Seeds only leave your pantry when you actually throw them. Unthrown bait stays in your pantry when you head home.',
      'Safflower attracts shy older ferals and keeps the crowd calmer. Peanuts bring bold birds and rarer colors. Maple peas call banded lost domestics down from high ledges.',
      'Scan three healthy birds without catching them for an Observation Walk bonus (+15 XP) when you leave the city.',
    ],
  },
  {
    id: 'bread',
    title: 'Why not bread?',
    tag: 'Nutrition',
    emoji: '🍞',
    summary: 'Bread fills a pigeon up without giving real nutrition — and crowds hide injuries.',
    paragraphs: [
      'Bread is mostly starch and salt. It fills a pigeon’s crop so it stops looking for real food, yet gives little protein, fat, vitamins, or minerals.',
      'In cities, a bread pile pulls a dense, pushy crowd. While everyone scrambles, a hurt foot or drooping wing can be hidden. That is why the game bread hazard obscures injury tells.',
      'Better choices are a balanced seed mix, small amounts of unsalted peanuts, maple peas, safflower, and clean water.',
      'Never feed moldy or spoiled bread. When in doubt, offer less and keep water clean.',
    ],
    safetyNote: 'A tiny nibble of fresh bread is not poison, but it is not a meal and should never be a main food.',
  },
  {
    id: 'stringfoot',
    title: 'Stringfoot & toe checks',
    tag: 'Ailment card',
    emoji: '🧵',
    summary: 'Hair and string cut off circulation. Never yank tight fibers.',
    paragraphs: [
      'Stringfoot is one of the most common urban pigeon injuries. Hair, kite string, or plastic threads wrap around toes and tighten over time.',
      'In the game: warm soak, loupe, tap green gaps to snip, lift strands, dab dry, then a final check after a short rest.',
      'Real world: do not pull tight fibers off dry toes. Soak gently with lukewarm water and contact a rehabber if toes are swollen, dark, or numb.',
    ],
    safetyNote: 'Never cut near a bird’s skin with household scissors. Real stringfoot removal needs patience, good light, and often a trained helper.',
  },
  {
    id: 'wing',
    title: 'Wing droop & figure-8 wraps',
    tag: 'Ailment card',
    emoji: '🪽',
    summary: 'A drooping wing may be a bruise or a fracture. Fractures need a vet or rehabber.',
    paragraphs: [
      'Game steps: align the wing to the gentle ghost outline, trace a figure-8 wrap, and keep the colored vet wrap on until unwrap day.',
      'A figure-8 wrap supports the wing against the body without pinning it too tight. In the game, rocky tension means re-wrapping.',
      'Real fractures are emergencies. Do not try to set or tightly wrap a wild bird’s wing at home — contact a rehabilitator.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  {
    id: 'leg',
    title: 'Splints, spiral wraps & toe warmth',
    tag: 'Ailment card',
    emoji: '🦵',
    summary: 'Padded splints support a hurt leg. Warm pink toes mean circulation is okay.',
    paragraphs: [
      'Game steps: align the leg shaft, snap on a foam-padded splint, trace a spiral wrap, and check the toe-warmth icon.',
      'A tight wrap can cut circulation. In the game the toe-warmth icon warns you and you re-wrap.',
      'In real life, a bird with a leg fracture needs pain relief and proper alignment by a vet or rehabber. Keep the bird in a quiet, padded, low container until help arrives.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  {
    id: 'canker',
    title: 'Canker, quarantine & shared bowls',
    tag: 'Ailment card',
    emoji: '🦠',
    summary: 'Canker is contagious. Isolate, sanitize bowls, and finish the water course.',
    paragraphs: [
      'Canker is a contagious illness that causes puffed cheeks, yellow plaques in the mouth, and dropped food.',
      'In the game: swab softly, fill the dropper to the green target set by the bird’s weight, and tap on the swallow pulse. Then quarantine, sanitize flagged bowls, and complete three treated-water check-ins.',
      'Shared bowls are the big risk. A contagious bird drinking from a floor bowl marks it with an amber ring. While the game is open and active, healthy birds drinking from that bowl have a 20% chance to get sick every 90 seconds.',
      'Contagion never runs while the game is closed or hidden. Outbreaks happen only during active play.',
      'Real world: suspected canker needs a vet or rehabber for the correct medicine. Wash hands and isolate new birds.',
    ],
    safetyNote: 'Never use bleach or harsh cleaners around birds. Empty, rinse, and use species-safe disinfectants as directed by a vet or rehabber; in this game we show diluted white vinegar for messy spots.',
  },
  {
    id: 'banded',
    title: 'Banded lost domestics',
    tag: 'Ailment card',
    emoji: '💍',
    summary: 'A stamped band means someone’s pet or loft bird. It cannot be released into the wild.',
    paragraphs: [
      'A metallic or stamped leg band is very different from the bright plastic clip-on ID bands we give sanctuary birds in the game.',
      'Lost domestic pigeons and fancy breeds usually cannot survive in a feral flock. They become permanent Sanctuary Residents.',
      'Try to trace the band code through a pigeon club or local rescue. Keep the bird safe indoors or in a secure screened space while you look for the owner.',
    ],
  },
  {
    id: 'fluffed',
    title: 'Fluffed & tail-bobbing birds',
    tag: 'Ailment card · Wave 2',
    emoji: '🫧',
    summary: 'A tight feather ball with squinting eyes may be cold, exhausted or fighting a respiratory infection.',
    paragraphs: [
      'A relaxed pigeon loafs into a flat pancake. A sick or chilled pigeon puffs into a round bowling ball, squints, sits alone and bobs its tail after small hops.',
      'In the game: tap the fluffed bird, finish the 5-dot check, set the padded tote warmth dial into the green zone, then keep the bird warm and log the treated-water check-ins.',
      'Fluffed cases can be mildly contagious, so quarantine is the cozy default. Keep the tote warm, quiet and away from shared bowls.',
      'Real world: breathing trouble is an emergency. Contact a licensed wildlife rehabilitator or avian vet. Never use human medicine, scented sprays or fumes near a bird.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  {
    id: 'pmv',
    title: 'PMV & neurological wobble',
    tag: 'Ailment card · Wave 2',
    emoji: '🌀',
    summary: 'A tilted head, twisted neck or spinning hops can mean pigeon paramyxovirus. It needs expert help.',
    paragraphs: [
      'Pigeon paramyxovirus (PMV) attacks the nervous system. Signs include a tilted head, twisted neck, trembling, and startled spinning hops or trouble aiming at food.',
      'In the game: line a padded box with rolled towel bumpers and finish the slow hand-feeding rhythm mini-game. After the recovery timer and final check, the bird joins the sanctuary forever with a gentle wobble.',
      'Birds with a permanent wobble cannot be released. They love floor nests, soft beds and wide flat ramps that need no jumping.',
      'Real world: suspected PMV is contagious to unvaccinated birds and must be handled by a veterinarian or licensed rehabilitator. Wash hands and keep the bird isolated from other birds.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  {
    id: 'nutrition_wave2',
    title: 'Sunflower hearts & pigeon grit',
    tag: 'Nutrition · Wave 2',
    emoji: '🌻',
    summary: 'Energy-rich sunflower hearts help weak birds. Grit and oyster shell support laying hens.',
    paragraphs: [
      'Hulled sunflower hearts are small, soft and full of energy. In the game they call in weak, fluffed-up birds and cold-weather arrivals. In the Rescue Room, hand-treating one to a recovering bird shaves 3 minutes off its recovery timer, once per case.',
      'Pigeon grit and oyster shell are not a meal. They stay in the gizzard and help birds grind seeds; hens also use the calcium for eggshells. In the game, hand-treating grit to a bonded bird near an egg speeds up that egg’s active-play incubation by 30%, once per egg.',
      'Do not swap grit for real food. Always offer clean water, a balanced seed mix and the right supplement in the right amount.',
      'Real world: ask a rehabber or avian vet which grit, if any, a bird needs. Never use sand, salt or chemically treated grit.',
    ],
  },
  {
    id: 'city_wave2',
    title: 'Rooftops, station steps & winter plazas',
    tag: 'City scouting · Wave 2',
    emoji: '🗺️',
    summary: 'Each new scouting zone swaps props, mood and bird cases. Pick the zone at the Front Door.',
    paragraphs: [
      'Rooftop Terrace: skylights, vents and brick ledges. Lost domestics and fancy breeds are more common, and wind-swept feathers drift past. Maple Peas help most.',
      'Train Station Steps: commuter steps, awnings and pillars. Stringfoot cases and tourist bread hazards are more common. Basic Seed brings commuter ferals, and a wide scatter keeps sightlines clear.',
      'Winter Plaza: frosty pavers, warm lamp posts and bare shrubs. Weak, fluffed-up birds gather near the lamps, and Sunflower Hearts are the top bait.',
      'Unlock each zone once with Rescue Points, then pick it at the Front Door before you leave. Unthrown bait still comes home with you.',
    ],
  },
  {
    id: 'hygiene',
    title: 'Safe cleaning & window screens',
    tag: 'Sanctuary care',
    emoji: '🧽',
    minLevel: 2,
    lockedGuideId: 'hygiene',
    summary: 'Diluted white vinegar, clean water, and a real screen on every open window.',
    paragraphs: [
      'Birds have delicate respiratory systems. Bleach, harsh cleaners, scented sprays, candles, and overheated non-stick pans can kill them. Never use them around birds.',
      'In real life, clean messy spots with diluted white vinegar and water, away from the birds, then rinse well. Real coops need vet-approved or species-safe cleaning and thorough rinsing. In the game, a vinegar spray cleans messy spots, and bowl cleaning has a rinse step.',
      'Every cut window tile in the game automatically gets a charcoal safety mesh screen. Real windows need sturdy screens too — a screened window keeps predators out, stops escapes, and lets sunbeams in.',
      'Wash hands between birds and isolate new or sick arrivals.',
    ],
    safetyNote: BLEACH_WARNING,
  },
  {
    id: 'genetics',
    title: 'Eggs, feggs & squab life',
    tag: 'Flock life',
    emoji: '🥚',
    minLevel: 3,
    lockedGuideId: 'genetics',
    summary: 'Only bonded pairs lay eggs. Swap eggs for feggs to prevent hatching.',
    paragraphs: [
      'Two healthy adults who linger by the same hideout can bond. At Bond 100 both become Bonded Mates. Only bonded pairs build nests and lay eggs.',
      'An egg has a 15-minute active-play timer. Tap “Swap for Fegg!” in time and the pair gets a fegg: 45 minutes of active-play cooldown, or a 3.5-hour wall-clock shortcut, plus at least one new play session before another egg.',
      'If an egg is missed, it hatches into a squab after 20 active minutes. Parents feed it automatically, drain bowls twice as fast, and stay locked in that room while raising it.',
      'After 25 more active minutes the scruffy fledgling becomes a full adult. Its morph is 50% Parent A, 40% Parent B, and 10% a recessive surprise (Pied, Grizzle, Solid White, Ash Red). Wild-lineage fledglings can be released; domestic-lineage fledglings stay forever.',
      'This game never forces breeding: feggs are the kind, simple way to prevent hatching. Real pigeons need much more space and expert care to breed responsibly.',
    ],
  },
  {
    id: 'dosing',
    title: 'Scale dosing lesson',
    tag: 'Care Bench',
    emoji: '⚖️',
    summary: 'Weight comes first. The gram scale sets the green target for liquid droppers.',
    paragraphs: [
      'On the Care Bench, always tap TARE before placing the bird. Taring zeroes out the bowl so only the bird is weighed.',
      'A healthy adult pigeon in the game weighs 280–420 grams depending on breed and build. That number sets the green fill target on the dropper — a heavier bird has a higher target.',
      'Real medicine doses for birds are tiny and must be set by a veterinarian by exact body weight. Never guess a dose or use human medicine.',
    ],
    safetyNote: 'This mini-game is a metaphor for careful measurement, not a real dosing guide.',
  },
  {
    id: 'emergency',
    title: 'Cat bites & urgent emergencies',
    tag: 'Emergency',
    emoji: '🚑',
    minLevel: 4,
    lockedGuideId: 'emergency',
    summary: 'Puncture wounds from cats are emergencies. Pasteurella bacteria can be fatal fast.',
    paragraphs: [
      'Cats carry bacteria in their mouths that are especially dangerous to birds. A tiny puncture may barely show through feathers, yet the bird can become critically ill within a day.',
      'A bird that sits still, fluffed, after a cat encounter needs emergency avian veterinary antibiotics. Home first aid is not enough.',
      'In the game, a Cat-Bite / Puncture case shows a small gauze pad. Tap gentle gauze pressure onto the pad on the Care Bench, then an Urgent Avian Vet / Licensed Rehabber banner appears and the vet transport van takes the bird overnight.',
      'The van returns the bird healthy the next day and awards the Emergency Field Guide badge. Real cat-bite punctures always need emergency veterinary care — never home DIY antibiotics.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  {
    id: 'release',
    title: 'Release day & honest odds',
    tag: 'Rewards & ethics',
    emoji: '🕊️',
    summary: 'Only healthy wild birds go free. Fancy draws are 100% free to earn — here are the odds.',
    paragraphs: [
      'A wild pigeon can be released only when it is at 100% health, has no permanent disability, is not contagious, is not raising a squab or fledgling, and comes from wild lineage.',
      'Wild release in this game means a healthy wild feral goes back to its own city flock. It is never a race, a show or a ceremony release.',
      'Banded domestics, mystery crate birds, disabled survivors, and domestic-lineage fledglings become Sanctuary Residents forever. Their Release button is hidden.',
      'Every wild release gives one Enrichment Draw with a 10% chance to upgrade to a Legendary Gacha spin, plus 5% extra if the bird leaves with High-Care: 75%+ Happiness and 40%+ Trust. Every fifth wild release also gives a Legendary spin.',
      'The 10th Legendary spin guarantees an item you do not own yet. Duplicate Legendary pulls become 15 Golden Feather Tokens; duplicate Enrichment pulls can stay as Toy Bin copies or become 3 tokens.',
      'There is no real-money store, no ads, and no way to buy draws with money. All reward draws are earned by playing.',
    ],
  },
  {
    id: 'indoor_hazards',
    title: 'Indoor hazards checklist',
    tag: 'Safety',
    emoji: '🏠',
    summary: 'Many everyday home items are dangerous to birds. Check this list before a bird enters a room.',
    paragraphs: [
      'Non-stick (Teflon) cookware and overheated non-stick appliances can release fumes that kill birds quickly. Keep birds out of the kitchen and never use non-stick pans near them.',
      'Aerosols, air fresheners, scented candles, incense and strong cleaners irritate bird airways. Use plain unscented products and ventilate well.',
      'Ceiling fans and open windows without screens are collision and escape risks. Close the toilet lid, cover mirrors and bare window glass, and keep birds away from open water.',
      'Toxic foods include avocado, chocolate, onion, garlic, caffeine and alcohol. Toxic houseplants include lily, philodendron and pothos. Keep them out of reach.',
      'In the game, a diluted white vinegar spray cleans messy spots and bowls. The only spray that touches a bird is Mite Mist, a feather-mite treatment. The game never uses bleach.',
    ],
    safetyNote: BLEACH_WARNING,
  },
  {
    id: 'native_wildlife',
    title: 'Native wildlife vs. Feral Rock Pigeon',
    tag: 'Ethics',
    emoji: '🕊️',
    summary: 'Feral rock pigeons can live in companion rescue. Native birds such as Mourning Doves need licensed wildlife rehabbers.',
    paragraphs: [
      'Feral rock pigeons (Columba livia) are domesticated animals living wild. They are not native wildlife, so a companion sanctuary can legally and safely keep and rehabilitate them.',
      'Native species such as Mourning Doves, owls, hawks and songbirds are protected by wildlife laws in many places. They need a licensed wildlife rehabilitator, not a home sanctuary.',
      'If a native bird is injured, contact a licensed rehabber right away. Keep it in a quiet dark box away from pets and do not feed or water it unless a rehabber says so.',
      'My Pigeon Rescue is about feral rock pigeons. If a future wave adds native visitors like doves, the game will route them to a licensed rehabber partner instead of the sanctuary floors.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  {
    id: 'event_release',
    title: 'Why Event Releases Need Rescue',
    tag: 'Ailment card · v1.12',
    emoji: '🕊️',
    requiresUnlock: true,
    summary: 'Captive-bred pigeons and doves released at ceremonies often cannot survive on their own.',
    paragraphs: [
      'Some domestic pigeons and doves are bred in captivity and released at weddings, funerals, memorials or other ceremonies. They have never had to find food, avoid traffic or watch for predators.',
      'My Pigeon Rescue never supports event releases. Birds from ceremonies only appear here as rescues who need care.',
      'Without predator awareness, foraging experience and feral flock instincts, event-released birds often end up stranded, thirsty, footsore and hungry near people. Many are tame and walk toward people instead of flying away.',
      'Not every lost domestic wears a leg band. A tame bird with a clean Solid White, Pied or fancy coat may have been bred in captivity even when its legs are bare.',
      'In the game: an event-released domestic gets a gentle towel snuggle, an optional hydration sip and a quiet floor corner. It becomes a permanent Sanctuary Resident because it lacks feral survival instincts — safe indoors for life.',
      'Some event birds are dyed bright pink or blue for a reveal or celebration display. That paint is human harm too. The Painted Event-Release Pigeons card explains how these rescues are cared for.',
    ],
  },
  {
    id: 'event_painted',
    title: 'Painted Event-Release Pigeons: Human Harm',
    tag: 'Ailment card · v1.30',
    emoji: '🎨',
    requiresUnlock: true,
    unlockHint: 'Wash paint off an event-release bird',
    summary: 'Bright pink or blue paint on a pigeon comes from an event release. It is human harm, not a natural color.',
    paragraphs: [
      'Some event releases use pigeons dyed bright pink or blue for a gender-reveal or celebration display. The paint is human harm: it stresses the bird, damages feather waterproofing and makes the bird easy for predators to see.',
      'Tells in the game: bright pink or blue blotches on the feathers, a tame bird that walks toward people instead of flying off, and scuffed feet or belly from searching for food.',
      'My Pigeon Rescue never supports event releases — even painted ones. These birds only appear here as rescues who need care.',
      'In the game: soak a soft cloth in warm water and wash each dyed patch in slow, soft circles. Rushing or scrubbing hard dips the calm meter and gives a small gentle consequence, never a failure. The paint fades and the bird’s real colors appear. It is not contagious — no quarantine is needed.',
      'Painted birds come from captive-bred event stock, so they become permanent Sanctuary Residents with Release locked, just like other event-release birds.',
      'Real world: never scrub paint off a bird or use harsh cleaners, bleach or solvents on feathers. Keep the bird quiet and warm in a ventilated box away from pets, and contact a licensed avian vet or wildlife rehabilitator.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  {
    id: 'blow_dart',
    title: 'Blow-Dart Injuries: Human Harm',
    tag: 'Ailment card · v1.27',
    emoji: '📌',
    requiresUnlock: true,
    unlockHint: 'Rescue a dart-injury bird',
    summary: 'A dart stuck in a pigeon is human harm. In the game we remove it with gentle, steady hands.',
    paragraphs: [
      'A small dart stuck in a pigeon’s body or wing is human harm, not a natural injury. Some city birds are hit by darts or similar objects in parks and plazas.',
      'Tells in the game: a thin shaft or bright flight sticking out of the feathers, and a bird that sits very still and holds one wing low.',
      'In the game: drape a soft towel, steady the bird, grip the dart close to the skin and slide it straight out in one smooth pull. Never push it in. Then clean the tiny spot with Care Ointment and let the bird rest. It is not contagious — no quarantine is needed.',
      'Real world: only a vet or licensed rehabber should remove a dart or needle from a bird. Never push it in or pull it out yourself — it can cause more damage and bleeding. Keep the bird in a quiet, dark, padded box and call for expert help right away.',
      'After care in the game, a healthy wild feral can go home to its flock. A bird left with a lasting wing droop stays as a Sanctuary Resident for life.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  // ---- v1.38 new city rescue cases ----
  {
    id: 'partial_blind',
    title: 'Partially Blind Pigeons: Cloudy Eye',
    tag: 'Ailment card · v1.38',
    emoji: '👁️',
    requiresUnlock: true,
    unlockHint: 'Check a cloudy eye on a rescued pigeon',
    summary: 'One cloudy eye means a pigeon sees little on that side. It stays as a Sanctuary Resident for life.',
    paragraphs: [
      'A cloudy, pale or gray eye can come from an old injury, an infection or a cataract. The eye may still see light and movement, or very little at all. This sight loss does not come back.',
      'Tells in the game: one eye looks cloudy, the bird turns its head to look at food with the other eye, and it startles when a hand comes from the blind side.',
      'In the game: a soft towel cuddle, then cover each eye and offer a treat on both sides. The bird turns toward the seeing side only. Pick the cloudy eye to finish the check. It is not contagious — no quarantine is needed.',
      'Partially blind pigeons cannot watch for cars, cats or hawks, so they cannot be released safely. They settle as permanent Sanctuary Residents. Place bowls on the side the bird can see, keep perches low, and talk softly as you approach.',
      'Real world: a cloudy eye needs an avian vet to check it. Never put human eye drops, cleaners or home remedies in a bird’s eye — they can cause pain and harm.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  {
    id: 'blind',
    title: 'Blind Pigeons: A Safe Forever Home',
    tag: 'Ailment card · v1.38',
    emoji: '🌑',
    requiresUnlock: true,
    unlockHint: 'Rescue a blind pigeon',
    summary: 'A blind pigeon finds its way by sound and touch. It needs a calm, steady home for life.',
    paragraphs: [
      'A pigeon can lose the sight in both eyes to old injury, infection or cataracts. Both eyes may look clouded, pale or closed. A blind bird cannot find food or water on its own and cannot watch for danger.',
      'Tells in the game: both eyes look clouded, the bird does not startle at a waving hand, and it stands still with its head tilted toward sounds and footsteps.',
      'In the game: rest a soft towel under its feet, then tap three soft chimes in a slow line toward the food bowl. Each chime guides the bird one gentle step. Finish by placing a shallow bowl by feel. It is not contagious — no quarantine is needed.',
      'Never release a blind pigeon. In the game it becomes a permanent Sanctuary Resident. Keep bowls in the same spot, use soft wide bowls and low perches, talk softly before you touch it, and never move furniture quietly.',
      'Real world: a blind bird needs an avian vet. Never put human eye medicine in a bird’s eye. Keep the bird in a quiet, safe space away from pets and stairs.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  {
    id: 'crop_blockage',
    title: 'Crop Blockage: Too Much Bread',
    tag: 'Ailment card · v1.38',
    emoji: '🍞',
    requiresUnlock: true,
    unlockHint: 'Help a bird with a blocked crop',
    summary: 'Dry bread and long grass can clog a pigeon’s crop. Real birds need a vet. In the game we use warm, gentle care.',
    paragraphs: [
      'The crop is a pouch in a pigeon’s chest that softens food before it moves on. Dry bread, long grass or foreign material can block it. The crop cannot empty, so the bird feels full, sleepy and off its food.',
      'Tells in the game: a hard, swollen chest pouch, a slow sleepy bird that may stretch its neck, and often a spot near bread crumbs or a tourist picnic.',
      'In the game: hold a warm compress over the chest, trace slow soft circles on the crop ring, then offer tiny water drops one at a time. Never squeeze hard and never make a bird vomit. It is not contagious — no quarantine is needed.',
      'After care in the game, the blockage clears and the bird can be released. Offer soft, soaked food and shallow water, and keep bread and dry crumbs out of reach.',
      'Real world: crop blockage is an emergency that needs an avian vet. Never squeeze the crop, never force water or food, and never make a bird vomit — that can cause serious harm. Keep bread away from pigeons.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  {
    id: 'hit_by_car',
    title: 'Hit by Car: Road Emergencies',
    tag: 'Ailment card · v1.38',
    emoji: '🚗',
    requiresUnlock: true,
    unlockHint: 'Rescue a bird hit by a car',
    summary: 'A bird hit by a car needs urgent vet care. Keep it still, warm and quiet.',
    paragraphs: [
      'City pigeons cross roads to find food and crumbs. A car can bruise them, break bones or leave them dazed and stunned on the road.',
      'Tells in the game: rumpled, dusty feathers, a bent wing or leg, and a bird that sits dazed on or near the road without running off.',
      'In the game: slide a soft towel underneath, cover the eyes and settle the bird in a padded carrier, then call the avian vet van. It returns healthy after an overnight stay with a Field Guide badge. Hit by Car is not contagious — no quarantine is needed.',
      'Real world: keep yourself safe around traffic first. Slide a towel or flat board gently under the bird, place it in a dark padded box, keep it warm and quiet, and call a licensed wildlife rehabilitator or avian vet. Do not feed or water it. Never try to set a broken bone at home.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  {
    id: 'hawk_attack',
    title: 'Hawk Attack: Shock and Scratches',
    tag: 'Ailment card · v1.38',
    emoji: '🦅',
    requiresUnlock: true,
    unlockHint: 'Rescue a hawk-attack survivor',
    summary: 'A hawk near miss can leave a pigeon shocked with torn feathers and shallow scratches.',
    paragraphs: [
      'Hawks and other birds of prey are a natural danger for city pigeons. A near miss can leave a bird in shock, with torn feathers, trembling and shallow talon scratches.',
      'Tells in the game: rumpled, torn feathers and missing tufts, a trembling wide-eyed bird breathing fast, and shallow scratches only — no deep puncture. A deep puncture is different: that needs the vet.',
      'In the game: dim the light into the green band, drape a soft towel over the wings, match the bird’s breathing with 4 slow taps, then clean shallow scratches with Care Ointment. It is not contagious — no quarantine is needed.',
      'After care in the game, most birds heal fully and can be released. A severe intake may keep a lasting wing droop and stay as a Sanctuary Resident. Keep the room quiet and dim for the rest.',
      'Real world: keep a shocked bird warm and quiet in a dark padded box and call an avian vet or licensed rehabber. Never give food or water to a shocked bird until it is warm and alert. Handle it gently and wash your hands after contact.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  {
    id: 'bullied_scalp',
    title: 'Bullied & Pecked: Scalp Wounds',
    tag: 'Ailment card · v1.38',
    emoji: '🪶',
    requiresUnlock: true,
    unlockHint: 'Care for a bullied, pecked bird',
    summary: 'Pigeons peck flockmates when they crowd together. A bullied bird can get bald, sore patches.',
    paragraphs: [
      'Pigeons peck and bully flockmates when they crowd together, compete for mates or nest spots, or when a bird is sick or new. A bullied bird can get bald, sore patches on the head and neck (a pecked scalp).',
      'Tells in the game: a bald, red patch on the head or neck, a bird hiding in a corner away from the flock, and flinching when other birds come near.',
      'In the game: clean the patch with soft saline dabs, one gentle tap per spot and never rub. Then dab soothing Care Ointment over the patch and tuck a bowl into a quiet corner away from the bully flock. It is not contagious — no quarantine is needed.',
      'After care in the game, the patch heals clean and new feathers grow back. The bird can return to a calm release.',
      'Real world: separate the bullied bird calmly, give it space, extra bowls and hides, and bring it back to the flock slowly after it heals. Real birds with open wounds need a vet or licensed rehabber. Never put harsh cleaners on a wound.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
  {
    id: 'droppings_chart',
    title: 'Stylized Droppings Quick Chart',
    tag: 'Reference · v1.12',
    emoji: '🔍',
    chart: true,
    summary: 'All 7 abstract dropping clues: shape badge + icon + label + what to check.',
    paragraphs: [
      'Droppings are an early-warning clue. Each card pairs its color with a distinct shape badge, an overlay icon and a short label, so you never need to rely on color alone.',
      'Healthy & Firm is the baseline. Any other card is a gentle prompt to check bowls, beak, crop, weight, vent or tray hygiene — and to look closer at the bird.',
      'Sweeping a floor dropping awards +3 RP and never erases the clue: the bird keeps its saved tray sample for the Care Bench Tray Magnifier and the Flock Inspector.',
      'With Show Floor Droppings OFF, the floor shows neutral tidy sweep spots. The Care Bench Tray Magnifier still shows the abstract clue diagram, so diagnosis still works.',
    ],
  },
  {
    id: 'vet_red_flags',
    title: 'Avian Vet Red Flags (Real-World Note)',
    tag: 'Real-world safety · v1.12',
    emoji: '🚑',
    summary: 'Some signs mean a real rescue bird needs a licensed avian vet right away — not home observation.',
    paragraphs: [
      'Persistent dark or rust-red droppings: a real bird with ongoing dark or rust-red droppings needs an avian vet promptly. In this game the rust-brown Rust Splat card is only a stylized clue to check the vent and tray hygiene.',
      'Severe watery-lime collapse with refusal to eat: a bird passing watery lime-green droppings that also stops eating and slumps is an emergency. Contact a licensed avian vet or rehabilitator right away.',
      'Head tilt, twisted neck or spinning: possible neurological disease such as PMV. Keep the bird isolated and call a vet or rehabber — do not wait to see if it improves.',
      'Predator bites or deep wounds: even tiny cat-bite punctures can become life-threatening fast. These always need emergency veterinary care.',
      'Heavy labored breathing, open-mouth gasping or tail bobbing at rest: breathing trouble is an emergency. Keep the bird warm and quiet and get expert help.',
      'This game is a cozy cartoon, not veterinary advice. For any real bird with these signs, contact a licensed avian vet or wildlife rehabilitator immediately.',
    ],
    safetyNote: REHABBER_DISCLAIMER,
  },
];

export function fieldGuideForLevel(level: number): FieldGuideCard[] {
  return FIELD_GUIDE.filter((c) => !c.minLevel || c.minLevel <= level);
}

export function fieldGuideById(id: string): FieldGuideCard | undefined {
  return FIELD_GUIDE.find((c) => c.id === id);
}
