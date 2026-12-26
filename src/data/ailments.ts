import type { AilmentId, DisabilityType, DroppingTypeId, IntakeSeverity, Pigeon } from '../state/types';
import { BALANCE, healDurationMs } from './balance';
import { WATER_STAGES, type MedId } from './meds';

export type MiniGameTemplate = 'aimAndSnip' | 'alignAndTrace' | 'precisionPulse' | 'rotateAndInspect' | 'dartPull' | 'paintWash' | 'eyeFollow' | 'soundTrail' | 'cropMassage' | 'roadRescue' | 'shockSettle' | 'gentleDabs';

export interface AilmentDef {
  id: AilmentId;
  name: string;
  shortName: string;
  emoji: string;
  color: string;
  wave: 1 | 2;
  contagious: boolean;
  template: MiniGameTemplate;
  rp: number;
  tells: string[];
  cityTell: string;
  benchIntro: string;
  benchSteps: string[];
  roomCare: string;
  durationLabel: string;
  outcomeLabel: string;
  fieldGuide: string;
  painHint: boolean;
  wave2?: boolean;
  outcome?: 'releasable' | 'permanent' | 'vet_transport';
  /** v1.12: stylized dropping clue linked to this ailment. */
  droppingCue: DroppingTypeId;
  /** v1.12: medicine matched in the Med Cabinet (internal_worms -> anti_worm_drops). */
  requiredMed?: MedId;
  /** v1.12: treated-water stages for this course (internal_worms = 2). Defaults to 3. */
  waterStages?: number;
}

/** Tooltip/lock copy for captive-bred event releases (never releasable). */
export const EVENT_RELEASE_RELEASE_LOCK_TEXT =
  'Bred in captivity — lacks feral survival instincts, safe indoors for life!';

