import { Test } from "@nestjs/testing";
import deepl from "deepl-node";
import { describe, expect, it } from "vitest";
import type { Logger } from "../core/ports.js";
import { InMemoryLedger } from "../testing/memory-ledger.js";
import { InMemoryStore } from "../testing/memory-store.js";
import { providerContract } from "../testing/provider-contract.js";
import { DeepLProvider, type DeepLTranslator, TranslationProviderError } from "./deepl.provider.js";
import { FakeTranslationProvider } from "../testing/fake.provider.js";
import type { TranslationModuleOptions } from "./options.js";
import { TranslationModule } from "./translation.module.js";
import { TranslationService } from "./translation.service.js";

const POLICY = { locales: ["fr", "en"], fields: ["listing.description"], timeoutMs: 4_000 };

async function boot(options: () => Partial<TranslationModuleOptions>) {
  const ref = await Test.createTestingModule({
    imports: [TranslationModule.forRootAsync({ useFactory: () => options() as TranslationModuleOptions })],
  }).compile();
  return ref.get(TranslationService);
}

describe("TranslationModule.forRootAsync", () => {
  it("starts with a provider, a store and a policy, and localises the policy's fields", async () => {
    const service = await boot(() => ({ provider: new FakeTranslationProvider(), store: new InMemoryStore(), policy: POLICY }));
    const [field] = await service.localize([{ field: "listing.description", text: "Coins usés", sourceLang: "fr" }], "en");
    expect(field).toMatchObject({ value: "[en] Coins usés", status: "translated" });
  });

  it("refuses to start without a policy", async () => {
    await expect(boot(() => ({ provider: null, store: new InMemoryStore() }))).rejects.toThrow(/invalid options: policy/);
  });

  it("refuses an unusable policy, naming what is wrong", async () => {
    await expect(boot(() => ({ provider: null, store: new InMemoryStore(), policy: { locales: [], fields: ["x"], timeoutMs: 0 } }))).rejects.toThrow(
      /policy\.locales.*policy\.timeoutMs/,
    );
  });

  it("refuses a budget without a register, or an author's ceiling above the app's (story 12-05)", async () => {
    const budget = { appDailyCharacters: 100, authorDailyCharacters: 200 };
    await expect(boot(() => ({ provider: null, store: new InMemoryStore(), policy: { ...POLICY, budget } }))).rejects.toThrow(
      /policy\.budget.*usage \(a budget needs the register\)/,
    );
  });

  it("keeps one circuit for the instance: after a 456, the next read sends nothing (story 12-05)", async () => {
    const provider = new FakeTranslationProvider({ failWith: Object.assign(new Error("quota"), { kind: "quota" }) });
    const service = await boot(() => ({ provider, store: new InMemoryStore(), policy: POLICY }));
    await service.localize([{ field: "listing.description", text: "Coins usés", sourceLang: "fr" }], "en");
    provider.configure({ failWith: null });
    const [field] = await service.localize([{ field: "listing.description", text: "Dos cassé", sourceLang: "fr" }], "en");
    expect(field!.status).toBe("skipped");
    expect(provider.calls).toHaveLength(1);
    expect(service.circuitState()).toMatchObject({ open: true, reason: "quota" });
  });

  it("passes the switch, the register and the budget to every read (story 12-05)", async () => {
    const provider = new FakeTranslationProvider();
    const usage = new InMemoryLedger();
    let on = false;
    const service = await boot(() => ({
      provider,
      store: new InMemoryStore(),
      usage,
      enabled: async () => on,
      policy: { ...POLICY, budget: { appDailyCharacters: 1_000, authorDailyCharacters: 1_000 } },
    }));
    const entry = { field: "listing.description", text: "Coins usés", sourceLang: "fr", author: "store:a" };
    expect((await service.localize([entry], "en"))[0]!.status).toBe("disabled");
    on = true;
    expect((await service.localize([entry], "en"))[0]!.status).toBe("translated");
    expect(usage.rows).toMatchObject([{ author: "store:a", billedCharacters: "Coins usés".length }]);
  });

  it("20 concurrent reads through the service make one provider call: the in-flight claims belong to the instance (review round 3 of 12-05)", async () => {
    const provider = new FakeTranslationProvider({ latencyMs: 30 });
    const service = await boot(() => ({ provider, store: new InMemoryStore(), policy: POLICY }));
    const entry = { field: "listing.description", text: "Très bon état, annoté au crayon", sourceLang: "fr" };
    const results = await Promise.all(Array.from({ length: 20 }, () => service.localize([entry], "en")));
    expect(provider.calls).toHaveLength(1);
    for (const [field] of results) expect(field).toMatchObject({ status: "translated", value: "[en] Très bon état, annoté au crayon" });
  });

  it("two concurrent reads of one shop through the service cannot both pass its budget (review round 3 of 12-05)", async () => {
    const provider = new FakeTranslationProvider({ latencyMs: 30 });
    const service = await boot(() => ({
      provider,
      store: new InMemoryStore(),
      usage: new InMemoryLedger(),
      policy: { ...POLICY, budget: { appDailyCharacters: 10_000, authorDailyCharacters: 30 } },
    }));
    const read = (text: string) => service.localize([{ field: "listing.description", text, sourceLang: "fr", author: "store:a" }], "en");
    const [[a], [b]] = await Promise.all([read("Un premier texte assez long"), read("Un second texte assez long")]);
    expect([a!.status, b!.status].sort()).toEqual(["skipped", "translated"]);
    expect(provider.calls).toHaveLength(1);
  });

  it("starts without a provider, says so once, and every field stays as written", async () => {
    const warnings: string[] = [];
    const logger: Logger = { warn: (message) => warnings.push(message) };
    const service = await boot(() => ({ provider: null, store: new InMemoryStore(), policy: POLICY, logger }));
    const [field] = await service.localize([{ field: "listing.description", text: "Coins usés", sourceLang: "fr" }], "en");
    expect(field).toMatchObject({ value: "Coins usés", status: "not-configured" });
    expect(service.configured).toBe(false);
    expect(warnings).toEqual(["content translation not configured: every text is shown as written"]);
  });

  it("never sends a field or a language the policy leaves out", async () => {
    const provider = new FakeTranslationProvider();
    const service = await boot(() => ({ provider, store: new InMemoryStore(), policy: POLICY }));
    const fields = await service.localize(
      [
        { field: "store.name", text: "Librairie du Centre", sourceLang: "fr" },
        { field: "listing.description", text: "Coins usés", sourceLang: "fr" },
      ],
      "en",
    );
    expect(fields.map((f) => f.status)).toEqual(["skipped", "translated"]);
    const [german] = await service.localize([{ field: "listing.description", text: "Coins usés", sourceLang: "fr" }], "de");
    expect(german!.status).toBe("skipped");
    expect(provider.textsSent).toBe(1);
  });

  it("cacheOnly passes through: the memory only, the provider never called (story 12-06)", async () => {
    const provider = new FakeTranslationProvider();
    const service = await boot(() => ({ provider, store: new InMemoryStore(), policy: POLICY }));
    const entry = { field: "listing.description", text: "Coins usés", sourceLang: "fr" };
    expect((await service.localize([entry], "en", { cacheOnly: true }))[0]).toMatchObject({ value: "Coins usés", status: "original" });
    expect(provider.textsSent).toBe(0);
    await service.localize([entry], "en");
    expect((await service.localize([entry], "en", { cacheOnly: true }))[0]).toMatchObject({ value: "[en] Coins usés", status: "cached" });
    expect(provider.textsSent).toBe(1);
  });
});

