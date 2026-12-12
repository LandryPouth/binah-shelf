import { describe, expect, it } from "vitest";
import { FakeTranslationProvider } from "../testing/fake.provider.js";
import { InMemoryLedger } from "../testing/memory-ledger.js";
import { InMemoryStore } from "../testing/memory-store.js";
import { PendingCosts } from "./budgets.js";
import { Circuit, failureKind } from "./circuit.js";
import { type FailedRestores, type InFlight, localize } from "./localize.js";
import type { Logger, ProviderResult, TranslateRequest } from "./ports.js";

/** The guardrails of story 12-05 around `localize`: masking, single-flight, batches, circuit, budgets, register, switch. */

const QUOTA = Object.assign(new Error("quota"), { name: "TranslationProviderError", kind: "quota" });

function setup(options: ConstructorParameters<typeof FakeTranslationProvider>[0] = {}) {
  const provider = new FakeTranslationProvider(options);
  const store = new InMemoryStore();
  const ledger = new InMemoryLedger();
  const warnings: { message: string; meta?: Record<string, unknown> }[] = [];
  const logger: Logger = { warn: (message, meta) => warnings.push({ message, meta }) };
  let now = Date.parse("2026-12-12T10:00:00Z");
  const clock = { now: () => now, set: (iso: string) => void (now = Date.parse(iso)) };
  return { provider, store, ledger, warnings, logger, clock };
}

const fr = (text: string, author = "store:a") => ({ text, sourceLang: "fr", author });

describe("masking (R1, criterion 1)", () => {
  it("the provider receives none of the number, the email or the amount, and the result restores all three", async () => {
    const { provider, store, logger } = setup();
    const text = "Appelez le 6 99 12 34 56 ou écrivez à page237@mail.cm, 7 500 F";
    const [field] = await localize([fr(text)], "en", { provider, store, logger });
    const sent = provider.calls.flatMap((call) => call.texts).join("\n");
    for (const piece of ["6 99 12 34 56", "699123456", "page237@mail.cm", "7 500 F", "7 500"]) expect(sent).not.toContain(piece);
    expect(provider.calls[0]!.request.protectedTag).toBe("x");
    expect(field).toMatchObject({ status: "translated", value: "[en] Appelez le 6 99 12 34 56 ou écrivez à page237@mail.cm, 7 500 F" });
    // The memory keeps the reader's text, restored.
    expect([...store.entries.values()][0]!.text).toContain("page237@mail.cm");
  });

  it("a text that is only protected pieces is not sent (skipped)", async () => {
    const { provider, store } = setup();
    const [field] = await localize([fr("699123456 page237@mail.cm")], "en", { provider, store });
    expect(provider.calls).toHaveLength(0);
    expect(field).toMatchObject({ status: "skipped", value: "699123456 page237@mail.cm" });
  });

  it("a translation that loses a tag shows the original, failed, and is not kept", async () => {
    const { store, logger, warnings } = setup();
    const lossy = {
      name: "lossy",
      optionsFingerprint: "lossy:v1",
      translate: async (texts: string[]): Promise<ProviderResult[]> => texts.map(() => ({ text: "Call me", detectedSourceLang: "fr", billedCharacters: 3 })),
    };
    const [field] = await localize([fr("Appelez le 699123456")], "en", { provider: lossy, store, logger });
    expect(field).toMatchObject({ status: "failed", value: "Appelez le 699123456" });
    expect(store.entries.size).toBe(0);
    expect(warnings.map((w) => w.message)).toContain("translation restore failed");
    expect(JSON.stringify(warnings)).not.toContain("699123456");
  });
});