const AILMENTS_BASE: Record<Exclude<AilmentId, 'respiratory_fluffed'>, AilmentDef> = {
  none: {
    id: 'none', name: 'Healthy', shortName: 'Healthy', emoji: '✨', color: '#7cc7b2', wave: 1, contagious: false,
    template: 'rotateAndInspect', rp: 0,
    tells: ['Bright round eyes', 'Even stance, smooth feathers', 'Clean pink feet and neat beak'],
    cityTell: 'Bright eyes, smooth feathers, even stance. Looks like a healthy flockmate!',
    benchIntro: 'Nothing to treat here — a healthy visitor belongs back with the flock.',
    benchSteps: [], roomCare: 'Just good food, clean water and friends.', durationLabel: '—', outcomeLabel: 'Back to the flock',
    fieldGuide: 'A healthy feral pigeon has bright eyes, smooth plumage, a clean beak and cere, and stands evenly on both feet.', painHint: false,
    droppingCue: 'healthy_firm',
  },
  stringfoot: {
    id: 'stringfoot', name: 'Stringfoot', shortName: 'Stringfoot', emoji: '🧵', color: '#ffb347', wave: 1, contagious: false,
    template: 'aimAndSnip', rp: 45,
    tells: ['Limping hop, one foot lifted', 'Hair or thread coiled around the toes', 'Mild rosy puffiness on the toes'],
    cityTell: 'Limping hop! Bright fibers are coiled around the toes.',
    benchIntro: 'Warm soak softens the threads. Use the loupe to find each green gap, then snip gently with curved-tip scissors and lift strands with tweezers.',
    benchSteps: ['Warm soak', 'Tap each green gap to snip and lift', 'Dab gently with gauze'],
    roomCare: 'Keep the perch low and dry. Short rest, then a final toe check.',
    durationLabel: '10 min', outcomeLabel: '85% full heal · 15% stub-toe quirk',
    fieldGuide: 'Stringfoot happens when hair, thread or kite string wraps toes and cuts circulation. In real life, do not yank tight fibers. A licensed rehabber can soak and remove them safely.',
    painHint: true,
    droppingCue: 'healthy_firm',
  },
  wing_injury: {
    id: 'wing_injury', name: 'Broken Wing', shortName: 'Broken Wing', emoji: '🪽', color: '#7fb7d9', wave: 1, contagious: false, outcome: 'releasable',
    template: 'alignAndTrace', rp: 75,
    tells: ['One wing droops low', 'Avoids high perches and hops carefully', 'Feathers sit unevenly at the shoulder'],
    cityTell: 'One wing hangs low. This bird needs a gentle towel wrap and a safe rest.',
    benchIntro: 'Drape a towel to settle the bird. Align the wing into the ghost outline, then trace a figure-8 wrap with steady, gentle tension.',
    benchSteps: ['Align wing into ghost outline', 'Trace figure-8 wrap', 'Smooth edges, check crop and breathing'],
    roomCare: 'Leave the Basic Vet Wrap on. Low perches only until unwrap day.',
    durationLabel: '25 min', outcomeLabel: 'Mild + flawless wrap: 100% straight heal · severe: 35% droop risk',
    fieldGuide: 'A drooping wing can mean a sprain, bruise, or fracture. Wing fractures are emergencies that need a licensed wildlife rehabilitator or avian vet. Never attempt to set a fracture at home.',
    painHint: true,
    droppingCue: 'healthy_firm',
  },
  leg_injury: {
    id: 'leg_injury', name: 'Broken Foot / Leg', shortName: 'Broken Foot', emoji: '🦵', color: '#ff9f8c', wave: 1, contagious: false, outcome: 'releasable',
    template: 'alignAndTrace', rp: 75,
    tells: ['One leg tucked up and crooked', 'Wobbly walk with a tucked foot', 'Favors the other foot when standing'],
    cityTell: 'Wobbly walk with a tucked, crooked leg. Needs a padded splint and gentle cradle.',
    benchIntro: 'Cradle the bird in a towel. Align the leg shaft into the ghost outline, snap on the padded splint, then trace a spiral wrap and check toe warmth.',
    benchSteps: ['Align leg into ghost outline', 'Snap padded splint', 'Trace spiral wrap + check warm toes'],
    roomCare: 'Floor beds only until unwrap day. No climbing.',
    durationLabel: '25 min', outcomeLabel: 'Mild + flawless wrap: 100% full heal · severe: 30% limp risk',
    fieldGuide: 'Leg fractures and dislocations are painful and easy to make worse with home splinting. Real birds need veterinary assessment and pain relief. This game shows the idea with a soft, cartoon splint.',
    painHint: true,
    droppingCue: 'healthy_firm',
  },
  canker: {
    id: 'canker', name: 'Canker', shortName: 'Canker', emoji: '🦠', color: '#c9b8f0', wave: 1, contagious: true,
    template: 'precisionPulse', rp: 75,
    tells: ['Puffed cheeks and an open, uncomfortable beak', 'Pale yellow plaque spots inside the mouth', 'Dropped seed and a tucked, quiet posture'],
    cityTell: 'Puffed cheeks and dropped seed. Canker is contagious — plan to quarantine!',
    benchIntro: 'Open the beak gently and swab softly. Fill the dropper to the green target set by this bird’s weight, then tap on the swallow pulse. On the shelf, match the vet-prescribed medicine: antiprotozoal drops. Each timed dose is mixed into fresh treated water.',
    benchSteps: ['Soft swab of mouth', 'Fill dropper to weight-set green target', 'Tap on 3 swallow pulses', 'Match medicine + 3 timed medicated-water doses'],
    roomCare: 'Contagious! Quarantine away from shared bowls. Give the matched medicine in fresh treated water at each timed dose.',
    durationLabel: '3 × 10 min check-ins', outcomeLabel: 'Always clears fully with care',
    fieldGuide: 'Canker (trichomoniasis) is a contagious pigeon disease. Real treatment needs a veterinarian or licensed rehabber. Always isolate a suspect bird, wash hands between birds, and never share bowls. Never use harsh chemicals around birds.',
    painHint: false,
    droppingCue: 'foamy_yellow_mustard',
  },
  banded_lost: {
    id: 'banded_lost', name: 'Banded Lost Domestic', shortName: 'Lost Domestic', emoji: '💍', color: '#ffd166', wave: 1, contagious: false, outcome: 'permanent',
    template: 'rotateAndInspect', rp: 45,
    tells: ['Gleaming metallic band on one ankle', 'Docile, calm posture', 'Often a fancy breed or loft-homed color'],
    cityTell: 'A gleaming stamped band! This is a lost domestic pigeon, not a wild feral.',
    benchIntro: 'Calm hold, then scan the leg band code. Check weight and crop, offer a vitamin sip, and settle this lost domestic safely.',
    benchSteps: ['Drag the feather mask aside', 'Scan the band code', 'Crop check + vitamin sip'],
    roomCare: 'A permanent sanctuary resident. A lost domestic cannot be released into the wild.',
    durationLabel: '5 min settle', outcomeLabel: '100% permanent Sanctuary Resident',
    fieldGuide: 'A stamped band means someone’s domestic pigeon. Try to contact the owner or a pigeon club using the band code. Do not release a domestic pigeon into a feral flock; it usually cannot survive.',
    painHint: false,
    droppingCue: 'healthy_firm',
  },
  open_wound: {
    id: 'open_wound', name: 'Open Wound', shortName: 'Scrape', emoji: '🩹', color: '#ffb38a', wave: 1, contagious: false, outcome: 'releasable',
    template: 'alignAndTrace', rp: 75,
    tells: ['Shallow pink scrape patch on the skin', 'Feathers parted around a clean graze', 'Sits quiet and favors the sore spot'],
    cityTell: 'A shallow pink scrape patch. This is a gentle home-care graze, not a deep bite.',
    benchIntro: 'Swipe Care Ointment smoothly over the scrape until it shimmers, then place a non-stick pad and trace a gentle spiral wrap with Basic Vet Wrap. Shallow scrapes stay on the bench; deep predator bites need the vet.',
    benchSteps: ['Swipe Care Ointment over the scrape', 'Place a non-stick pad', 'Trace a gentle spiral wrap', 'Unwrap day after 20 min'],
    roomCare: 'Keep the wrap dry and clean. Floor rest is fine. Wraps come off on unwrap day.',
    durationLabel: '20 min', outcomeLabel: 'Always heals 100% clean',
    fieldGuide: 'A shallow scrape can be cleaned gently and covered. Deep bites or punctures from cats or other predators are emergencies — see the emergency card. Never use bleach or harsh chemicals on a wound.', painHint: true,
    droppingCue: 'healthy_firm',
  },
  coccidiosis: {
    id: 'coccidiosis', name: 'Coccidiosis', shortName: 'Coccidiosis', emoji: '🧫', color: '#f4a26b', wave: 1, contagious: true, outcome: 'releasable',
    template: 'precisionPulse', rp: 75,
    tells: ['Lethargic fluff, sits low and sleepy', 'Ruffled vent feathers', 'Messy-tray cue (tray badge stays visible even when droppings are hidden)'],
    cityTell: 'Lethargic and ruffled with a messy look. Coccidiosis is contagious — plan to quarantine!',
    benchIntro: 'Match Anti-Cocci Drops in the Med Cabinet. Give the first dose, then log 3 timed medicated-water refreshes and scrub the tray with diluted white vinegar.',
    benchSteps: ['Match Anti-Cocci Drops', 'Give the first dose', '3 timed medicated-water doses + vinegar tray scrub'],
    roomCare: 'Contagious! Quarantine away from shared bowls. Give Anti-Cocci Drops in fresh treated water at each dose and scrub the tray with diluted white vinegar.',
    durationLabel: '3 × 8 min doses', outcomeLabel: 'Releasable once cleared',
    fieldGuide: 'Coccidiosis is a contagious gut parasite spread by dirty trays and shared bowls. Real birds need a vet or rehabber. Clean trays daily and never let birds share a flagged bowl.', painHint: false,
    droppingCue: 'loose_rust_reddish',
  },
  sour_crop: {
    id: 'sour_crop', name: 'Sour Crop (Yeast)', shortName: 'Sour Crop', emoji: '🍋', color: '#c7e07a', wave: 1, contagious: false, outcome: 'releasable',
    template: 'precisionPulse', rp: 75,
    tells: ['Puffy, slow-emptying crop', 'Head shake and a sour smell', 'Sour crop icon badge on the bird'],
    cityTell: 'A puffy crop and a little head shake. Sour crop is NOT contagious — safe on the floor — but it needs the right drops.',
    benchIntro: 'Match Antifungal Crop Drops — not antibiotics, which make yeast worse! Give the drops on a slow swallow pulse, then rest with a soft bowl of easy food.',
    benchSteps: ['Match Antifungal Crop Drops', 'Slow swallow pulse', 'Soft-bowl floor rest'],
    roomCare: 'Not contagious — safe on the room floor! Never give antibiotics for yeast. Offer a soft bowl and let the crop empty.',
    durationLabel: '20 min', outcomeLabel: 'Releasable once cleared',
    fieldGuide: 'Sour crop is a yeast overgrowth, not a bacterial infection. Antibiotics can make yeast worse. Real birds need a vet or rehabber to check the crop.', painHint: false,
    droppingCue: 'undigested_whole_seed',
  },
  // ---- Wave 2 expansion ailments (v1.1, live) ----
  feather_mites: {
    id: 'feather_mites', name: 'Feather Mites / Flat Flies', shortName: 'Mites', emoji: '🪶', color: '#a7d8a0', wave: 2, contagious: true, outcome: 'releasable',
    template: 'precisionPulse', rp: 75,
    tells: ['Frequent scratching and ruffled feathers', 'Tiny hopping specks between feathers', 'Part the feathers to look close'],
    cityTell: 'Scratching a lot with ruffled feathers and tiny hopping specks. Mites pass bird to bird by contact.',
    benchIntro: 'Part the feathers and mist each speck with Mite Mist. Mites spread by contact, so keep this bird apart until the mist is done.',
    benchSteps: ['Match Mite Mist', 'Part feathers + mist the specks', '15 min recovery'],
    roomCare: 'Contagious by contact. Keep apart from other birds, refresh bedding, and mist at each timed pulse.',
    durationLabel: '15 min', outcomeLabel: 'Releasable once cleared',
    fieldGuide: 'Feather mites and flat flies are tiny pests that make birds itch. They spread by close contact. Real birds need a vet-approved treatment and a clean environment.', painHint: false,
    droppingCue: 'healthy_firm',
  },
  respiratory_infection: {
    id: 'respiratory_infection', name: 'Respiratory Infection', shortName: 'Respiratory', emoji: '🫧', color: '#9ecbe8', wave: 1, contagious: true, outcome: 'releasable',
    template: 'precisionPulse', rp: 75,
    tells: ['Fluffed “bowling-ball” posture', 'Watery eyes and a wheeze or sneeze cue', 'Tail bobbing after small hops, sits isolated'],
    cityTell: 'Fluffed into a ball with watery eyes and a little wheeze. Contagious — plan to quarantine!',
    benchIntro: 'Match Broad-Spectrum Mix in the Med Cabinet. Set the warmth dial into the green zone, then give 3 timed doses in fresh treated water. Never rush a dose.',
    benchSteps: ['Match Broad-Spectrum Mix', 'Warmth dial into green zone', '3 timed medicated-water doses'],
    roomCare: 'Contagious! Quarantine away from shared bowls. Keep warm and give Broad-Spectrum Mix in fresh treated water at each timed dose.',
    durationLabel: '3 × 10 min doses', outcomeLabel: 'Releasable once cleared',
    fieldGuide: 'A fluffed, tail-bobbing bird with watery eyes may have a respiratory infection and needs a rehabber. Keep it warm, quiet, and away from other birds. Antibiotics do not treat viruses.', painHint: false,
    droppingCue: 'excess_watery_clear',
  },
  pmv_wobble: {
    id: 'pmv_wobble', name: 'PMV / Neurological Wobble', shortName: 'Wobble', emoji: '🌀', color: '#b7a6e8', wave: 2, contagious: false, outcome: 'permanent',
    template: 'precisionPulse', rp: 75,
    tells: ['Subtle head tilt or twisted neck', 'Startled spinning hops', 'Trouble aiming at food'],
    cityTell: 'A tilted head and wobbly spin. This bird needs a padded box and gentle hand-feeding rhythm.',
    benchIntro: 'Line a padded box with rolled towel bumpers. Use a slow hand-feeding pulse rhythm. Match Glucose + Vitamins — PMV has no cure medicine, so supportive care, good food and time do the work.',
    benchSteps: ['Towel-bumper nest', 'Slow hand-feeding rhythm', 'Match Glucose + Vitamins (supportive only)'],
    roomCare: 'Keep apart from unvaccinated birds during the active phase. Give Glucose + Vitamins with soft food during recovery. Permanent Sanctuary Resident: loves floor nests, soft beds, and wide ramps.',
    durationLabel: '40 min supportive care', outcomeLabel: 'Permanent Sanctuary Resident', fieldGuide: 'Pigeon paramyxovirus (PMV) causes neurological signs. It is contagious to unvaccinated birds and needs a rehabber. Never try to treat suspected PMV without expert guidance.', painHint: false,
    droppingCue: 'excess_watery_clear',
  },
  puncture_vet: {
    id: 'puncture_vet', name: 'Cat-Bite / Puncture Emergency', shortName: 'Puncture', emoji: '🩹', color: '#ff8f7a', wave: 2, contagious: false, outcome: 'vet_transport',
    template: 'rotateAndInspect', rp: 30,
    tells: ['Small puncture marks, often hidden by feathers', 'Holds still, sits puffed on the ground', 'May seem calm, but needs urgent vet care'],
    cityTell: 'Tiny hidden punctures and a very still posture. This is an urgent vet emergency.',
    benchIntro: 'Give gentle gauze pressure with a few calm taps, then call an avian vet or licensed rehabber right away. Cat-bite punctures need emergency veterinary antibiotics — never home DIY care.',
    benchSteps: ['Gentle gauze pressure', 'Urgent Avian Vet transport'],
    roomCare: 'The avian vet van picks the bird up overnight and returns it healthy with a Field Guide badge.',
    durationLabel: 'Overnight vet transport', outcomeLabel: 'Returns healthy + Field Guide badge', fieldGuide: 'Cat saliva is dangerously toxic to birds. Any cat-bite puncture needs emergency avian veterinary antibiotics — never home DIY care. This is a teaching event.', painHint: true,
    droppingCue: 'healthy_firm',
  },
  // ---- v1.12 Event-Released Domestics & Internal Worms ----
  event_release_domestic: {
    id: 'event_release_domestic', name: 'Event-Released Domestic', shortName: 'Event Release', emoji: '🕊️', color: '#f3e3c3', wave: 1, contagious: false, outcome: 'permanent',
    template: 'rotateAndInspect', rp: 45,
    tells: ['Calm and tame near people — walks closer instead of flying off', 'Clean Solid White, Pied or fancy coat; plain leg band or none at all', 'Slightly scuffed, thirsty or footsore — unsure where to find food'],
    cityTell: 'Tame and puzzled — it walks toward you instead of flying off. Likely an event-released domestic. Not every lost domestic wears a leg band!',
    benchIntro: 'This captive-bred bird is calm in hands. Give a gentle towel snuggle and an optional glucose + vitamin hydration sip, then settle it in a quiet floor corner with an accessible shallow bowl. No quarantine needed.',
    benchSteps: ['Gentle towel snuggle', 'Hydration sip + shallow bowl preview', 'Quiet corner floor rest'],
    roomCare: 'Not contagious — no quarantine needed. A permanent Sanctuary Resident: bred in captivity, so it lacks feral survival instincts and stays safe indoors for life.',
    durationLabel: '10 min settle', outcomeLabel: '100% Permanent Sanctuary Resident',
    fieldGuide: 'Captive-bred pigeons and doves released at weddings, funerals or memorials often lack predator awareness, foraging experience and feral flock instincts. They can end up stranded, hungry and footsore, and need sanctuary care for life.',
    painHint: false,
    droppingCue: 'bright_emerald_starved',
  },
  internal_worms: {
    id: 'internal_worms', name: 'Internal Worms', shortName: 'Worms', emoji: '🌀', color: '#d8c29a', wave: 1, contagious: true, outcome: 'releasable', requiredMed: 'anti_worm_drops', waterStages: BALANCE.WORMS.waterStages,
    template: 'precisionPulse', rp: BALANCE.WORMS.rp,
    tells: ['Light weight despite pecking at bowls nonstop', 'Dull, slightly puffed stance with little vigor', 'Pale-tan tray sample with tiny curved coil specks'],
    cityTell: 'Light as a feather and pecking nonstop without getting brighter. Worms spread through droppings and shared trays — plan to quarantine and scrub the tray!',
    benchIntro: 'This bird is light and always hungry. Match Anti-Worm Drops in the Med Cabinet, give the gentle oral dropper step, then log 2 treated-water refreshes and scrub the tray with diluted white vinegar.',
    benchSteps: ['Match Anti-Worm Drops', 'Gentle oral dropper step', '2 treated-water refreshes + vinegar tray scrub'],
    roomCare: 'Contagious! Quarantine away from shared bowls. Give Anti-Worm Drops in fresh treated water (2 refreshes) and scrub the tray with diluted white vinegar.',
    durationLabel: '2 × 25 min doses', outcomeLabel: 'Releasable once cleared',
    fieldGuide: 'Internal worms spread through droppings and shared trays. Real birds need a vet or licensed rehabber to check droppings and choose the right treatment. Clean trays daily and never share bowls.',
    painHint: false,
    droppingCue: 'stringy_coil_specks',
  },
  // ---- v1.27 Blow-Dart Injury (human harm) ----
  blow_dart: {
    id: 'blow_dart', name: 'Blow-Dart Injury', shortName: 'Dart Injury', emoji: '📌', color: '#f2b8a2', wave: 2, contagious: false, outcome: 'releasable',
    template: 'dartPull', rp: 75,
    tells: ['A thin shaft or bright flight sticking out of the feathers', 'Sits very still and holds one wing low', 'Small entry spot with a little dried blood — not a deep wound'],
    cityTell: 'A small dart is stuck in the feathers! It sits very still and holds one wing low. Human harm — bring it in for gentle care.',
    benchIntro: 'Drape a soft towel over the bird and steady it with gentle hands. Grip the dart close to the skin and slide it straight out in one smooth pull — never push it in. Then clean the tiny spot with Care Ointment and let the bird rest.',
    benchSteps: ['Drape a soft towel', 'Steady the bird', 'Grip close to skin + one smooth straight pull', 'Clean the tiny spot with Care Ointment'],
    roomCare: 'Not contagious — no quarantine needed. Keep the tiny spot clean and let the bird rest quietly. A healthy wild feral can go free; a lasting wing droop means a Sanctuary Resident for life.',
    durationLabel: '20 min', outcomeLabel: '75% full heal · 25% lasting wing droop',
    fieldGuide: 'In real life, only a vet or licensed rehabber should remove a dart or needle from a bird. Never push it in or pull it out yourself. Keep the bird still, quiet and warm, and get expert help right away.',
    painHint: true,
    droppingCue: 'healthy_firm',
  },
  // ---- v1.30 Painted Event-Release Pigeon (human harm) ----
  event_painted: {
    id: 'event_painted', name: 'Painted Event-Release', shortName: 'Paint Wash', emoji: '🎨', color: '#f7a1c4', wave: 2, contagious: false, outcome: 'permanent',
    template: 'paintWash', rp: 75,
    tells: ['Bright pink or blue paint blotches on the feathers', 'Tame or puzzled near people — walks closer instead of flying off', 'Scuffed feet or belly — unsure where to find good food'],
    cityTell: 'Bright pink or blue paint on the feathers! Tame and puzzled near people. Paint from an event release is human harm — bring it in for a gentle wash.',
    benchIntro: 'This tame bird is wearing bright event paint. Soak a soft cloth in warm water and wash each dyed patch in slow, soft circles — never scrub hard. The paint fades and the real feathers show through. Not contagious: no quarantine needed, and this bird stays as a Sanctuary Resident.',
    benchSteps: ['Drape a soft towel + warm water soak', 'Soft circles over the dyed patches — keep the calm meter green', 'Rinse and pat dry with a fluffy towel'],
    roomCare: 'Not contagious — no quarantine needed. The paint is washed off and the real colors show. A permanent Sanctuary Resident: painted for an event release, so it stays safe indoors for life.',
    durationLabel: '15 min settle', outcomeLabel: '100% Permanent Sanctuary Resident',
    fieldGuide: 'Event releases sometimes use pigeons dyed bright pink or blue for a reveal or celebration display. The dye stresses birds, damages feather waterproofing and makes them easy for predators to see. Paint on a bird is human harm, not a natural color. In real life, never scrub paint off with harsh cleaners, bleach or solvents — call a licensed avian vet or wildlife rehabilitator. In the game, gentle warm water and a soft cloth wash the paint away, and this tame bird becomes a permanent Sanctuary Resident.',
    painHint: false,
    droppingCue: 'bright_emerald_starved',
  },
  // ---- v1.38 new city rescue cases: vision loss, crop blockage, road and hawk injuries, bullying ----
  partial_blind: {
    id: 'partial_blind', name: 'Partially Blind', shortName: 'Cloudy Eye', emoji: '👁️', color: '#9db8d8', wave: 2, contagious: false, outcome: 'permanent',
    template: 'eyeFollow', rp: 75,
    tells: ['One eye looks cloudy or pale gray', 'Turns the head to see food on one side', 'Starts easily when a hand comes from the blind side'],
    cityTell: 'One eye is cloudy and it turns its head to see. Bring it in for a calm eye check and a safe forever home.',
    benchIntro: 'Rest a soft towel under the bird and cuddle gently. Then cover one eye and offer a treat on each side. Watch which side the head turns toward. Pick the cloudy eye to finish the check.',
    benchSteps: ['Soft towel cuddle', 'Cover each eye + offer a treat on both sides', 'Pick the cloudy eye'],
    roomCare: 'Not contagious — no quarantine needed. Permanent Sanctuary Resident: place bowls on the side the bird can see and keep perches low.',
    durationLabel: '15 min settle', outcomeLabel: '100% Permanent Sanctuary Resident',
    fieldGuide: 'A cloudy or pale eye can come from an old injury, an infection or a cataract. Some pigeons see only light and shapes on that side, and their sight will not come back. Blind and partially blind pigeons cannot be released safely. They live well in a safe sanctuary with routine, low perches, wide shallow bowls and a calm voice. Real birds need an avian vet or licensed rehabber to check the eye. Never put human eye drops or cleaners in a bird’s eye. A cloudy eye is not contagious — no quarantine is needed.',
    painHint: false,
    droppingCue: 'healthy_firm',
  },
  blind: {
    id: 'blind', name: 'Blind Pigeon', shortName: 'Blind', emoji: '🌑', color: '#7f8fb0', wave: 2, contagious: false, outcome: 'permanent',
    template: 'soundTrail', rp: 75,
    tells: ['Both eyes are clouded, pale or closed', 'Does not startle at a waving hand', 'Stands still and tilts the head toward sounds and footsteps'],
    cityTell: 'Both eyes look clouded and it stays still, listening. Bring it in for a gentle sound-and-touch check and a safe forever home.',
    benchIntro: 'A blind bird reads the world by sound and touch. Rest a soft towel under its feet, then tap four soft chimes in a slow line toward the food bowl. Each chime guides it one gentle step. Finish by placing a shallow bowl by feel.',
    benchSteps: ['Soft towel under the feet', 'Tap 4 soft chimes in order to guide it to the bowl', 'Place a shallow bowl by feel'],
    roomCare: 'Not contagious — no quarantine needed. Permanent Sanctuary Resident: keep bowls in the same spot, use a soft voice and never move furniture quietly.',
    durationLabel: '15 min settle', outcomeLabel: '100% Permanent Sanctuary Resident',
    fieldGuide: 'A pigeon can lose its sight to old injury, infection or cataracts. A blind pigeon stays still and listens, and it may not find food or water on its own. Never release a blind bird. In a safe sanctuary it adapts well to routine: bowls always in the same spot, low perches, soft wide beds, gentle voices and company. Real birds need an avian vet or licensed rehabber. Never put human eye medicine in a bird’s eye; it can cause harm. Blindness is not contagious — no quarantine is needed.',
    painHint: false,
    droppingCue: 'healthy_firm',
  },
  crop_blockage: {
    id: 'crop_blockage', name: 'Crop Blockage', shortName: 'Crop Blockage', emoji: '🍞', color: '#e0b26a', wave: 2, contagious: false, outcome: 'releasable',
    template: 'cropMassage', rp: 75,
    tells: ['Hard, swollen chest pouch (crop)', 'Slow and sleepy, may stretch the neck', 'Often near bread crumbs or a tourist picnic'],
    cityTell: 'A hard, swollen crop and a sleepy look — often near bread crumbs. Too much bread can block a pigeon’s crop. Bring it in for warm, gentle care.',
    benchIntro: 'Too much bread can gum up a pigeon’s crop. Hold a warm compress over the chest first. Then trace slow, soft circles around the crop ring. Finish with tiny water drops, one at a time. Never squeeze hard and never make a bird vomit.',
    benchSteps: ['Warm compress', 'Slow soft circles in the crop ring', 'Tiny water drops, one at a time'],
    roomCare: 'Not contagious — no quarantine needed. Offer soft, soaked food and shallow water. Keep bread and dry crumbs out of reach.',
    durationLabel: '20 min', outcomeLabel: 'Always clears fully with gentle care',
    fieldGuide: 'Crop blockage (impaction) happens when dry bread, long grass or foreign material clogs the pouch in a pigeon’s chest. The crop cannot empty, so the bird feels full, sleepy and off its food. Real birds need an avian vet or licensed rehabber right away. Never squeeze the crop and never force a bird to vomit — that can cause serious harm. Keep bread, dry crumbs and long strings away from pigeons. Crop blockage is not contagious — no quarantine is needed.',
    painHint: false,
    droppingCue: 'undigested_whole_seed',
  },
  hit_by_car: {
    id: 'hit_by_car', name: 'Hit by Car', shortName: 'Hit by Car', emoji: '🚗', color: '#e08a7a', wave: 2, contagious: false, outcome: 'vet_transport',
    template: 'roadRescue', rp: 40,
    tells: ['Rumpled, dusty feathers and a bent wing or leg', 'Sits dazed on or near the road and does not run off', 'May have a scraped beak or grazed feet — keep it still'],
    cityTell: 'Rumpled and dazed near the road, sitting very still. A car can hurt a pigeon badly — this is an urgent vet emergency.',
    benchIntro: 'Keep the bird quiet and still. Slide a soft towel underneath, cover its eyes to lower stress, then lift it into a padded carrier and call the avian vet van right away. Never feed or water an injured bird, and never try to set bones yourself.',
    benchSteps: ['Slide a soft towel underneath', 'Cover the eyes + settle in a padded carrier', 'Urgent Avian Vet transport'],
    roomCare: 'Not contagious — no quarantine needed. The avian vet van picks the bird up overnight and returns it healthy with a Field Guide badge.',
    durationLabel: 'Overnight vet transport', outcomeLabel: 'Returns healthy + Field Guide badge',
    fieldGuide: 'A bird hit by a car needs urgent avian vet care. Keep yourself safe around traffic first. Slide a towel or a flat board gently under the bird, place it in a dark, padded box, keep it warm and quiet, and call an avian vet or licensed rehabber. Never give food or water to an injured bird, and never try to set a broken bone at home. A road accident is not contagious — no quarantine is needed.',
    painHint: true,
    droppingCue: 'healthy_firm',
  },
  hawk_attack: {
    id: 'hawk_attack', name: 'Hawk Attack', shortName: 'Hawk Attack', emoji: '🦅', color: '#b8a8c9', wave: 2, contagious: false, outcome: 'releasable',
    template: 'shockSettle', rp: 75,
    tells: ['Rumpled, torn feathers and missing tufts', 'Trembling, wide-eyed and breathing fast after a near miss', 'Shallow talon scratches only — no deep puncture'],
    cityTell: 'Trembling with torn feathers and wide eyes after a hawk scare. Shallow scratches only — bring it in to calm down and treat gently.',
    benchIntro: 'A hawk near miss leaves a bird in shock. Dim the light into the green band, drape a soft towel over the wings, then match the bird’s breathing with 4 slow taps. Clean any shallow scratch with Care Ointment and let the bird rest. A deep puncture is different — that needs the vet.',
    benchSteps: ['Dim the light into the green band', 'Soft towel + 4 slow breaths', 'Clean shallow scratches with Care Ointment'],
    roomCare: 'Not contagious — no quarantine needed. Keep the room quiet and dim for a short rest. Watch for shock.',
    durationLabel: '20 min', outcomeLabel: 'Full heal · severe intakes: 15% lasting wing droop',
    fieldGuide: 'Hawks and other birds of prey are a natural danger for city pigeons. After a near miss a pigeon may be in shock, with torn feathers, trembling and shallow talon scratches. Deep talon punctures are emergencies and need an avian vet or licensed rehabber. Keep the bird warm and quiet in a dark, padded box, and never give food or water to a shocked bird until it is warm and alert. Handle it gently and wash your hands after contact. Hawk Attack is not contagious — no quarantine is needed.',
    painHint: true,
    droppingCue: 'healthy_firm',
  },
  bullied_scalp: {
    id: 'bullied_scalp', name: 'Bullied & Pecked', shortName: 'Pecked Scalp', emoji: '🪶', color: '#d9a0a8', wave: 2, contagious: false, outcome: 'releasable',
    template: 'gentleDabs', rp: 75,
    tells: ['Bald, red patch on the head or neck (pecked scalp)', 'Hides in a corner away from the flock', 'Fluffed and flinching when other birds come near'],
    cityTell: 'Bald, sore patches on the head and a bird that keeps to the edge of the flock. It is being pecked and bullied — bring it in for gentle care.',
    benchIntro: 'A bullied bird has been pecked by flockmates. Clean the sore patch with soft saline dabs — one gentle tap per spot, never rub. Then dab soothing Care Ointment over the patch, and tuck a bowl into a quiet corner away from the bully flock.',
    benchSteps: ['Soft saline dabs — one gentle tap per spot', 'Dab soothing Care Ointment', 'Quiet bowl + calm corner away from the flock'],
    roomCare: 'Not contagious — no quarantine needed. Keep the bird calm with a low bowl and extra hideouts. New feathers grow back once the pecking stops.',
    durationLabel: '15 min', outcomeLabel: 'Always heals clean — ready for a calm release',
    fieldGuide: 'Pigeons peck and bully flockmates when they crowd together, compete for mates or nest spots, or when a bird is sick or new. A bullied bird can get bald, sore patches on the head and neck, and it may hide away from the flock. Separate the bullied bird calmly, give it space, extra bowls and hides, and bring it back to the flock slowly after it heals. Real birds with open wounds need an avian vet or licensed rehabber. Never put harsh cleaners on a wound. Bullied & Pecked is not contagious — no quarantine is needed.',
    painHint: false,
    droppingCue: 'healthy_firm',
  },
};

