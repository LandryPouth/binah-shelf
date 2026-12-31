import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { MetadataScanner, ModulesContainer } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AppModule } from './app.module.js';
import { ALLOW_WITHOUT_TERMS_KEY, JwtAuthGuard } from './identity/public/index.js';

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
              (guard) => guard === JwtAuthGuard || (typeof guard === 'function' && guard.prototype instanceof JwtAuthGuard),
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
  it('are these four handlers and no other; a new route is refused unless it is added here', async () => {
    const all = await handlers();
    expect(all.filter((h) => h.signsIn).length).toBeGreaterThan(50);
    expect(all.filter((h) => h.allowed).map((h) => h.label).sort()).toEqual([
      'AuthController.me',
      'MeController.acceptTerms',
      'MeController.me',
      'MeController.remove',
    ]);
    // Never a whole controller.
    expect(all.filter((h) => h.onClass)).toEqual([]);
  }, 30_000);
});