describe("single-flight (R2, criterion 2)", () => {
  it("20 concurrent reads of the same uncached text make one provider call", async () => {
    const { provider, store } = setup({ latencyMs: 30 });
    const inflight: InFlight = new Map();
    const reads = Array.from({ length: 20 }, () => localize([fr("Très bon état, annoté au crayon")], "en", { provider, store, inflight }));
    const results = await Promise.all(reads);
    expect(provider.calls).toHaveLength(1);
    for (const [field] of results) expect(field).toMatchObject({ status: "translated", value: "[en] Très bon état, annoté au crayon" });
    expect(inflight.size).toBe(0);
  });

  it("when the shared call fails, every waiting read gets the original, failed, and the next read tries again", async () => {
    const { provider, store } = setup({ latencyMs: 20, failWith: new Error("down") });
    const inflight: InFlight = new Map();
    const results = await Promise.all(Array.from({ length: 5 }, () => localize([fr("Bon état général")], "en", { provider, store, inflight })));
    expect(provider.calls).toHaveLength(1);
    for (const [field] of results) expect(field!.status).toBe("failed");
    provider.configure({ failWith: null });
    const [again] = await localize([fr("Bon état général")], "en", { provider, store, inflight });
    expect(again!.status).toBe("translated");
    expect(provider.calls).toHaveLength(2);
  });
});

describe("batches (R3, criterion 3)", () => {
  it("300 uncached descriptions: each request under the byte limit, and a failed second batch keeps the first", async () => {
    const { store } = setup();
    const maxBytes = 20 * 1024;
    const calls: string[][] = [];
    const flaky = {
      name: "flaky",
      optionsFingerprint: "flaky:v1",
      translate: async (texts: string[], request: TranslateRequest): Promise<ProviderResult[]> => {
        calls.push(texts);
        if (calls.length === 2) throw new Error("second batch lost");
        return texts.map((text) => ({ text: `[${request.targetLang}] ${text}`, detectedSourceLang: "fr", billedCharacters: text.length }));
      },
    };
    const entries = Array.from({ length: 300 }, (_, i) => fr(`Description numéro ${i} : ${"très bon état, ".repeat(20)}`));
    const results = await localize(entries, "en", { provider: flaky, store, maxRequestBytes: maxBytes });
    expect(calls.length).toBeGreaterThan(2);
    const encoder = new TextEncoder();
    for (const texts of calls) {
      expect(texts.length).toBeLessThanOrEqual(50);
      expect(texts.reduce((sum, t) => sum + encoder.encode(JSON.stringify(t)).length + 1, 0)).toBeLessThanOrEqual(maxBytes);
    }
    const lost = calls[1]!.length;
    expect(results.filter((r) => r.status === "failed")).toHaveLength(lost);
    expect(store.entries.size).toBe(300 - lost);
    // The first batch's texts are in the memory.
    const first = new Set(calls[0]!.map((t) => `[en] ${t}`));
    expect([...store.entries.values()].filter((e) => first.has(e.text))).toHaveLength(calls[0]!.length);
  });
});

describe("circuit (R4, criterion 4)", () => {
  it("after a 456, no call the same month and the field is skipped; next month calls resume", async () => {
    const { provider, store, clock } = setup({ failWith: QUOTA });
    const circuit = new Circuit();
    const deps = { provider, store, circuit, clock };
    const [first] = await localize([fr("Premier texte à traduire")], "en", deps);
    expect(first!.status).toBe("failed");
    provider.configure({ failWith: null });
    clock.set("2026-12-31T23:59:00Z");
    const [later] = await localize([fr("Deuxième texte à traduire")], "en", deps);
    expect(later!.status).toBe("skipped");
    expect(provider.calls).toHaveLength(1);
    clock.set("2027-01-01T00:00:00Z");
    const [next] = await localize([fr("Deuxième texte à traduire")], "en", deps);
    expect(next!.status).toBe("translated");
    expect(provider.calls).toHaveLength(2);
  });

  it("an open circuit still serves the memory", async () => {
    const { provider, store, clock } = setup();
    const circuit = new Circuit();
    await localize([fr("Texte déjà traduit")], "en", { provider, store, circuit, clock });
    circuit.onFailure("quota", clock.now());
    const [field] = await localize([fr("Texte déjà traduit")], "en", { provider, store, circuit, clock });
    expect(field!.status).toBe("cached");
  });
});

