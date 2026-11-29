import { Controller, Get, Module, SetMetadata, forwardRef, type Type } from '@nestjs/common';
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
const OWNER_MODULES: ReadonlyMap<unknown, Space> = new Map<unknown, Space>([
  [AdminModule, 'admin'],
  [SellerModule, 'seller'],
]);

interface Registered {
  controller: Type;
  module: Type;
  /** The privileged space that owns the module, inherited from AdminModule/SellerModule down the import tree. */
  space?: Space;
}

/** Resolves an import entry: a module class, a dynamic module, a `forwardRef`, or a promise of one. */
async function resolveImport(ref: unknown): Promise<{ module: Type; extra?: Record<string, unknown> } | undefined> {
  let value = await ref; // promised dynamic modules
  if (value && typeof value === 'object' && 'forwardRef' in value)
    value = await (value as { forwardRef: () => unknown }).forwardRef();
  if (!value) return undefined;
  if (typeof value === 'object' && 'module' in value) {
    const extra = value as Record<string, unknown> & { module: Type };
    return { module: extra.module, extra };
  }
  return typeof value === 'function' ? { module: value as Type } : undefined;
}

const RANK: Record<Space, number> = { seller: 1, admin: 2 };
const rank = (space?: Space): number => (space ? RANK[space] : 0);
/** The stricter of two spaces: admin wins over seller, any space over none. */
const stricter = (a?: Space, b?: Space): Space | undefined => (rank(a) >= rank(b) ? a : b);

/**
 * Every controller registered under `root`, with the module that declares it. A module
 * reachable from AdminModule or SellerModule belongs to that space, so a sub-module's
 * controller is checked whatever its path. Modules are keyed by their import entry, as
 * Nest does: the same class imported statically and as `X.register()` (or as two
 * dynamic forms) is two modules, and each one's extra controllers are walked. A module
 * reached again from a stricter space is walked again, so admin wins whatever the
 * import order.
 */
async function registeredControllers(
  root: unknown,
  owners: ReadonlyMap<unknown, Space> = OWNER_MODULES,
): Promise<Registered[]> {
  const seen = new Map<unknown, Space | undefined>();
  const found = new Map<Type, Registered>();
  const visit = async (ref: unknown, inherited?: Space): Promise<void> => {
    const resolved = await resolveImport(ref);
    if (!resolved) return;
    const { module, extra } = resolved;
    const entry = extra ?? module;
    const space = stricter(owners.get(module), inherited);
    if (seen.has(entry) && rank(seen.get(entry)) >= rank(space)) return;
    seen.set(entry, space);
    const controllers = [
      ...((Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, module) as Type[] | undefined) ?? []),
      ...((extra?.controllers as Type[] | undefined) ?? []),
    ];
    for (const controller of controllers) {
      const known = found.get(controller);
      found.set(controller, { controller, module, space: stricter(known?.space, space) });
    }
    const imports = [
      ...((Reflect.getMetadata(MODULE_METADATA.IMPORTS, module) as unknown[] | undefined) ?? []),
      ...((extra?.imports as unknown[] | undefined) ?? []),
    ];
    for (const child of imports) await visit(child, space);
  };
  await visit(root);
  return [...found.values()];
}

function paths(target: object): string[] {
  const path = Reflect.getMetadata(PATH_METADATA, target) as string | string[] | undefined;
  return (Array.isArray(path) ? path : [path ?? '']).map((p) => p.replace(/^\/+/, ''));
}

function spaceOf(path: string): Space | undefined {
  return (['admin', 'seller'] as const).find((s) => path === s || path.startsWith(`${s}/`));
}

/**
 * Route handlers of a controller, inherited ones included. Like Nest's own scanner, the
 * most-derived definition of a name decides: an override without a route decorator
 * hides the base route.
 */
function handlers(controller: Type): Array<{ name: string; fn: object }> {
  const seen = new Set<string>();
  const out: Array<{ name: string; fn: object }> = [];
  for (let proto = controller.prototype; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto))
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (name === 'constructor' || seen.has(name)) continue;
      seen.add(name);
      const fn = (controller.prototype as Record<string, unknown>)[name];
      if (typeof fn === 'function' && Reflect.getMetadata(PATH_METADATA, fn) !== undefined) out.push({ name, fn });
    }
  return out;
}

const reflector = new Reflector();

