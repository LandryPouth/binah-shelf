import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DraftSaver, type SaveOutcome, type SaveState } from "@/lib/draft-autosave";
import { saveDraft } from "@/lib/listing-drafts";

type Patch = Record<string, string>;
type Draft = { revision: number; values: Patch };

/** A saver over a fake API: `answers` say what each send gets, in order (a saved draft by default). */
function saverWith(answers: Array<(patch: Patch, revision: number) => SaveOutcome<Draft>> = []) {
  const sent: Array<{ patch: Patch; revision: number; keepalive: boolean }> = [];
  const states: SaveState["kind"][] = [];
  const conflicts: Array<{ draft: Draft; unsent: Patch }> = [];
  const saved: Draft[] = [];
  const refreshed: Array<{ draft: Draft; unsent: Patch }> = [];
  const saver = new DraftSaver<Patch, Draft>({
    revision: 1,
    send: async (patch, revision, keepalive) => {
      sent.push({ patch, revision, keepalive });
      const answer = answers.shift();
      return answer ? answer(patch, revision) : { ok: true, draft: { revision: revision + 1, values: patch }, revision: revision + 1 };
    },
    merge: (a, b) => ({ ...a, ...b }),
    isEmpty: (patch) => Object.keys(patch).length === 0,
    onState: (state) => states.push(state.kind),
    onSaved: (draft) => saved.push(draft),
    onConflict: (draft, unsent) => conflicts.push({ draft, unsent }),
    onRefresh: (draft, unsent) => refreshed.push({ draft, unsent }),
  });
  return { saver, sent, states, conflicts, saved, refreshed };
}

