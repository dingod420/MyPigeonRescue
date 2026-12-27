/**
 * v1.62: custom music stub for the stripped build (Coolmath Games, Kongregate).
 * The synthesized soundtrack plays; no file is fetched from anywhere.
 */
export interface CustomMusicTrack {
  buffer: AudioBuffer;
  volume: number;
}

export async function loadCustomMusic(_ctx: BaseAudioContext): Promise<CustomMusicTrack | null> {
  return null;
}