/** What is wrong with each privileged handler of a controller, as readable lines. */
function violations(controller: Type, ownerSpace?: Space): string[] {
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
  let registered: Registered[] = [];
  beforeAll(async () => {
    registered = await registeredControllers(AppModule);
  });

  it('walks the registered module graph and finds the privileged controllers', () => {
    const names = registered.map((r) => r.controller.name);
    expect(names).toEqual(expect.arrayContaining(['AdminPingController', 'SellerPingController']));
    // Unprivileged controllers are walked too (the check is not folder-scoped).
    expect(registered.length).toBeGreaterThan(2);
  });

  it('no registered controller has a privileged handler without the right role and guards', () => {
    expect(registered.flatMap((r) => violations(r.controller, r.space))).toEqual([]);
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

    it('lets an override without a route decorator hide the base route, like Nest does', () => {
      class Base {
        @Get('admin/export')
        exportAll() {
          return [];
        }
      }
      @Controller()
      class Child extends Base {
        override exportAll() {
          return [];
        }
      }
      expect(violations(Child)).toEqual([]);
    });

    it('gives the space to controllers of sub-modules imported by a space module', async () => {
      @Controller('orders')
      class Orders {
        @Get()
        list() {
          return [];
        }
      }
      @Module({ controllers: [Orders] })
      class OrdersModule {}
      @Module({ imports: [OrdersModule] })
      class FakeSellerModule {}
      @Module({ imports: [FakeSellerModule, OrdersModule] })
      class Root {}
      const found = await registeredControllers(Root, new Map([[FakeSellerModule, 'seller' as const]]));
      expect(found.flatMap((r) => violations(r.controller, r.space))).toEqual(['Orders.list: no @Roles']);
    });

    it('follows forwardRef and promised dynamic imports', async () => {
      @Controller('admin/hidden')
      class Hidden {
        @Get()
        list() {
          return [];
        }
      }
      @Module({ controllers: [Hidden] })
      class HiddenModule {}
      @Controller('seller/later')
      class Later {
        @Get()
        list() {
          return [];
        }
      }
      @Module({})
      class LaterModule {}
      @Module({
        imports: [
          forwardRef(() => HiddenModule),
          Promise.resolve({ module: LaterModule, controllers: [Later] }) as never,
        ],
      })
      class Root {}
      const found = await registeredControllers(Root, new Map());
      expect(found.flatMap((r) => violations(r.controller, r.space)).sort()).toEqual([
        'Hidden.list: no @Roles',
        'Later.list: no @Roles',
      ]);
    });

    it('walks every dynamic form of the same module class', async () => {
      @Controller('admin/a')
      class A {
        @Get()
        list() {
          return [];
        }
      }
      @Controller('seller/b')
      class B {
        @Get()
        list() {
          return [];
        }
      }
      @Module({})
      class X {}
      @Module({ imports: [{ module: X, controllers: [A] }, { module: X, controllers: [B] }] })
      class Root {}
      const found = await registeredControllers(Root, new Map());
      expect(found.flatMap((r) => violations(r.controller, r.space)).sort()).toEqual([
        'A.list: no @Roles',
        'B.list: no @Roles',
      ]);
    });

    it('walks the extra controllers of X.register() after a static X', async () => {
      @Controller('seller/b')
      class B {
        @Get()
        list() {
          return [];
        }
      }
      @Module({})
      class X {}
      @Module({ imports: [X, { module: X, controllers: [B] }] })
      class Root {}
      const found = await registeredControllers(Root, new Map());
      expect(found.flatMap((r) => violations(r.controller, r.space))).toEqual(['B.list: no @Roles']);
    });

    it.each(['seller first', 'admin first'])(
      'holds a module shared by both spaces to the admin rule (%s)',
      async (order) => {
        @Roles('SELLER', 'ADMIN')
        @Controller('reports')
        class Reports {
          @Get()
          list() {
            return [];
          }
        }
        @Module({ controllers: [Reports] })
        class Shared {}
        @Module({ imports: [Shared] })
        class FakeAdmin {}
        @Module({ imports: [Shared] })
        class FakeSeller {}
        @Module({ imports: order === 'seller first' ? [FakeSeller, FakeAdmin] : [FakeAdmin, FakeSeller] })
        class Root {}
        const owners = new Map<unknown, Space>([
          [FakeAdmin, 'admin'],
          [FakeSeller, 'seller'],
        ]);
        const found = await registeredControllers(Root, owners);
        expect(found.flatMap((r) => violations(r.controller, r.space))).toEqual([
          'Reports.list: admin route opened to SELLER, ADMIN',
        ]);
      },
    );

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
      expect(violations(Desk, 'admin')).toEqual(['Desk.list: admin route opened to SELLER, ADMIN']);
    });
  });
});