/** A stand-in for DeepL's client: what it was asked, and what it answers. */
function client(answer: (texts: string[]) => Promise<unknown>) {
  const asked: unknown[][] = [];
  const fake = {
    translateText: async (...args: unknown[]) => {
      asked.push(args);
      return answer(args[0] as string[]);
    },
  } as unknown as DeepLTranslator;
  return { fake, asked };
}

const echo = (texts: string[]) => Promise.resolve(texts.map((text) => ({ text: `EN ${text}`, detectedSourceLang: "fr", billedCharacters: text.length })));

providerContract("deepl (stub client)", () => new DeepLProvider({ authKey: "test-only", client: client(echo).fake }));

describe("DeepLProvider", () => {
  it("asks DeepL for British English with the source, passes the signal, maps the results", async () => {
    const { fake, asked } = client(echo);
    const signal = new AbortController().signal;
    const results = await new DeepLProvider({ authKey: "test-only", client: fake }).translate(["Coins usés"], { sourceLang: "fr", targetLang: "en", signal });
    expect(asked[0]).toEqual([["Coins usés"], "fr", "en-GB", { signal }]);
    expect(results).toEqual([{ text: "EN Coins usés", detectedSourceLang: "fr", billedCharacters: 10 }]);
  });

  it("a result without billedCharacters counts the characters sent, never 0 (review round 2 of 12-05)", async () => {
    const { fake } = client((texts: string[]) => Promise.resolve(texts.map((text) => ({ text: `EN ${text}`, detectedSourceLang: "fr" }))));
    const results = await new DeepLProvider({ authKey: "test-only", client: fake }).translate(['Appelez le <x id="0"/> 😀'], { sourceLang: "fr", targetLang: "en" });
    expect(results[0]!.billedCharacters).toBe([...'Appelez le <x id="0"/> 😀'].length);
  });

  it("protected texts go as XML, the protected tag ignored (story 12-05)", async () => {
    const { fake, asked } = client(echo);
    await new DeepLProvider({ authKey: "test-only", client: fake }).translate(['Appelez le <x id="0"/>'], {
      sourceLang: "fr",
      targetLang: "en",
      protectedTag: "x",
    });
    expect(asked[0]![3]).toEqual({ tagHandling: "xml", ignoreTags: ["x"] });
  });

  it("its options fingerprint names the XML mode: older memory entries are missed", () => {
    expect(JSON.parse(new DeepLProvider({ authKey: "test-only", client: client(echo).fake }).optionsFingerprint)).toMatchObject({ tagHandling: "xml" });
  });

  it("sends an unknown source as null (auto-detection) and French as fr", async () => {
    const { fake, asked } = client(echo);
    await new DeepLProvider({ authKey: "test-only", client: fake }).translate(["Light notes"], { sourceLang: null, targetLang: "fr" });
    expect(asked[0]!.slice(1, 3)).toEqual([null, "fr"]);
  });

  it("turns DeepL's errors into typed errors whose message never quotes the text", async () => {
    const cases: [Error, string][] = [
      [new deepl.QuotaExceededError("quota « Coins usés »"), "quota"],
      [new deepl.AuthorizationError("bad key"), "auth"],
      [new deepl.TooManyRequestsError("slow down"), "rate-limited"],
      [new deepl.ConnectionError("down"), "connection"],
      [Object.assign(new deepl.DeepLError("503 « Coins usés »"), { shouldRetry: true }), "unavailable"],
      [new Error("other"), "unknown"],
    ];
    for (const [error, kind] of cases) {
      const provider = new DeepLProvider({ authKey: "test-only", client: client(() => Promise.reject(error)).fake });
      const failure = await provider.translate(["Coins usés"], { sourceLang: "fr", targetLang: "en" }).catch((e: unknown) => e);
      expect(failure).toBeInstanceOf(TranslationProviderError);
      expect((failure as TranslationProviderError).kind).toBe(kind);
      expect((failure as Error).message).not.toContain("Coins");
    }
  });

  it("refuses an empty key", () => {
    expect(() => new DeepLProvider({ authKey: " " })).toThrow(/auth key/);
  });

  it("builds a real client with one retry and no network call until asked", () => {
    expect(() => new DeepLProvider({ authKey: "test-only:fx" })).not.toThrow();
  });
});
