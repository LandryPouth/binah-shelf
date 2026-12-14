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
  /**
   * The session ended, the draft is gone, the shop may not write it (403: suspended, story 10-03), or
   * the owner removed the copy it changes (409 `LISTING_REMOVED`, story 10-04): nothing more to send,
   * since no retry can succeed.
   */
  | { ok: false; stop: StopReason };

/** Why the saves stopped for good. */
export type StopReason = "signedOut" | "gone" | "refused" | "removed";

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
  /**
   * A 409 naming the revision a save whose answer was lost would have made: most likely this saver's
   * own save, so nothing is said; but another device may have made that revision meanwhile, so the
   * current draft is still shown, with the seller's unsent changes on it (review round 3 P2-1).
   */
  onRefresh?: (draft: D, unsent: P) => void;
  onFailed?: (reason: string) => void;
  onStop?: (reason: StopReason) => void;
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
  /** The studio is gone: no timer any more, but a leaving send already started still goes. */
  private disposed = false;
  /**
   * A save whose answer never came (offline) may still have been written: the revision it would
   * have made. A 409 naming it is this saver's own save, not another device.
   */
  private maybeWritten: number | null = null;
  /** The page is going away: the next send, whoever starts it, goes with `keepalive`. */
  private leaving = false;
  private state: SaveState = { kind: "saved", at: null };

  constructor(private readonly options: DraftSaverOptions<P, D>) {
    this.revision = options.revision;
  }

  /** A change typed: kept, and sent once nothing more is typed for the delay. */
  change(patch: P): void {
    if (this.stopped || this.disposed) return;
    this.pending = this.pending === null ? patch : this.options.merge(this.pending, patch);
    // Never « Enregistré » while a change waits its delay (review round 3 P3): offline or failed stay as they are.
    if (this.state.kind === "saved") this.setState({ kind: "saving" });
    this.arm();
  }


  /** Whether something typed is not saved yet (waiting, or on its way). */
  get dirty(): boolean {
    return this.pending !== null || this.inFlight !== null;
  }

  /**
   * The server named a newer revision outside a save (« Publier » answered 409 `DRAFT_CHANGED` with
   * the draft as it now is, review 15-07 round 3): the next save leaves from it. Never goes back.
   */
  adopt(revision: number): void {
    if (revision > this.revision) this.revision = revision;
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

  /**
   * The studio closes (an in-app link, the page unmounted): what waits leaves with keepalive, after a
   * save on its way, then no timer is armed again (review round 2 P1: nothing typed is dropped).
   */
  close(): void {
    // Published, discarded or deleted already: nothing of it is sent.
    if (this.disposed) return;
    void this.flush(true);
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** The draft is being published, discarded or deleted: no timer, nothing sent until `revive` (the action failed). */
  dispose(): void {
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** The studio mounted again (React's development double mount), or a discard failed: saves resume. */
  revive(): void {
    this.disposed = false;
  }

  private arm() {
    if (this.disposed) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.options.delay ?? SAVE_DELAY_MS);
  }

  private setState(state: SaveState) {
    // « Enregistrement… » already said: not said again.
    if (state.kind === "saving" && this.state.kind === "saving") return;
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
        this.maybeWritten = null;
        this.revision = outcome.revision;
        this.options.onSaved(outcome.draft);
        this.setState(this.pending === null ? { kind: "saved", at: Date.now() } : { kind: "saving" });
        return;
      }
      if ("conflict" in outcome) {
        // The revision a save whose answer was lost would have made: that save was written, by this saver.
        const own = this.maybeWritten !== null && outcome.revision === this.maybeWritten;
        this.maybeWritten = null;
        this.revision = outcome.revision;
        // The seller's changes go again, on top of the current draft.
        this.pending = this.pending === null ? patch : this.options.merge(patch, this.pending);
        if (own) this.options.onRefresh?.(outcome.conflict, this.pending);
        else this.options.onConflict(outcome.conflict, this.pending);
        // Never left behind « Enregistré »: the indicator says it is on its way, and it leaves.
        this.setState({ kind: "saving" });
        if (!this.timer) this.arm();
        return;
      }
      if ("stop" in outcome) {
        this.stopped = true;
        // Nothing more will be sent: never left on « Enregistrement… », which would hold the leave guard (review 10-04 round 4).
        this.setState({ kind: "saved", at: null });
        this.options.onStop?.(outcome.stop);
        return;
      }
      // Kept for the next try, under what was typed meanwhile.
      this.pending = this.pending === null ? patch : this.options.merge(patch, this.pending);
      if ("offline" in outcome) {
        // The request may have been written before the network went: its revision is remembered.
        this.maybeWritten = this.revision + 1;
        this.setState({ kind: "offline" });
      }
      else {
        this.setState({ kind: "failed" });
        this.options.onFailed?.(outcome.failed);
      }
    })();
    this.inFlight = run;
    return run;
  }
}
