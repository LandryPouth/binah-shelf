import { Controller, Get, SetMetadata, type Type } from '@nestjs/common';
import {
  GUARDS_METADATA,
  MODULE_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { AdminModule } from './admin/admin.module.js';
import { SellerModule } from './seller/seller.module.js';
import { ROLE_GUARDS, ROLES_KEY, Roles } from './identity/public/index.js';

/**
 * Rule C3: every route of a privileged space answers only to its role. The check walks
 * the module graph Nest itself registers from `AppModule` (not a folder), so a seller
 * route added in another module, in a file of any name, is still checked.
 */
type Space = 'admin' | 'seller';
const ALLOWED: Record<Space, readonly string[]> = {
  admin: ['ADMIN'],
  seller: ['SELLER', 'ADMIN'],
};
const OWNER_MODULES = new Map<unknown, Space>([
  [AdminModule, 'admin'],
  [SellerModule, 'seller'],
]);

type ModuleRef = Type | { module: Type; controllers?: Type[]; imports?: unknown[] };
interface Registered {
  controller: Type;
  module: Type;
}

/** Every controller registered under `root`, with the module that declares it. */
function registeredControllers(root: Type): Registered[] {
  const seen = new Set<unknown>();
  const found: Registered[] = [];
  const visit = (ref: unknown) => {
    if (!ref || seen.has(ref)) return;
    seen.add(ref);
    const dynamic = typeof ref === 'object' && 'module' in (ref as object);
    const module = (dynamic ? (ref as { module: Type }).module : ref) as Type;
    const extra = dynamic ? (ref as ModuleRef & object) : undefined;
    const controllers = [
      ...((Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, module) as Type[] | undefined) ?? []),
      ...((extra as { controllers?: Type[] } | undefined)?.controllers ?? []),
    ];
    for (const controller of controllers) found.push({ controller, module });
    const imports = [
      ...((Reflect.getMetadata(MODULE_METADATA.IMPORTS, module) as unknown[] | undefined) ?? []),
      ...((extra as { imports?: unknown[] } | undefined)?.imports ?? []),
    ];
    imports.forEach(visit);
  };
  visit(root);
  return found;
}

function paths(target: object): string[] {
  const path = Reflect.getMetadata(PATH_METADATA, target) as string | string[] | undefined;
  return (Array.isArray(path) ? path : [path ?? '']).map((p) => p.replace(/^\/+/, ''));
}

function spaceOf(path: string): Space | undefined {
  return (['admin', 'seller'] as const).find((s) => path === s || path.startsWith(`${s}/`));
}

/** Route handlers of a controller, inherited ones included. */
function handlers(controller: Type): Array<{ name: string; fn: object }> {
  const out = new Map<string, object>();
  for (let proto = controller.prototype; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto))
    for (const name of Object.getOwnPropertyNames(proto)) {
      const fn = (proto as Record<string, unknown>)[name];
      if (name === 'constructor' || out.has(name) || typeof fn !== 'function') continue;
      if (Reflect.getMetadata(PATH_METADATA, fn) !== undefined) out.set(name, fn);
    }
  return [...out].map(([name, fn]) => ({ name, fn }));
}

const reflector = new Reflector();

/** What is wrong with each privileged handler of a controller, as readable lines. */
function violations(controller: Type, module?: Type): string[] {
  const ownerSpace = module && OWNER_MODULES.get(module);
  const problems: string[] = [];
  for (const { name, fn } of handlers(controller)) {
    const spaces = new Set<Space>();
    if (ownerSpace) spaces.add(ownerSpace);
    for (const base of paths(controller))
      for (const sub of paths(fn)) {
        const full = [base, sub].filter(Boolean).join('/');
        const space = spaceOf(base) ?? spaceOf(full);
        if (space) spaces.add(space);
      }
    if (!spaces.size) continue;
    const roles =
      reflector.getAllAndOverride<string[] | undefined>(ROLES_KEY, [fn as never, controller]) ?? [];
    const guards = [
      ...((Reflect.getMetadata(GUARDS_METADATA, controller) as unknown[] | undefined) ?? []),
      ...((Reflect.getMetadata(GUARDS_METADATA, fn) as unknown[] | undefined) ?? []),
    ];
    const label = `${controller.name}.${name}`;
    // A route in both spaces must satisfy the stricter one (admin).
    const space: Space = spaces.has('admin') ? 'admin' : 'seller';
    const allowed = ALLOWED[space];
    if (!roles.length) {
      problems.push(`${label}: no @Roles`);
      continue;
    }
    if (space === 'admin' && !(roles.length === 1 && roles[0] === 'ADMIN'))
      problems.push(`${label}: admin route opened to ${roles.join(', ')}`);
    else if (!roles.every((r) => allowed.includes(r)))
      problems.push(`${label}: seller route opened to ${roles.join(', ')}`);
    if (!ROLE_GUARDS.every((guard) => guards.includes(guard)))
      problems.push(`${label}: roles set without AuthenticationGuard + RolesGuard`);
  }
  return problems;
}

describe('every admin and seller route answers only to its role (rule C3)', () => {
  const registered = registeredControllers(AppModule);

  it('walks the registered module graph and finds the privileged controllers', () => {
    const names = registered.map((r) => r.controller.name);
    expect(names).toEqual(expect.arrayContaining(['AdminPingController', 'SellerPingController']));
    // Unprivileged controllers are walked too (the check is not folder-scoped).
    expect(registered.length).toBeGreaterThan(2);
  });

  it('no registered controller has a privileged handler without the right role and guards', () => {
    expect(registered.flatMap((r) => violations(r.controller, r.module))).toEqual([]);
  });

  describe('the check itself', () => {
    it('catches a handler without @Roles, wherever the controller lives', () => {
      @Controller('seller/listings')
      class Forgotten {
        @Get()
        list() {
          return [];
        }
      }
      expect(violations(Forgotten)).toEqual(['Forgotten.list: no @Roles']);
    });

    it('catches a handler that widens an admin controller to readers', () => {
      @Roles('ADMIN')
      @Controller('admin/users')
      class Widened {
        @Get()
        list() {
          return [];
        }
        @Roles('READER')
        @Get('mine')
        mine() {
          return {};
        }
      }
      expect(violations(Widened)).toEqual(['Widened.mine: admin route opened to READER']);
    });

    it('catches roles metadata set by hand without the guards', () => {
      @SetMetadata(ROLES_KEY, ['ADMIN'])
      @Controller('admin/raw')
      class Raw {
        @Get()
        list() {
          return [];
        }
      }
      expect(violations(Raw)).toEqual(['Raw.list: roles set without AuthenticationGuard + RolesGuard']);
    });

    it('checks inherited handlers and handler paths under a neutral controller', () => {
      class Base {
        @Get('admin/export')
        exportAll() {
          return [];
        }
      }
      @Controller()
      class Child extends Base {}
      expect(violations(Child)).toEqual(['Child.exportAll: no @Roles']);
    });

    it('accepts a correctly guarded controller', () => {
      @Roles('SELLER', 'ADMIN')
      @Controller('seller/orders')
      class Guarded {
        @Get()
        list() {
          return [];
        }
      }
      expect(violations(Guarded)).toEqual([]);
    });

    it('counts a controller of AdminModule as admin whatever its path', () => {
      @Roles('SELLER', 'ADMIN')
      @Controller('desk')
      class Desk {
        @Get()
        list() {
          return [];
        }
      }
      expect(violations(Desk, AdminModule)).toEqual(['Desk.list: admin route opened to SELLER, ADMIN']);
    });
  });
});