describe("the studio's autosave (story 15-06)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("criterion 2: one save leaves 800 ms after the last keystroke, not one per keystroke", async () => {
    const { saver, sent, states } = saverWith();
    for (const title of ["V", "Vi", "Vil", "Ville"]) {
      saver.change({ title });
      await vi.advanceTimersByTimeAsync(300);
    }
    expect(sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(800);
    expect(sent).toEqual([{ patch: { title: "Ville" }, revision: 1, keepalive: false }]);
    expect(states).toEqual(["saving", "saved"]);
    // The next save starts from the revision the answer gave.
    saver.change({ author: "Mongo Beti" });
    await vi.advanceTimersByTimeAsync(800);
    expect(sent[1]).toMatchObject({ patch: { author: "Mongo Beti" }, revision: 2 });
  });

  it("review round 3 P3: a change waiting its delay is « saving » at once, said once; offline stays offline", async () => {
    const { saver, states } = saverWith([() => ({ ok: false, offline: true })]);
    saver.change({ title: "V" });
    expect(states).toEqual(["saving"]);
    await vi.advanceTimersByTimeAsync(800);
    expect(states).toEqual(["saving", "offline"]);
    saver.change({ title: "Vi" });
    expect(states.at(-1)).toBe("offline");
  });

  it("a step change sends at once; leaving the page sends with keepalive", async () => {
    const { saver, sent } = saverWith();
    saver.change({ title: "Ville cruelle" });
    await saver.flush();
    expect(sent).toEqual([{ patch: { title: "Ville cruelle" }, revision: 1, keepalive: false }]);
    saver.change({ price: "2500" });
    await saver.flush(true);
    expect(sent[1]).toEqual({ patch: { price: "2500" }, revision: 2, keepalive: true });
    // Nothing waiting: nothing sent.
    await saver.flush();
    expect(sent).toHaveLength(2);
  });

  it("criterion 2: a failed save says so and keeps its changes; « Réessayer » sends them with what was typed since", async () => {
    const { saver, sent, states } = saverWith([() => ({ ok: false, failed: "server" })]);
    saver.change({ title: "Ville" });
    await vi.advanceTimersByTimeAsync(800);
    expect(states).toEqual(["saving", "failed"]);
    saver.change({ author: "Eza Boto" });
    await saver.retry();
    expect(sent[1]).toEqual({ patch: { title: "Ville", author: "Eza Boto" }, revision: 1, keepalive: false });
    expect(states.at(-1)).toBe("saved");
  });

  it("offline: the changes wait in memory and leave when the connection returns", async () => {
    const { saver, sent, states } = saverWith([
      () => {
        throw new TypeError("Failed to fetch");
      },
    ]);
    saver.change({ title: "Ville" });
    await vi.advanceTimersByTimeAsync(800);
    expect(states.at(-1)).toBe("offline");
    expect(saver.dirty).toBe(true);
    await saver.retry();
    expect(sent.map((s) => s.patch)).toEqual([{ title: "Ville" }, { title: "Ville" }]);
    expect(states.at(-1)).toBe("saved");
    expect(saver.dirty).toBe(false);
  });

  it("criterion 9: a conflict takes the other device's draft and sends the seller's unsent change on its revision", async () => {
    const other: Draft = { revision: 7, values: { title: "Ailleurs", author: "Autre" } };
    const { saver, sent, conflicts } = saverWith([() => ({ ok: false, conflict: other, revision: 7 })]);
    saver.change({ price: "3000" });
    await saver.flush();
    expect(conflicts).toEqual([{ draft: other, unsent: { price: "3000" } }]);
    expect(sent.map(({ patch, revision }) => ({ patch, revision }))).toEqual([
      { patch: { price: "3000" }, revision: 1 },
      { patch: { price: "3000" }, revision: 7 },
    ]);
  });

  it("what is typed during a save leaves right after it, never two saves at once", async () => {
    let release!: () => void;
    const { saver, sent } = saverWith([
      (_patch, revision) => {
        return { ok: true, draft: { revision: revision + 1, values: {} }, revision: revision + 1 };
      },
    ]);
    // Hold the first answer until released.
    const slow = new Promise<void>((resolve) => (release = resolve));
    const send = (saver as unknown as { options: { send: (...args: unknown[]) => Promise<unknown> } }).options;
    const original = send.send;
    send.send = async (...args) => {
      await slow;
      return original(...args);
    };
    saver.change({ title: "A" });
    const first = saver.flush();
    saver.change({ author: "B" });
    const second = saver.flush();
    release();
    await Promise.all([first, second]);
    expect(sent.map(({ patch, revision }) => ({ patch, revision }))).toEqual([
      { patch: { title: "A" }, revision: 1 },
      { patch: { author: "B" }, revision: 2 },
    ]);
  });

  it("a signed-out or deleted draft stops the saves", async () => {
    const { saver, sent } = saverWith([() => ({ ok: false, stop: "gone" })]);
    saver.change({ title: "A" });
    await saver.flush();
    saver.change({ title: "B" });
    await vi.advanceTimersByTimeAsync(800);
    expect(sent).toHaveLength(1);
  });

  it("integration with 10-03: a suspended shop's save (403 SHOP_NOT_APPROVED) stops the saves, never sent again by typing, « Réessayer » or the network", async () => {
    const refused = vi.fn(async () => new Response(JSON.stringify({ error: { code: "SHOP_NOT_APPROVED", message: "Votre boutique est suspendue" } }), { status: 403, headers: { "content-type": "application/json" } }));
    const outcome = await saveDraft("d1", { copy: { priceXaf: 2600 } }, 3, false, refused as unknown as typeof fetch);
    expect(outcome).toEqual({ ok: false, stop: "refused" });
    expect(refused).toHaveBeenCalledTimes(1);

    const { saver, sent } = saverWith([() => ({ ok: false, stop: "refused" })]);
    saver.change({ title: "A" });
    await saver.flush();
    saver.change({ title: "B" });
    await vi.advanceTimersByTimeAsync(800);
    await saver.retry();
    expect(sent).toHaveLength(1);
  });

  it("story 10-04 review round 3 P2: a save of a removed copy's change (409 LISTING_REMOVED) stops the saves; another 409 stays a failure", async () => {
    const json = (code: string) => new Response(JSON.stringify({ error: { code } }), { status: 409, headers: { "content-type": "application/json" } });
    const removed = vi.fn(async () => json("LISTING_REMOVED"));
    expect(await saveDraft("d1", { copy: { priceXaf: 2600 } }, 3, false, removed as unknown as typeof fetch)).toEqual({ ok: false, stop: "removed" });
    const other = vi.fn(async () => json("LISTING_RESERVED"));
    expect(await saveDraft("d1", { copy: { priceXaf: 2600 } }, 3, false, other as unknown as typeof fetch)).toEqual({ ok: false, failed: "LISTING_RESERVED" });

    const { saver, sent, states } = saverWith([() => ({ ok: false, stop: "removed" })]);
    saver.change({ title: "A" });
    await saver.flush();
    // Review round 4: never left on « Enregistrement… » (it would hold the leave guard while the refresh fails).
    expect(states.at(-1)).toBe("saved");
    saver.change({ title: "B" });
    await vi.advanceTimersByTimeAsync(800);
    await saver.retry();
    expect(sent).toHaveLength(1);
  });

  it("review round 1 P1: a change typed during a slow save, then the page hidden, leaves after it on the new revision", async () => {
    const sent: Array<{ patch: Patch; revision: number; keepalive: boolean }> = [];
    const states: SaveState["kind"][] = [];
    const conflicts: Patch[] = [];
    let release: (() => void) | null = null;
    let serverRevision = 1;
    const saver = new DraftSaver<Patch, Draft>({
      revision: 1,
      send: async (patch, revision, keepalive) => {
        sent.push({ patch, revision, keepalive });
        if (sent.length === 1) await new Promise<void>((resolve) => (release = resolve));
        // The server's own rule: a stale revision is refused.
        if (revision !== serverRevision) return { ok: false, conflict: { revision: serverRevision, values: {} }, revision: serverRevision };
        serverRevision += 1;
        return { ok: true, draft: { revision: serverRevision, values: patch }, revision: serverRevision };
      },
      merge: (a, b) => ({ ...a, ...b }),
      isEmpty: (patch) => Object.keys(patch).length === 0,
      onState: (state) => states.push(state.kind),
      onSaved: () => {},
      onConflict: (_draft, unsent) => conflicts.push(unsent),
    });
    saver.change({ title: "Ville cruelle" });
    await vi.advanceTimersByTimeAsync(800);
    expect(sent).toHaveLength(1);
    // Typed while the title is on its way, then the seller switches apps.
    saver.change({ author: "Mongo Beti" });
    const hidden = saver.flush(true);
    (release as unknown as () => void)();
    await hidden;
    await vi.advanceTimersByTimeAsync(2000);
    expect(conflicts).toEqual([]);
    expect(sent[1]).toEqual({ patch: { author: "Mongo Beti" }, revision: 2, keepalive: true });
    expect(saver.dirty).toBe(false);
    expect(states.at(-1)).toBe("saved");
  });

  it("a 409 from another device is a conflict: told once, and the change goes again by itself on its revision", async () => {
    const { saver, sent, states, conflicts } = saverWith([
      () => ({ ok: false, conflict: { revision: 5, values: { title: "other" } }, revision: 5 }),
    ]);
    saver.change({ title: "Ville cruelle" });
    await vi.advanceTimersByTimeAsync(800);
    // A real conflict (revision 5, not ours): told, and the change goes again by itself.
    expect(conflicts).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(sent[1]).toMatchObject({ patch: { title: "Ville cruelle" }, revision: 5 });
    expect(saver.dirty).toBe(false);
    expect(states.at(-1)).toBe("saved");
  });

  it("review round 2 P3: a save whose answer was lost (offline) but written is no conflict when its own revision comes back in a 409", async () => {
    const { saver, sent, conflicts, states } = saverWith([
      // Written as revision 2, but the answer never came back.
      () => ({ ok: false, offline: true }),
      // Sent again from revision 1: the API names the revision that save made.
      () => ({ ok: false, conflict: { revision: 2, values: { title: "Ville" } }, revision: 2 }),
    ]);
    saver.change({ title: "Ville" });
    await vi.advanceTimersByTimeAsync(800);
    expect(states.at(-1)).toBe("offline");
    await saver.retry();
    await vi.advanceTimersByTimeAsync(2000);
    expect(conflicts).toEqual([]);
    expect(sent.at(-1)).toMatchObject({ patch: { title: "Ville" }, revision: 2 });
    expect(saver.dirty).toBe(false);
    expect(states.at(-1)).toBe("saved");
  });

  it("review round 3 P2-1: that revision made by another device meanwhile: its draft is still shown (refreshed), the change sent on it", async () => {
    const other = { revision: 2, values: { author: "Other device" } };
    const { saver, sent, conflicts, refreshed } = saverWith([
      () => ({ ok: false, offline: true }),
      () => ({ ok: false, conflict: other, revision: 2 }),
    ]);
    saver.change({ title: "Mine" });
    await vi.advanceTimersByTimeAsync(800);
    await saver.retry();
    await vi.advanceTimersByTimeAsync(2000);
    expect(conflicts).toEqual([]);
    expect(refreshed).toEqual([{ draft: other, unsent: { title: "Mine" } }]);
    expect(sent.at(-1)).toMatchObject({ patch: { title: "Mine" }, revision: 2 });
  });

  it("review round 2 P1: the studio closed (a link inside the app) sends what waits at once with keepalive, then nothing more", async () => {
    const { saver, sent } = saverWith();
    saver.change({ title: "Ville cruelle" });
    saver.close();
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toEqual([{ patch: { title: "Ville cruelle" }, revision: 1, keepalive: true }]);
    saver.change({ author: "Eza Boto" });
    await vi.advanceTimersByTimeAsync(2000);
    expect(sent).toHaveLength(1);
  });

  it("a published, discarded or deleted draft (dispose) sends nothing when the studio closes; a failed discard resumes", async () => {
    const { saver, sent } = saverWith();
    saver.change({ title: "Ville cruelle" });
    saver.dispose();
    saver.close();
    await vi.advanceTimersByTimeAsync(2000);
    expect(sent).toEqual([]);
    saver.revive();
    saver.change({ author: "Eza Boto" });
    await vi.advanceTimersByTimeAsync(800);
    expect(sent).toEqual([{ patch: { title: "Ville cruelle", author: "Eza Boto" }, revision: 1, keepalive: false }]);
  });
});