describe("budgets (R5, criterion 5)", () => {
  it("a shop over its daily budget gets the original, skipped; another shop's copy is still translated", async () => {
    const { provider, store, ledger, clock, warnings, logger } = setup();
    ledger.add({ day: "2026-12-12", author: "store:a", provider: "fake", billedCharacters: 290, calls: 1, failures: 0 });
    const budget = { appDailyCharacters: 10_000, authorDailyCharacters: 300 };
    const [a, b] = await localize([fr("Un texte de la boutique A", "store:a"), fr("Un texte de la boutique B", "store:b")], "en", {
      provider,
      store,
      usage: ledger,
      budget,
      clock,
      logger,
    });
    expect(a).toMatchObject({ status: "skipped", value: "Un texte de la boutique A" });
    expect(b!.status).toBe("translated");
    expect(provider.calls.flatMap((c) => c.texts)).toEqual(["Un texte de la boutique B"]);
    expect(warnings.find((w) => w.message === "translation over budget")?.meta).toMatchObject({ author: "store:a" });
  });

  it("yesterday's usage does not count today", async () => {
    const { provider, store, ledger, clock } = setup();
    ledger.add({ day: "2026-12-11", author: "store:a", provider: "fake", billedCharacters: 10_000, calls: 1, failures: 0 });
    const [a] = await localize([fr("Un texte de la boutique A")], "en", {
      provider,
      store,
      usage: ledger,
      budget: { appDailyCharacters: 10_000, authorDailyCharacters: 300 },
      clock,
    });
    expect(a!.status).toBe("translated");
  });
});

describe("register (R6, criterion 6)", () => {
  it("a translated batch adds its billed characters for today and that author; no row holds a text", async () => {
    const { provider, store, ledger, clock } = setup();
    await localize([fr("Bon état", "store:a"), fr("Couverture abîmée", "store:b"), fr("Annoté", "store:a")], "en", {
      provider,
      store,
      usage: ledger,
      clock,
    });
    expect(ledger.rows).toEqual([
      { day: "2026-12-12", author: "store:a", provider: "fake", billedCharacters: "Bon état".length + "Annoté".length, calls: 1, failures: 0 },
      { day: "2026-12-12", author: "store:b", provider: "fake", billedCharacters: "Couverture abîmée".length, calls: 1, failures: 0 },
    ]);
    expect(JSON.stringify(ledger.rows)).not.toMatch(/état|abîmée|Annoté/);
  });

  it("a failed call is registered as a failure, with nothing billed", async () => {
    const { provider, store, ledger, clock } = setup({ failWith: new Error("down") });
    await localize([fr("Bon état")], "en", { provider, store, usage: ledger, clock });
    expect(ledger.rows).toEqual([{ day: "2026-12-12", author: "store:a", provider: "fake", billedCharacters: 0, calls: 1, failures: 1 }]);
  });
});

describe("switch (R7)", () => {
  it("off: every field as written, disabled, neither the memory nor the provider asked", async () => {
    const { provider, store } = setup();
    const [field] = await localize([fr("Très bon état")], "en", { provider, store, enabled: async () => false });
    expect(field).toMatchObject({ status: "disabled", value: "Très bon état" });
    expect(provider.calls).toHaveLength(0);
    expect(store.reads).toBe(0);
  });

  it("flipped off while a batch is in flight: the batch completes and is kept, the next read is disabled", async () => {
    const { provider, store } = setup({ latencyMs: 20 });
    let on = true;
    const enabled = async () => on;
    const reading = localize([fr("Reliure solide")], "en", { provider, store, enabled });
    await new Promise((resolve) => setTimeout(resolve, 5));
    on = false;
    expect((await reading)[0]!.status).toBe("translated");
    expect(store.entries.size).toBe(1);
    expect((await localize([fr("Reliure solide")], "en", { provider, store, enabled }))[0]!.status).toBe("disabled");
  });

  it("unreadable: treated as off", async () => {
    const { provider, store } = setup();
    const [field] = await localize([fr("Très bon état")], "en", {
      provider,
      store,
      enabled: async () => {
        throw new Error("db down");
      },
    });
    expect(field!.status).toBe("disabled");
    expect(provider.calls).toHaveLength(0);
  });

  it("no provider still says not-configured, before the switch", async () => {
    const { store } = setup();
    const [field] = await localize([fr("Très bon état")], "en", { provider: null, store, enabled: async () => false });
    expect(field!.status).toBe("not-configured");
  });
});