// Legacy alias: older saves and wave-1 tests used respiratory_fluffed. It shares the respiratory_infection definition.
export const AILMENTS: Record<AilmentId, AilmentDef> = { ...AILMENTS_BASE, respiratory_fluffed: AILMENTS_BASE.respiratory_infection };


export const WAVE1_AILMENT_IDS: AilmentId[] = ['stringfoot', 'wing_injury', 'leg_injury', 'open_wound', 'canker', 'respiratory_infection', 'coccidiosis', 'sour_crop', 'banded_lost', 'event_release_domestic', 'internal_worms'];
export const WAVE2_AILMENT_IDS: AilmentId[] = ['feather_mites', 'pmv_wobble', 'puncture_vet'];
export const WAVE2_AILMENT_IDS_FOR_TEST: AilmentId[] = WAVE2_AILMENT_IDS;
/** v1.27: human-harm rescue cases (not in the ordinary Wave 1 / Wave 2 spawn lists). v1.30 adds the painted event-release pigeon. */
export const HUMAN_HARM_AILMENT_IDS: AilmentId[] = ['blow_dart', 'event_painted'];
/** v1.38: new city rescue cases — cloudy eye, blindness, crop blockage, hit by car, hawk attack, bullied scalp. */
export const V138_AILMENT_IDS: AilmentId[] = ['partial_blind', 'blind', 'crop_blockage', 'hit_by_car', 'hawk_attack', 'bullied_scalp'];
export const DIAGNOSIS_CARDS: AilmentId[] = [...WAVE1_AILMENT_IDS, ...WAVE2_AILMENT_IDS, ...HUMAN_HARM_AILMENT_IDS, ...V138_AILMENT_IDS];
export const ALL_AILMENT_IDS: AilmentId[] = ['none', ...DIAGNOSIS_CARDS, 'respiratory_fluffed'];
/** Wave 1 wild spawn pool stays free of Wave 2 entries (feather_mites, pmv_wobble, puncture_vet). */
export function wave1SpawnPool(): AilmentId[] {
  return WAVE1_AILMENT_IDS.filter((id) => AILMENTS[id].wave === 1);
}
export function isWave2Ailment(id: AilmentId): boolean {
  return AILMENTS[id]?.wave === 2;
}

