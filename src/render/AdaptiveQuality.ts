/**
 * Keeps the frame rate comfortable on slower GPUs by stepping the internal
 * pixel-art resolution down (360 -> 300 -> 240 lines). The look is unchanged:
 * pixels just get a little larger. It steps back up at most a couple of times
 * if there is plenty of headroom, so it never oscillates.
 */
export class AdaptiveQuality {
  private readonly levels = [360, 300, 240, 200];
  // phones and tablets start one step down; they climb back if they keep up
  private i = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900 ? 1 : 0;
  private ema = 16.7;
  private slowFor = 0;
  private fastFor = 0;
  private warm = 0;
  private upgradesLeft = 2;

  constructor(private apply: (height: number) => void, public enabled = true) {}

  get height() { return this.levels[this.i]; }

  /** @param ms real (unclamped) frame interval in milliseconds */
  sample(ms: number) {
    if (!this.enabled || document.hidden) return;
    if (ms > 250) return; // tab switches, debugger pauses, etc.
    this.warm += ms;
    if (this.warm < 3000) return; // let shaders compile and caches settle
    this.ema += (ms - this.ema) * 0.05;
    const dt = ms / 1000;
    if (this.ema > 34 && this.i < this.levels.length - 1) {
      this.slowFor += dt; this.fastFor = 0;
      if (this.slowFor > 2.5) this.step(1);
    } else if (this.ema < 14 && this.i > 0 && this.upgradesLeft > 0) {
      this.fastFor += dt; this.slowFor = 0;
      if (this.fastFor > 10) { this.upgradesLeft--; this.step(-1); }
    } else { this.slowFor = 0; this.fastFor = 0; }
  }

  private step(d: number) {
    this.i += d;
    this.slowFor = this.fastFor = 0;
    this.warm = 1500; // short settle period after a change
    this.ema = 16.7;
    this.apply(this.levels[this.i]);
  }
}