describe("review round 1 (story 12-05)", () => {
  it("a read arriving while the memory is still being written waits for that call instead of paying again", async () => {
    const { provider } = setup();
    const store = new InMemoryStore();
    let releaseWrite!: () => void;
    let writing!: () => void;
    const writeStarted = new Promise<void>((resolve) => (writing = resolve));
    const gate = new Promise<void>((resolve) => (releaseWrite = resolve));
    const write = store.putMany.bind(store);
    store.putMany = async (entries) => {
      writing();
      await gate;
      return write(entries);
    };
    const inflight: InFlight = new Map();
    const first = localize([fr("Très bon état, annoté au crayon")], "en", { provider, store, inflight });
    await writeStarted;
    const second = localize([fr("Très bon état, annoté au crayon")], "en", { provider, store, inflight });
    await new Promise((resolve) => setTimeout(resolve, 5));
    releaseWrite();
    const [[a], [b]] = await Promise.all([first, second]);
    expect(provider.calls).toHaveLength(1);
    expect(a!.status).toBe("translated");
    expect(b).toMatchObject({ status: "translated", value: "[en] Très bon état, annoté au crayon" });
    expect(inflight.size).toBe(0);
  });

  it("two concurrent reads of one shop cannot both pass its budget: what is in flight counts", async () => {
    const { provider, store, ledger, clock } = setup({ latencyMs: 30 });
    const reserved = new PendingCosts();
    const budget = { appDailyCharacters: 10_000, authorDailyCharacters: 30 };
    const deps = { provider, store, usage: ledger, budget, clock, reserved };
    const [[a], [b]] = await Promise.all([
      localize([fr("Un premier texte assez long")], "en", deps),
      localize([fr("Un second texte assez long")], "en", deps),
    ]);
    expect([a!.status, b!.status].sort()).toEqual(["skipped", "translated"]);
    expect(provider.calls).toHaveLength(1);
    expect(reserved.isEmpty()).toBe(true);
  });

  it("a timeout counts toward the burst and registers what was sent, since the provider may still bill it", async () => {
    const { provider, store, ledger, clock } = setup({ latencyMs: 50 });
    const circuit = new Circuit({ failures: 2 });
    const text = "Couverture un peu abîmée";
    for (const t of [text, `${text} encore`]) {
      const [field] = await localize([fr(t)], "en", { provider, store, usage: ledger, clock, circuit, timeoutMs: 5 });
      expect(field!.status).toBe("failed");
    }
    expect(circuit.state(clock.now()).open).toBe(true);
    expect(ledger.rows).toEqual([
      { day: "2026-12-12", author: "store:a", provider: "fake", calls: 2, failures: 2, billedCharacters: text.length + `${text} encore`.length },
    ]);
  });

  it("an aborted or timed-out provider call is a transient failure", () => {
    expect(failureKind(Object.assign(new Error("t"), { name: "TranslationTimeoutError" }))).toBe("transient");
    expect(failureKind({ kind: "aborted" })).toBe("transient");
    expect(failureKind({ kind: "auth" })).toBe("other");
  });
});

describe("failed restores (review round 1 of 12-05, P3)", () => {
  it("a text whose tags came back broken is not sent again for a while, then is retried", async () => {
    const { store, clock } = setup();
    let calls = 0;
    const lossy = {
      name: "lossy",
      optionsFingerprint: "lossy:v1",
      translate: async (texts: string[]): Promise<ProviderResult[]> => {
        calls += 1;
        return texts.map(() => ({ text: "Call me", detectedSourceLang: "fr", billedCharacters: 3 }));
      },
    };
    const failedRestores: FailedRestores = new Map();
    const deps = { provider: lossy, store, clock, failedRestores };
    const [first] = await localize([fr("Appelez le 699123456")], "en", deps);
    const [second] = await localize([fr("Appelez le 699123456")], "en", deps);
    expect(first!.status).toBe("failed");
    expect(second).toMatchObject({ status: "failed", value: "Appelez le 699123456" });
    expect(calls).toBe(1);
    clock.set("2026-12-12T10:11:00Z");
    await localize([fr("Appelez le 699123456")], "en", deps);
    expect(calls).toBe(2);
  });
});

