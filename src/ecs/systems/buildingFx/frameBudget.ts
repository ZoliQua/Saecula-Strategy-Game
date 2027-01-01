/**
 * A per-frame time budget for resumable cosmetic work (M37 snow paints):
 * `more()` is always true for the first unit after `begin()` (progress is
 * guaranteed), then while less than `ms` has passed since that unit
 * started. Every unit asks, so a cheap one (a bare-silhouette check) is
 * charged like any other.
 */
export class FrameBudget {
  private start = 0;
  private first = true;

  constructor(
    private readonly ms: number,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** Opens the budget for a new frame. */
  begin(): void {
    this.first = true;
  }

  readonly more = (): boolean => {
    if (this.first) {
      this.first = false;
      this.start = this.now();
      return true;
    }
    return this.now() - this.start < this.ms;
  };
}
