/**
 * v1.62: optional custom music stems from audio/manifest.json.
 * Used by the web and portal builds only; the stripped build swaps this module for customMusicStub.ts,
 * so the stripped bundle contains no fetch() or network code.
 */
const CUSTOM_AUDIO_MANIFEST = 'audio/manifest.json';

export interface CustomMusicTrack {
  buffer: AudioBuffer;
  volume: number;
}

/** Returns the first track from audio/manifest.json, or null when no custom stems exist. */
export async function loadCustomMusic(ctx: BaseAudioContext): Promise<CustomMusicTrack | null> {
  try {
    const res = await fetch(CUSTOM_AUDIO_MANIFEST, { cache: 'force-cache' });
    if (!res.ok) return null;
    const manifest = (await res.json()) as { tracks?: Array<{ file?: string; volume?: number }> };
    const track = manifest.tracks?.[0];
    if (!track?.file) return null;
    const audioRes = await fetch(`audio/${track.file}`);
    if (!audioRes.ok) return null;
    const arr = await audioRes.arrayBuffer();
    const buffer = await ctx.decodeAudioData(arr);
    return { buffer, volume: Math.max(0.2, Math.min(1, track.volume ?? 0.8)) };
  } catch {
    // No custom stems available: keep the synthesized cozy loop.
    return null;
  }
}
