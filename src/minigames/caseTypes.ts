import type { MistakeKind } from './calm';

/** v1.38: shared options for the six new city-rescue mini-games. */
export interface CaseGameOptions {
  bolster?: boolean;
  reducedMotion?: boolean;
  onMistake?: (kind: MistakeKind) => void;
  onSound?: (name: string) => void;
  onComplete: () => void;
}

/** Hit by Car adds the urgent vet-van hand-off. */
export interface RoadRescueOptions extends CaseGameOptions {
  onVet: () => void;
}

/** Small timer set with one cleanup point for the new mini-games. */
export class CaseTimers {
  private ids = new Set<number>();
  private dead = false;

  after(ms: number, fn: () => void): void {
    const id = window.setTimeout(() => {
      this.ids.delete(id);
      if (!this.dead) fn();
    }, ms);
    this.ids.add(id);
  }

  destroy(): void {
    this.dead = true;
    for (const id of this.ids) window.clearTimeout(id);
    this.ids.clear();
  }
}

/** Rate limiter so a repeated wrong tap gives one gentle consequence, not a pile of them. */
export class MistakeGate {
  private lastAt = 0;

  allow(now = performance.now(), gapMs = 600): boolean {
    if (now - this.lastAt < gapMs) return false;
    this.lastAt = now;
    return true;
  }
}
