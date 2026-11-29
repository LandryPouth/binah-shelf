import { readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PATH_METADATA } from '@nestjs/common/constants.js';
import { ROLES_KEY } from './identity/public/index.js';

const SRC = dirname(fileURLToPath(import.meta.url));
/** The privileged spaces: every route under them answers only to a role (rule C3). */
const PRIVILEGED = ['admin', 'seller'];

function controllerFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return controllerFiles(path);
    return entry.name.endsWith('.controller.ts') ? [path] : [];
  });
}

type Constructor = abstract new (...args: never[]) => unknown;

/** The handlers of a controller that answer without a role check. */
function unguardedHandlers(controller: Constructor): string[] {
  const proto = controller.prototype as Record<string, unknown>;
  const onClass = Reflect.getMetadata(ROLES_KEY, controller) as unknown[] | undefined;
  return Object.getOwnPropertyNames(proto).filter((name) => {
    const handler = proto[name];
    if (name === 'constructor' || typeof handler !== 'function') return false;
    if (Reflect.getMetadata(PATH_METADATA, handler) === undefined) return false;
    const onHandler = Reflect.getMetadata(ROLES_KEY, handler) as unknown[] | undefined;
    return !(onHandler ?? onClass)?.length;
  });
}

/** Every exported controller class of a file. */
async function controllersOf(file: string): Promise<Constructor[]> {
  const exported = (await import(pathToFileURL(file).href)) as Record<string, unknown>;
  return Object.values(exported).filter(
    (value): value is Constructor =>
      typeof value === 'function' &&
      Reflect.getMetadata(PATH_METADATA, value) !== undefined,
  );
}

describe('every controller under admin/ and seller/ declares @Roles', () => {
  const files = PRIVILEGED.flatMap((space) => controllerFiles(join(SRC, space)));

  it('finds the privileged controllers (a moved folder must not empty this check)', () => {
    expect(files.map((f) => relative(SRC, f)).sort()).toEqual(
      expect.arrayContaining(['admin/ping.controller.ts', 'seller/ping.controller.ts']),
    );
  });

  it.each(files.map((f) => [relative(SRC, f), f]))('%s', async (_name, file) => {
    const controllers = await controllersOf(file);
    expect(controllers.length).toBeGreaterThan(0);
    for (const controller of controllers)
      expect(unguardedHandlers(controller), `${controller.name}: handlers without @Roles`).toEqual([]);
  });

  it('the check catches a controller that forgets @Roles, and accepts one that has it', async () => {
    const { Controller, Get } = await import('@nestjs/common');
    const { Roles } = await import('./identity/public/index.js');
    @Controller('admin/forgotten')
    class Forgotten {
      @Get()
      list() {
        return [];
      }
      @Roles('ADMIN')
      @Get('one')
      one() {
        return {};
      }
    }
    @Roles('ADMIN')
    @Controller('admin/guarded')
    class Guarded {
      @Get()
      list() {
        return [];
      }
    }
    expect(unguardedHandlers(Forgotten)).toEqual(['list']);
    expect(unguardedHandlers(Guarded)).toEqual([]);
  });
});