export function ailmentName(id: AilmentId): string {
  return AILMENTS[id]?.name ?? id;
}

export function isContagiousAilment(id: AilmentId): boolean {
  return AILMENTS[id]?.contagious === true;
}

export function isInjuredAilment(id: AilmentId): boolean {
  return id !== 'none' && id !== 'banded_lost';
}

/** Wave 3: ailments that ground a bird (it cannot fly until it heals). Illnesses, a broken wing and foot/leg injuries keep a bird hopping on the floor. */
const GROUNDING_AILMENTS: AilmentId[] = [
  'wing_injury',
  'leg_injury',
  'stringfoot',
  'canker',
  'coccidiosis',
  'sour_crop',
  'respiratory_infection',
  'respiratory_fluffed',
  'pmv_wobble',
  'puncture_vet',
  'internal_worms',
  'blow_dart',
  'partial_blind',
  'blind',
  'crop_blockage',
  'hit_by_car',
  'hawk_attack',
  'bullied_scalp',
];

/** True when this ailment still lets a grown pigeon fly short hops (e.g. healthy, a lost band, a shallow scrape or mites). */
export function canFlyWithAilment(id: AilmentId): boolean {
  return !GROUNDING_AILMENTS.includes(id);
}

/**
 * Wave 3: can this bird fly right now? It must be a grown adult, have no bandage or splint on,
 * have an ailment that allows flight, and have no wing-droop or wobble disability.
 * A mild limp or a stub toe does not stop a pigeon from flying.
 */
