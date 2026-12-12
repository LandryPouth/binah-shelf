import { DeepLProvider, FakeTranslationProvider, TranslationService } from '@binah/translation/server';
import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { ContentTranslation, readerLocale } from './content-translation.js';
import { ContentTranslationModule } from './translation.module.js';
import { createTranslationProvider, translationBudget } from './translation.config.js';

const NOTES = 'Notes au crayon sur les premières pages';
const SHOP = 'store:5f0c6a3e-0000-4000-8000-000000000001' as const;

describe('translationBudget (story 12-05, R5)', () => {
  it('defaults: 200 000 a day for the app, 20 000 a day for a shop, 500 000 a month', () => {
    expect(translationBudget({})).toEqual({ appDailyCharacters: 200_000, authorDailyCharacters: 20_000, monthlyCharacters: 500_000 });
  });

  it('reads the three ceilings from the environment', () => {
    expect(
      translationBudget({ TRANSLATION_DAILY_CHARACTERS: '50000', TRANSLATION_SHOP_DAILY_CHARACTERS: '5000', TRANSLATION_MONTHLY_CHARACTERS: '400000' }),
    ).toEqual({ appDailyCharacters: 50_000, authorDailyCharacters: 5_000, monthlyCharacters: 400_000 });
  });

  it('refuses a value that is not a positive whole number, naming the variable only', () => {
    for (const value of ['0', '-5', '1.5', 'beaucoup']) expect(() => translationBudget({ TRANSLATION_DAILY_CHARACTERS: value })).toThrow(/^TRANSLATION_DAILY_CHARACTERS must be a positive whole number$/);
  });

  it('refuses a shop ceiling above the app ceiling', () => {
    expect(() => translationBudget({ TRANSLATION_DAILY_CHARACTERS: '1000', TRANSLATION_SHOP_DAILY_CHARACTERS: '2000' })).toThrow(/at most TRANSLATION_DAILY_CHARACTERS/);
  });
});

describe('createTranslationProvider (story 12-04)', () => {
  it('fake refused in production', () => {
    expect(() => createTranslationProvider({ NODE_ENV: 'production', TRANSLATION_PROVIDER: 'fake' })).toThrow(/development and tests only/);
  });

  it('the fake in development and tests', () => {
    for (const NODE_ENV of ['development', 'test']) expect(createTranslationProvider({ NODE_ENV, TRANSLATION_PROVIDER: 'fake' })).toBeInstanceOf(FakeTranslationProvider);
  });

  it('no key: no provider (every text as written), production included', () => {
    expect(createTranslationProvider({ NODE_ENV: 'production' })).toBeNull();
    expect(createTranslationProvider({ NODE_ENV: 'production', DEEPL_API_KEY: '  ' })).toBeNull();
  });

  it('a key: DeepL, and the fake wins over it only outside production', () => {
    expect(createTranslationProvider({ NODE_ENV: 'production', DEEPL_API_KEY: 'test-only:fx' })).toBeInstanceOf(DeepLProvider);
    expect(createTranslationProvider({ NODE_ENV: 'test', DEEPL_API_KEY: 'test-only:fx', TRANSLATION_PROVIDER: 'fake' })).toBeInstanceOf(FakeTranslationProvider);
  });

  it('outside production a key alone reaches no one: DeepL only when TRANSLATION_PROVIDER=deepl', () => {
    for (const NODE_ENV of ['development', 'test']) {
      expect(createTranslationProvider({ NODE_ENV, DEEPL_API_KEY: 'test-only:fx' })).toBeNull();
      expect(createTranslationProvider({ NODE_ENV, DEEPL_API_KEY: 'test-only:fx', TRANSLATION_PROVIDER: 'deepl' })).toBeInstanceOf(DeepLProvider);
    }
  });

  it('refuses a typo or deepl without a key, naming variables only', () => {
    expect(() => createTranslationProvider({ NODE_ENV: 'test', TRANSLATION_PROVIDER: 'deepI' })).toThrow('TRANSLATION_PROVIDER must be fake, deepl or empty');
    expect(() => createTranslationProvider({ NODE_ENV: 'test', TRANSLATION_PROVIDER: 'deepl' })).toThrow(/needs DEEPL_API_KEY/);
  });
});

