import { Test } from '@nestjs/testing';
import { MetadataScanner, ModulesContainer } from '@nestjs/core';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { AuthenticationGuard } from '@nestjs/authentication';
import { AppModule } from '../app.module.js';
import { ALLOW_WITHOUT_TERMS_KEY, TERMS_VERSION, termsAccepted } from './terms.js';

describe('the terms version (story 13-03)', () => {
  it('is the one the web shows (packages/shared)', async () => {
    // A variable specifier, as for the account rules: the API's build never compiles packages/shared.
    const specifier = '@binah/shared';
    const shared = (await import(specifier)) as { TERMS_VERSION: string };
    expect(TERMS_VERSION).toBe(shared.TERMS_VERSION);
  }, 20_000);

  it('only the current version counts as accepted', () => {
    expect(termsAccepted({ termsVersion: TERMS_VERSION })).toBe(true);
    expect(termsAccepted({ termsVersion: null })).toBe(false);
    expect(termsAccepted({ termsVersion: '0' })).toBe(false);
  });
});

/** Every route handler of `AppModule` as Nest registers it: its class, its name and its guards. */
async function handlers() {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  try {
    const scanner = new MetadataScanner();
    return [...moduleRef.get(ModulesContainer).values()].flatMap((module) =>
      [...module.controllers.values()].flatMap(({ metatype }) => {
        const prototype = (metatype as { prototype: Record<string, object> }).prototype;
        return scanner.getAllMethodNames(prototype).map((name) => {
          const handler = prototype[name]!;
          const guards = [
            ...((Reflect.getMetadata(GUARDS_METADATA, metatype!) as unknown[] | undefined) ?? []),
            ...((Reflect.getMetadata(GUARDS_METADATA, handler) as unknown[] | undefined) ?? []),
          ];
          return {
            label: `${metatype!.name}.${name}`,
            signsIn: guards.some(
              (guard) => guard === AuthenticationGuard || (typeof guard === 'function' && guard.prototype instanceof AuthenticationGuard),
            ),
            allowed: Reflect.getMetadata(ALLOW_WITHOUT_TERMS_KEY, handler) === true,
            onClass: Reflect.getMetadata(ALLOW_WITHOUT_TERMS_KEY, metatype!) === true,
          };
        });
      }),
    );
  } finally {
    await moduleRef.close();
  }
}

describe('the exceptions to TERMS_NOT_ACCEPTED (story 13-03)', () => {
  it('are these two handlers and no other; a new route is refused unless it is added here', async () => {
    const all = await handlers();
    expect(all.filter((h) => h.signsIn).length).toBeGreaterThan(50);
    expect(all.filter((h) => h.allowed).map((h) => h.label).sort()).toEqual(['AuthController.me', 'MeController.acceptTerms']);
    // Never a whole controller.
    expect(all.filter((h) => h.onClass)).toEqual([]);
  }, 30_000);
});