export function canBirdFly(bird: Pigeon): boolean {
  if (bird.lifeStage !== 'adult') return false;
  if (bird.wrapStyleId != null) return false;
  // v1.38: blind and partially blind residents stay on the floor with low bowls for safety.
  if (bird.hasPermanentDisability && (bird.disabilityType === 'wing_droop' || bird.disabilityType === 'wobble' || bird.disabilityType === 'blind' || bird.disabilityType === 'partial_blind')) return false;
  return canFlyWithAilment(bird.ailment);
}

export function isWave1Ailment(id: AilmentId): boolean {
  return AILMENTS[id]?.wave === 1;
}

export function ailmentRp(id: AilmentId): number {
  return AILMENTS[id]?.rp ?? 0;
}

export function initialHealthFor(ailment: AilmentId): number {
  switch (ailment) {
    case 'stringfoot': return 82;
    case 'wing_injury': return 72;
    case 'leg_injury': return 72;
    case 'open_wound': return 80;
    case 'canker': return 68;
    case 'respiratory_infection': return 70;
    case 'coccidiosis': return 68;
    case 'sour_crop': return 72;
    case 'banded_lost': return 90;
    case 'feather_mites': return 80;
    case 'respiratory_fluffed': return 70;
    case 'pmv_wobble': return 78;
    case 'puncture_vet': return 88;
    case 'event_release_domestic': return 78;
    case 'internal_worms': return 74;
    case 'blow_dart': return 74;
    case 'event_painted': return 76;
    case 'partial_blind': return 82;
    case 'blind': return 84;
    case 'crop_blockage': return 72;
    case 'hit_by_car': return 70;
    case 'hawk_attack': return 74;
    case 'bullied_scalp': return 80;
    default: return 100;
  }
}