describe('ContentTranslationModule (story 12-04)', () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
    vi.restoreAllMocks();
  });

  /** The module with a store that keeps nothing (no database in a unit test). */
  async function boot() {
    const prisma = {
      translationMemory: { findMany: async () => [], updateMany: async () => ({ count: 0 }), createMany: async () => ({ count: 1 }) },
      // Story 12-05: the switch on, an empty register.
      translationSwitch: { findUnique: async () => ({ enabled: true, changedAt: null }) },
      translationUsage: { aggregate: async () => ({ _sum: { billedCharacters: 0 } }), groupBy: async () => [] },
      $executeRaw: async () => 1,
    };
    const ref = await Test.createTestingModule({ imports: [ContentTranslationModule] })
      .useMocker((token) => (token === PrismaService ? prisma : undefined))
      .compile();
    return ref;
  }

  it('every contact case of TEXT_GUARD_CASES is withheld: skipped, never sent (review round 2 of 12-05)', async () => {
    process.env.NODE_ENV = 'test';
    process.env.TRANSLATION_PROVIDER = 'fake';
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    // A variable specifier: the API's build never compiles packages/shared.
    const specifier = '@binah/shared';
    const { TEXT_GUARD_CASES } = (await import(specifier)) as { TEXT_GUARD_CASES: ReadonlyArray<readonly [string, string]> };
    const contacts = TEXT_GUARD_CASES.filter(([, verdict]) => verdict !== 'ok' && verdict !== 'tooLong').map(([text]) => text);
    expect(contacts.length).toBeGreaterThan(100);
    const ref = await boot();
    const fake = (ref.get(TranslationService) as unknown as { options: { provider: FakeTranslationProvider } }).options.provider;
    const fields = await ref.get(ContentTranslation).localize(
      [...contacts, NOTES].map((text) => ({ field: 'listing.description', text, sourceLang: 'fr', author: SHOP })),
      'en',
    );
    const leaked = contacts.filter((_, i) => fields[i]!.status !== 'skipped');
    expect(leaked).toEqual([]);
    expect(fields.at(-1)!.status).toBe('translated');
    expect(fake.calls.flatMap((call) => call.texts)).toEqual([NOTES]);
  });

  it('fake refused in production: the module does not start', async () => {
    process.env.NODE_ENV = 'production';
    process.env.TRANSLATION_PROVIDER = 'fake';
    await expect(boot()).rejects.toThrow(/development and tests only/);
  });

  it('log has no text: a provider failure logs hash, languages, length, status, latency', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const ref = await boot();
    const service = ref.get(TranslationService);
    const fake = (service as unknown as { options: { provider: FakeTranslationProvider } }).options.provider;
    fake.configure({ failWith: new Error(`provider refused « ${NOTES} »`) });
    const [field] = await ref.get(ContentTranslation).localize([{ field: 'listing.description', text: NOTES, sourceLang: 'fr', author: SHOP }], 'en');
    expect(field).toMatchObject({ value: NOTES, status: 'failed' });
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).toContain('translation failed');
    expect(logged).toMatch(/"hash":"[0-9a-f]{16}"/);
    expect(logged).toContain('"length":39');
    expect(logged).not.toContain('crayon');
  });

  it('no key and no fake: starts, warns once, every text as written', async () => {
    process.env.TRANSLATION_PROVIDER = '';
    process.env.DEEPL_API_KEY = '';
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const ref = await boot();
    const [field] = await ref.get(ContentTranslation).localize([{ field: 'listing.description', text: NOTES, sourceLang: 'fr', author: SHOP }], 'en');
    expect(field).toMatchObject({ value: NOTES, status: 'not-configured' });
    expect(warn.mock.calls.filter(([m]) => String(m).includes('not configured'))).toHaveLength(1);
  });
});

describe('readerLocale', () => {
  it('reads fr or en, the highest weight first; anything else is French', () => {
    expect(readerLocale('en')).toBe('en');
    expect(readerLocale('en-GB,en;q=0.9')).toBe('en');
    expect(readerLocale('de, en;q=0.5, fr;q=0.8')).toBe('fr');
    expect(readerLocale('de')).toBe('fr');
    expect(readerLocale(undefined)).toBe('fr');
    expect(readerLocale(['en'])).toBe('en');
  });
});
