/**
 * The studio's autosave (story 15-06), free of React so its timing is tested with fake timers: the
 * changes typed wait in memory, merged, and leave in one save 800 ms after the last one (`change`),
 * at once on a step change or on leaving the page (`flush`, `keepalive` then), and on « Réessayer »
 * (`retry`). One save at a time, from the revision the last answer gave; what is typed meanwhile
 * leaves right after. A failed save keeps its changes for the next try: offline, they leave when the
 * connection returns (`online`). Nothing is written to `localStorage`: the draft lives on the server.
 */

/** The indicator, always shown: « Enregistré », « Enregistrement… », « Hors ligne… », « Échec… — Réessayer ». */
export type SaveState = { kind: "saved"; at: number | null } | { kind: "saving" } | { kind: "offline" } | { kind: "failed" };

/** What a save answered, read by the caller's `send`. */
export type SaveOutcome<D> =
  | { ok: true; draft: D; revision: number }
  /** 409 `DRAFT_CHANGED`: another device saved first; `draft` is the current one. */
  | { ok: false; conflict: D; revision: number }
  /** The request never reached the API (no network). */
  | { ok: false; offline: true }
  /** Refused or failed (429, 5xx, a field the draft cannot store…): kept for « Réessayer ». */
  | { ok: false; failed: string }
  /** The session ended, or the draft is gone: nothing more to send. */
  | { ok: false; stop: "signedOut" | "gone" };

export type DraftSaverOptions<P, D> = {
  revision: number;
  /** Sends `patch` from `revision`; `keepalive` when the page is going away. */
  send: (patch: P, revision: number, keepalive: boolean) => Promise<SaveOutcome<D>>;
  /** Two patches as one: the later one wins field by field. */
  merge: (earlier: P, later: P) => P;
  isEmpty: (patch: P) => boolean;
  onState: (state: SaveState) => void;
  onSaved: (draft: D) => void;
  /** Another device's draft, and the seller's changes not saved yet (kept: they leave on top of it). */
  onConflict: (draft: D, unsent: P) => void;
  onFailed?: (reason: string) => void;
  onStop?: (reason: "signedOut" | "gone") => void;
  delay?: number;
};

export const SAVE_DELAY_MS = 800;
/** Saves one flush may chain (changes typed meanwhile, conflicts): past it, the next change sends again. */
const MAX_ROUNDS = 6;

export class DraftSaver<P, D> {
  private revision: number;
  private pending: P | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<void> | null = null;
  private stopped = false;
  /** The page is going away: the next send, whoever starts it, goes with `keepalive`. */
  private leaving = false;
  private state: SaveState = { kind: "saved", at: null };

  constructor(private readonly options: DraftSaverOptions<P, D>) {
    this.revision = options.revision;
  }

  /** A change typed: kept, and sent once nothing more is typed for the delay. */
  change(patch: P): void {
    if (this.stopped) return;
    this.pending = this.pending === null ? patch : this.options.merge(this.pending, patch);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.options.delay ?? SAVE_DELAY_MS);
  }

  /** Whether something typed is not saved yet (waiting, or on its way). */
  get dirty(): boolean {
    return this.pending !== null || this.inFlight !== null;
  }

  /**
   * Sends what waits now (a step change, « Publier », leaving the page); resolves once nothing waits
   * any more, or a save failed. After a conflict the seller's changes leave again on the new revision.
   * `keepalive` (the page is going away) sends at once, without waiting for a save on its way.
   */
  async flush(keepalive = false): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (keepalive) {
      this.leaving = true;
      // A save on its way: what was typed meanwhile leaves right after it, from the revision it
      // gives (a stale revision would only earn a 409). A page that is really closing may not run
      // this second send: the last change is then lost, as the spec accepts for `pagehide`.
      while (this.inFlight && !this.stopped) await this.inFlight;
      if (this.pending !== null && !this.stopped) await this.sendNow(true);
      this.leaving = false;
      return;
    }
    for (let round = 0; round < MAX_ROUNDS && !this.stopped; round++) {
      if (this.inFlight) {
        await this.inFlight;
        continue;
      }
      if (this.pending === null) return;
      await this.sendNow(false);
      if (this.state.kind === "failed" || this.state.kind === "offline") return;
    }
  }

  /** « Réessayer », or the connection back: what failed leaves again. */
  retry(): Promise<void> {
    return this.flush();
  }

  /** The page closes the studio: no more timer, nothing sent after. */
  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private setState(state: SaveState) {
    this.state = state;
    this.options.onState(state);
  }

  private sendNow(keepalive: boolean): Promise<void> {
    const patch = this.pending;
    if (patch === null || this.options.isEmpty(patch)) {
      this.pending = null;
      return Promise.resolve();
    }
    this.pending = null;
    if (this.leaving) {
      keepalive = true;
      this.leaving = false;
    }
    this.setState({ kind: "saving" });
    const run = (async () => {
      let outcome: SaveOutcome<D>;
      try {
        outcome = await this.options.send(patch, this.revision, keepalive);
      } catch {
        outcome = { ok: false, offline: true };
      }
      this.inFlight = null;
      if (outcome.ok) {
        this.revision = outcome.revision;
        this.options.onSaved(outcome.draft);
        this.setState(this.pending === null ? { kind: "saved", at: Date.now() } : { kind: "saving" });
        return;
      }
      if ("conflict" in outcome) {
        // A revision this saver already holds was written by its own save: no other device.
        const own = outcome.revision === this.revision;
        this.revision = outcome.revision;
        // The seller's changes go again, on top of the current draft.
        this.pending = this.pending === null ? patch : this.options.merge(patch, this.pending);
        if (!own) this.options.onConflict(outcome.conflict, this.pending);
        // Never left behind « Enregistré »: the indicator says it is on its way, and it leaves.
        this.setState({ kind: "saving" });
        if (!this.timer) this.timer = setTimeout(() => void this.flush(), this.options.delay ?? SAVE_DELAY_MS);
        return;
      }
      if ("stop" in outcome) {
        this.stopped = true;
        this.options.onStop?.(outcome.stop);
        return;
      }
      // Kept for the next try, under what was typed meanwhile.
      this.pending = this.pending === null ? patch : this.options.merge(patch, this.pending);
      if ("offline" in outcome) this.setState({ kind: "offline" });
      else {
        this.setState({ kind: "failed" });
        this.options.onFailed?.(outcome.failed);
      }
    })();
    this.inFlight = run;
    return run;
  }
}