export interface OutcomeResult {
  permanent: boolean;
  disabilityType?: DisabilityType;
  label: string;
  message: string;
}

export function rollOutcome(ailment: AilmentId, rng: () => number = Math.random): OutcomeResult {
  switch (ailment) {
    case 'stringfoot':
      if (rng() < BALANCE.OUTCOMES.stringfootFullHeal) {
        return { permanent: false, label: 'Full heal', message: 'All threads are gone and the toes look bright and healthy!' };
      }
      return { permanent: true, disabilityType: 'stub_toe', label: 'Stub-toe quirk', message: 'The toes healed with a tiny stub-toe quirk. This gentle survivor stays as a Sanctuary Resident.' };
    case 'wing_injury':
      if (rng() < BALANCE.OUTCOMES.wingFullHeal) {
        return { permanent: false, label: 'Straight heal', message: 'The wing lifts evenly again. Ready for a happy release!' };
      }
      return { permanent: true, disabilityType: 'wing_droop', label: 'Permanent droop', message: 'The wing healed with a permanent droop. This sweet bird joins the forever sanctuary.' };
    case 'leg_injury':
      if (rng() < BALANCE.OUTCOMES.legFullHeal) {
        return { permanent: false, label: 'Full heal', message: 'Both legs take weight evenly. Time to stretch those wings!' };
      }
      return { permanent: true, disabilityType: 'mild_limp', label: 'Mild permanent limp', message: 'The leg healed with a mild permanent limp. This brave bird stays in the sanctuary.' };
    case 'canker':
      return { permanent: false, label: 'Cleared', message: 'The water course worked. Canker has fully cleared and the bird is no longer contagious.' };
    case 'banded_lost':
      return { permanent: true, label: 'Permanent Sanctuary Resident', message: 'A lost domestic cannot go back to the wild. Welcome home forever.' };
    case 'respiratory_infection':
    case 'respiratory_fluffed':
      return { permanent: false, label: 'Cleared', message: 'The warmth and medicated-water course worked. Breathing is calm and clear, and this bird is no longer contagious.' };
    case 'coccidiosis':
      return { permanent: false, label: 'Cleared', message: 'The Anti-Cocci Drops and clean tray worked. This bird is bright, hungry and no longer contagious.' };
    case 'sour_crop':
      return { permanent: false, label: 'Cleared', message: 'The Antifungal Crop Drops worked and the crop empties well again. Ready for a happy release!' };
    case 'feather_mites':
      return { permanent: false, label: 'Cleared', message: 'Every mite is gone and the feathers are smooth again. Ready to fly free!' };
    case 'open_wound':
      return { permanent: false, label: 'Healed clean', message: 'The scrape closed cleanly under the ointment and pad. Fresh feathers are growing back already!' };
    case 'pmv_wobble':
      return { permanent: true, disabilityType: 'wobble', label: 'Permanent Sanctuary Resident', message: 'The wobble never fully leaves. This gentle survivor stays as a Sanctuary Resident with soft beds and wide ramps.' };
    case 'puncture_vet':
      return { permanent: false, label: 'Vet treated', message: 'The avian vet van returned this bird healthy and bright-eyed, with a new Field Guide badge.' };
    case 'event_release_domestic':
      return { permanent: true, label: 'Permanent Sanctuary Resident', message: 'Bred in captivity, this gentle bird lacks feral survival instincts. It settles into its quiet corner — a Sanctuary Resident for life!' };
    case 'internal_worms':
      return { permanent: false, label: 'Cleared', message: 'The Anti-Worm Drops and clean tray worked. This bird is bright, hungry and no longer contagious.' };
    case 'blow_dart':
      if (rng() < BALANCE.OUTCOMES.dartFullHeal) {
        return { permanent: false, label: 'Full heal', message: 'The tiny spot closed cleanly and the wing lifts evenly again. Ready for a happy release!' };
      }
      return { permanent: true, disabilityType: 'wing_droop', label: 'Lasting wing droop', message: 'The wing healed with a lasting droop. This gentle survivor stays as a Sanctuary Resident with low perches and soft beds.' };
    case 'event_painted':
      return { permanent: true, label: 'Permanent Sanctuary Resident', message: 'The paint is washed away and the real feathers shine through. Painted for an event release, this gentle bird settles into its quiet corner — a Sanctuary Resident for life!' };
    case 'partial_blind':
      return { permanent: true, disabilityType: 'partial_blind', label: 'Permanent Sanctuary Resident', message: 'One eye stays cloudy, so this gentle bird could not stay safe in the wild. It settles into the sanctuary with bowls on its seeing side — a Sanctuary Resident for life!' };
    case 'blind':
      return { permanent: true, disabilityType: 'blind', label: 'Permanent Sanctuary Resident', message: 'Blind pigeons cannot find food or avoid danger outdoors. This sweet bird settles into the sanctuary with bowls always in the same spot — a Sanctuary Resident for life!' };
    case 'crop_blockage':
      return { permanent: false, label: 'Cleared', message: 'The warm compress and tiny water sips softened the blockage. The crop empties well again — ready for a happy release!' };
    case 'hit_by_car':
      return { permanent: false, label: 'Vet treated', message: 'The avian vet van returned this bird healthy and bright-eyed, with a new Field Guide badge.' };
    case 'hawk_attack':
      if (rng() < BALANCE.OUTCOMES.hawkFullHeal) {
        return { permanent: false, label: 'Full heal', message: 'The feathers settle, the trembling stops and the shallow scratches close cleanly. Ready for a happy release!' };
      }
      return { permanent: true, disabilityType: 'wing_droop', label: 'Lasting wing droop', message: 'The wing healed with a lasting droop. This gentle survivor stays as a Sanctuary Resident with low perches and soft beds.' };
    case 'bullied_scalp':
      return { permanent: false, label: 'Healed clean', message: 'The pecked patch closed cleanly and new feathers are already peeking through. Ready for a calm release!' };
    default:
      return { permanent: false, label: 'Healthy', message: 'Bright eyes, warm toes, steady stance.' };
  }
}