describe("review round 2 (story 12-05)", () => {
  it("a text the host's screen flags is never sent: skipped, nothing registered, a warning without the text", async () => {
    const { provider, store, ledger, clock, logger, warnings } = setup();
    const text = "Appelez le 699 ............ 12 ............ 34 ............ 56";
    const screen = (t: string) => t.includes("699");
    const [flagged, clean] = await localize([fr(text), fr("Bon état général")], "en", { provider, store, usage: ledger, clock, logger, screen });
    expect(flagged).toMatchObject({ status: "skipped", value: text });
    expect(clean!.status).toBe("translated");
    expect(provider.calls.flatMap((call) => call.texts).join("\n")).not.toContain("699");
    expect(ledger.rows).toEqual([{ day: "2026-12-12", author: "store:a", provider: "fake", billedCharacters: "Bon état général".length, calls: 1, failures: 0 }]);
    expect(warnings.map((w) => w.message)).toContain("translation withheld: contact detail");
    expect(JSON.stringify(warnings)).not.toContain("699");
  });

  it("a read whose memory lookup started before another read wrote that text does not pay again", async () => {
    const { provider } = setup();
    const store = new InMemoryStore();
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    let lookups = 0;
    // The second read's own view of the memory: its first lookup answers late, with what it saw then.
    const lateStore = {
      getMany: async (keys: string[]) => {
        lookups += 1;
        const seen = await store.getMany(keys);
        if (lookups === 1) await gate;
        return seen;
      },
      putMany: (entries: Parameters<InMemoryStore["putMany"]>[0]) => store.putMany(entries),
    };
    const inflight: InFlight = new Map();
    const first = localize([fr("Couverture souple, bon état")], "en", { provider, store, inflight });
    const second = localize([fr("Couverture souple, bon état")], "en", { provider, store: lateStore, inflight });
    await first;
    expect(inflight.size).toBe(0);
    open();
    const [field] = await second;
    expect(provider.calls).toHaveLength(1);
    expect(field).toMatchObject({ status: "cached", value: "[en] Couverture souple, bon état" });
  });

  it("a provider answering the wrong number of texts registers what was sent, since it may bill it", async () => {
    const { store, ledger, clock } = setup();
    const short = {
      name: "short",
      optionsFingerprint: "short:v1",
      translate: async (): Promise<ProviderResult[]> => [],
    };
    const [field] = await localize([fr("Bon état")], "en", { provider: short, store, usage: ledger, clock });
    expect(field!.status).toBe("failed");
    expect(ledger.rows).toEqual([{ day: "2026-12-12", author: "store:a", provider: "short", billedCharacters: "Bon état".length, calls: 1, failures: 1 }]);
  });
});

describe("review round 3 (story 12-05)", () => {
  it("a translation the host's screen flags is not shown nor kept: the original, failed, billed, not sent again for a while", async () => {
    const { store, ledger, clock, logger, warnings } = setup();
    const text = "Écrivez page237 chez gmail";
    const calls: string[][] = [];
    const worded = {
      name: "worded",
      optionsFingerprint: "worded:v1",
      translate: async (texts: string[]): Promise<ProviderResult[]> => {
        calls.push(texts);
        return texts.map(() => ({ text: "Write page237 at gmail", detectedSourceLang: "fr", billedCharacters: 20 }));
      },
    };
    const screen = (t: string) => /\bat\s{1,3}gmail/i.test(t);
    const failedRestores: FailedRestores = new Map();
    const deps = { provider: worded, store, usage: ledger, clock, logger, screen, failedRestores };
    const [field] = await localize([fr(text)], "en", deps);
    expect(field).toMatchObject({ status: "failed", value: text });
    expect(store.entries.size).toBe(0);
    expect(ledger.rows).toMatchObject([{ billedCharacters: 20, calls: 1 }]);
    expect(warnings.map((w) => w.message)).toContain("translation withheld after translation: contact detail");
    expect(JSON.stringify(warnings)).not.toContain("page237");
    const [again] = await localize([fr(text)], "en", deps);
    expect(again).toMatchObject({ status: "failed", value: text });
    expect(calls).toHaveLength(1);
  });
});
