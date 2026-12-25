My Pigeon Rescue — Audio folder
==============================

All sound is generated procedurally at runtime with the Web Audio API
(see src/engine/audio.ts). No audio files are required to play.

Soundscape overview
-------------------
- SFX bank: clicks, snips, sprays, coos, purchases, unlocks, furniture place,
  pickup, rotate, window, treats, hatch, weather chimes and more, all pitched
  per bird attitude.
- Background music: four synthesized loops that crossfade with your scene —
  cozy (rescue room by day), aviary (Outdoor Aviary by day), city (city
  zones) and night (evening, night, dusk/rain/snow in the aviary).
- Environment noise: layered loops (room tone, breeze, leaves, rain, wind,
  city traffic, crickets) plus soft one-shot birds, coos and rain drips.
  The mix follows the room, aviary weather preset and city zone.
- Music, Sound effects and Environment each have their own volume slider in
  Settings (plus Mute all sound); all are saved.

Custom music stems (optional)
-----------------------------
The game looks for `public/audio/manifest.json`. When the setting
`useCustomMusic` is enabled and a manifest is present, the game loops your
custom music track and automatically falls back to the built-in synth
soundtrack if loading fails. Custom stems replace all music moods.

Manifest format (file paths are relative to /audio/):

{
  "tracks": [
    { "file": "cozy_day.ogg", "volume": 0.8 }
  ]
}

The first track in `tracks` is the one loaded and looped. `volume` is optional
(0.2–1.0, default 0.8). Use .ogg or .mp3 files you own or that are licensed
for your project.

Notes
-----
- Keep any custom music gentle and low-pressure.
- Adding files here is optional and not needed to play.