/**
 * Severity-aware outcome. Flawless care on a MILD intake always heals straight (0% surprise droop/limp/stub).
 * Only SEVERE intakes roll the risk table. Overdue unwraps never add penalty.
 */
export function rollOutcomeFor(bird: Pigeon, rng: () => number = Math.random): OutcomeResult {
  const severity = bird.intakeSeverity ?? 'mild';
  if (severity === 'mild') {
    if (bird.ailment === 'wing_injury') return { permanent: false, label: 'Straight heal', message: 'The wing lifts evenly again. Ready for a happy release!' };
    if (bird.ailment === 'leg_injury') return { permanent: false, label: 'Full heal', message: 'Both legs take weight evenly. Time to stretch those wings!' };
    if (bird.ailment === 'stringfoot') return { permanent: false, label: 'Full heal', message: 'All threads are gone and the toes look bright and healthy!' };
    if (bird.ailment === 'hawk_attack') return { permanent: false, label: 'Full heal', message: 'The feathers settle, the trembling stops and the shallow scratches close cleanly. Ready for a happy release!' };
  }
  return rollOutcome(bird.ailment, rng);
}

/**
 * v1.51: which wild intakes arrive severe. Hawk attacks always do; the other risk-bearing cases
 * (wing, leg, stringfoot) arrive severe about 1 in 6, picked in a stable way from the bird id so
 * no extra random draw is used. Every other case, and every other source, stays mild.
 */
