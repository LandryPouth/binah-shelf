import { DeepLProvider, FakeTranslationProvider, TranslationService } from '@binah/translation/server';
import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { ContentTranslation, readerLocale } from './content-translation.js';
import { ContentTranslationModule } from './translation.module.js';
import { createTranslationProvider } from './translation.config.js';

const NOTES = 'Notes au crayon sur les premières pages';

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
    };
    const ref = await Test.createTestingModule({ imports: [ContentTranslationModule] })
      .useMocker((token) => (token === PrismaService ? prisma : undefined))
      .compile();
    return ref;
  }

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
    const [field] = await ref.get(ContentTranslation).localize([{ field: 'listing.description', text: NOTES, sourceLang: 'fr' }], 'en');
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
    const [field] = await ref.get(ContentTranslation).localize([{ field: 'listing.description', text: NOTES, sourceLang: 'fr' }], 'en');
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