export function intakeSeverityFor(ailment: AilmentId, birdId: string): IntakeSeverity {
  if (ailment === 'hawk_attack') return 'severe';
  if (ailment !== 'wing_injury' && ailment !== 'leg_injury' && ailment !== 'stringfoot') return 'mild';
  const n = Number(String(birdId).replace(/\D/g, ''));
  return Number.isFinite(n) && n > 0 && n % 6 === 0 ? 'severe' : 'mild';
}

export function tellForBird(bird: Pigeon): string[] {
  const def = AILMENTS[bird.ailment];
  if (bird.ailment === 'none') {
    if (bird.hasPermanentDisability) {
      if (bird.disabilityType === 'blind') return ['Both eyes clouded, listens closely', 'Knows the room by sound and touch', 'A forever sanctuary friend'];
      if (bird.disabilityType === 'partial_blind') return ['One eye cloudy, sees well on the other side', 'Turns the head to keep you in view', 'A forever sanctuary friend'];
      return ['Bright eyes and a curious tilt', 'Moves comfortably at their own pace', 'A forever sanctuary friend'];
    }
    return def.tells;
  }
  return def.tells;
}

export function recoveryProgress(bird: Pigeon, nowMs: number): { totalMs: number; remainingMs: number; pct: number; ready: boolean } {
  if (bird.treatmentStage <= 0 || bird.healCompleteAtMs == null) {
    return { totalMs: 0, remainingMs: 0, pct: 0, ready: false };
  }
  const totalMs = healDurationMs(bird.ailment, bird.treatmentStage);
  const remainingMs = Math.max(0, bird.healCompleteAtMs - nowMs);
  const pct = totalMs > 0 ? Math.min(1, Math.max(0, 1 - remainingMs / totalMs)) : 1;
  return { totalMs, remainingMs, pct, ready: remainingMs <= 0 };
}
