import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  Controller,
  Get,
  Global,
  Module,
  SetMetadata,
  UseGuards,
  forwardRef,
  type DynamicModule,
  type Type,
} from '@nestjs/common';
import {
  CONTROLLER_WATERMARK,
  GUARDS_METADATA,
  MODULE_METADATA,
  MODULE_PATH,
  PATH_METADATA,
} from '@nestjs/common/constants.js';
import {
  ApplicationConfig,
  MetadataScanner,
  ModulesContainer,
  type NestContainer,
  Reflector,
  RouterModule,
} from '@nestjs/core';
import type { Module as NestModule } from '@nestjs/core/injector/module.js';
import { PathsExplorer } from '@nestjs/core/router/paths-explorer.js';
import { RoutePathFactory } from '@nestjs/core/router/route-path-factory.js';
import { Test } from '@nestjs/testing';
import { AppModule } from './app.module.js';
import { AdminModule } from './admin/admin.module.js';
import { SellerModule } from './seller/seller.module.js';
import { ROLE_GUARDS, ROLES_KEY, Roles } from './identity/public/index.js';

/**
 * Rule C3: every route of a privileged space answers only to its role. The check reads
 * what Nest itself registers: `AppModule` is compiled (not initialised: no database
 * connection, no `onModuleInit`), and every module of its `ModulesContainer` gives its
 * controllers. Routes are built as Nest's `RoutesResolver` builds them: the module path
 * set by `RouterModule.register` (`MODULE_PATH` + the container's application id), then
 * the controller path, then the handler path (Nest's own `PathsExplorer` and
 * `RoutePathFactory`, so inherited handlers count and the most-derived definition decides).
 *
 * A route belongs to a space by any of:
 * - ownership: its module is AdminModule/SellerModule or reachable down their imports
 *   (a global module only when the space module imports it by name: every module is
 *   bound to the global ones);
 * - folder: its controller class is exported from a file under `src/admin/` or
 *   `src/seller/` (spec edge case);
 * - path: the first segment of the full route path, lowercased. A first segment that is
 *   not a plain literal (a parameter `:x`, a wildcard `*x`, an optional group `{…}`)
 *   could match `/admin`, so it is held to the admin rule. `administration` is no space.
 *   An empty path array registers no route in Nest; it is checked as the bare path.
 *
 * The global prefix and URI versioning (`/v1`) are not part of these paths: the e2e
 * `test/identity/privileged-routes.e2e-spec.ts` reads the routes the HTTP adapter
 * really serves and calls each one.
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

const RANK: Record<Space, number> = { seller: 1, admin: 2 };
const rank = (space?: Space): number => (space ? RANK[space] : 0);
/** The stricter of two spaces: admin wins over seller, any space over none. */
const stricter = (a?: Space, b?: Space): Space | undefined =>
  rank(a) >= rank(b) ? a : b;

/** One route handler as Nest registers it. */
interface Route {
  label: string;
  controller: Type;
  handler: object;
  /** Full route paths (module + controller + handler), lowercased, without `/v1`. */
  paths: string[];
  /** The space given by ownership or folder, if any. */
  space?: Space;
}

/** The module classes a module declares in its `imports` (static and dynamic), unwrapped as Nest does. */
async function declaredImports(module: NestModule): Promise<unknown[]> {
  // Private in the typings, set by Nest on every module: the container keeps the dynamic metadata.
  const { container } = module as unknown as { container: NestContainer };
  const entries = [
    ...((Reflect.getMetadata(MODULE_METADATA.IMPORTS, module.metatype) as
      unknown[] | undefined) ?? []),
    ...((container.getDynamicMetadataByToken(module.token, 'imports') as
      unknown[] | undefined) ?? []),
  ];
  const classes: unknown[] = [];
  for (const entry of entries) {
    let value = await entry;
    if (value && typeof value === 'object' && 'forwardRef' in value)
      value = await (value as { forwardRef: () => unknown }).forwardRef();
    classes.push(
      value && typeof value === 'object' && 'module' in value
        ? value.module
        : value,
    );
  }
  return classes;
}

/**
 * The space each registered module owes to AdminModule/SellerModule, down the import
 * tree Nest resolved (forwardRef, dynamic and promised modules included). A module
 * reached from both spaces gets the stricter one. Each module is revisited at most once
 * more (seller → admin), so the walk ends.
 */
async function ownership(
  container: ModulesContainer,
  owners: ReadonlyMap<unknown, Space>,
): Promise<Map<NestModule, Space>> {
  const spaces = new Map<NestModule, Space>();
  const visit = async (module: NestModule, inherited: Space): Promise<void> => {
    const space = stricter(owners.get(module.metatype), inherited) ?? inherited;
    if (rank(spaces.get(module)) >= rank(space)) return;
    spaces.set(module, space);
    const declared = await declaredImports(module);
    for (const child of module.imports)
      if (!child.isGlobal || declared.includes(child.metatype))
        await visit(child, space);
  };
  for (const module of container.values()) {
    const space = owners.get(module.metatype);
    if (space) await visit(module, space);
  }
  return spaces;
}

const reflector = new Reflector();
const [AUTH_GUARD, ROLES_GUARD] = ROLE_GUARDS;

const pathsExplorer = new PathsExplorer(new MetadataScanner());
const pathFactory = new RoutePathFactory(new ApplicationConfig());

/** `@Controller([])` / `@Get([])` registers nothing in Nest; checked as the bare path. */
const orBare = (list: string[]): string[] => (list.length ? list : ['/']);

/** Every route handler of every controller in the container, with its full paths and space. */
async function routesOf(
  container: ModulesContainer,
  owners: ReadonlyMap<unknown, Space>,
  folders: ReadonlyMap<unknown, Space>,
): Promise<Route[]> {
  const owned = await ownership(container, owners);
  const routes: Route[] = [];
  for (const module of container.values()) {
    // As RoutesResolver.getModulePathMetadata.
    const modulePath = (Reflect.getMetadata(
      MODULE_PATH + container.applicationId,
      module.metatype,
    ) ?? Reflect.getMetadata(MODULE_PATH, module.metatype)) as
      string | undefined;
    for (const { metatype } of module.controllers.values()) {
      const controller = metatype as Type;
      const raw = Reflect.getMetadata(PATH_METADATA, controller) as
        string | string[] | undefined;
      const controllerPaths = orBare(Array.isArray(raw) ? raw : [raw ?? '/']);
      const space = stricter(owned.get(module), folders.get(controller));
      const prototype = controller.prototype as object;
      for (const definition of pathsExplorer.scanForPaths(
        prototype as never,
        prototype,
      )) {
        const paths = controllerPaths.flatMap((ctrlPath) =>
          orBare(definition.path).flatMap((methodPath) =>
            pathFactory.create({ modulePath, ctrlPath, methodPath }),
          ),
        );
        routes.push({
          label: `${controller.name}.${definition.methodName}`,
          controller,
          handler: definition.targetCallback,
          paths: paths.map((p) => p.replace(/^\/+/, '').toLowerCase()),
          space,
        });
      }
    }
  }
  return routes;
}

/**
 * Compiles `root` as Nest would (no init) and lists its routes. A throwaway graph has
 * no authentication registry, so its `AuthenticationGuard` instance is stubbed: the
 * guard metadata the check reads is untouched.
 */
async function registeredRoutes(
  root: Type | DynamicModule,
  owners: ReadonlyMap<unknown, Space> = new Map(),
  folders: ReadonlyMap<unknown, Space> = new Map(),
): Promise<Route[]> {
  const builder = Test.createTestingModule({ imports: [root] });
  if (root !== AppModule)
    builder.overrideGuard(AUTH_GUARD).useValue({ canActivate: () => false });
  const moduleRef = await builder.compile();
  try {
    return await routesOf(moduleRef.get(ModulesContainer), owners, folders);
  } finally {
    await moduleRef.close();
  }
}

/** A first segment made only of plain URL characters: no parameter, wildcard or group. */
const LITERAL_SEGMENT = /^[a-z0-9._~-]*$/;

/** The space a route path falls in, from its first segment (see the header). */
function spaceOf(path: string): Space | undefined {
  const first = path.split('/')[0] ?? '';
  if (!LITERAL_SEGMENT.test(first)) return 'admin';
  return first === 'admin' || first === 'seller' ? first : undefined;
}

/** What is wrong with a route, as readable lines (none when it is not privileged or is right). */
function violations({
  label,
  controller,
  handler,
  paths,
  space: given,
}: Route): string[] {
  const space = paths.reduce<Space | undefined>(
    (s, p) => stricter(s, spaceOf(p)),
    given,
  );
  if (!space) return [];
  const roles =
    reflector.getAllAndOverride<string[] | undefined>(ROLES_KEY, [
      handler as never,
      controller,
    ]) ?? [];
  if (!roles.length) return [`${label}: no @Roles`];
  const problems: string[] = [];
  if (space === 'admin' && !(roles.length === 1 && roles[0] === 'ADMIN'))
    problems.push(`${label}: admin route opened to ${roles.join(', ')}`);
  else if (!roles.every((r) => ALLOWED[space].includes(r)))
    problems.push(`${label}: seller route opened to ${roles.join(', ')}`);
  // Nest runs class guards, then handler guards, each list in order: sign-in must come first.
  const guards = [
    ...((Reflect.getMetadata(GUARDS_METADATA, controller) as
      unknown[] | undefined) ?? []),
    ...((Reflect.getMetadata(GUARDS_METADATA, handler) as
      unknown[] | undefined) ?? []),
  ];
  if (!ROLE_GUARDS.every((guard) => guards.includes(guard)))
    problems.push(
      `${label}: roles set without AuthenticationGuard + RolesGuard`,
    );
  else if (guards.indexOf(ROLES_GUARD) < guards.indexOf(AUTH_GUARD))
    problems.push(`${label}: RolesGuard runs before AuthenticationGuard`);
  return problems;
}

const SRC = dirname(fileURLToPath(import.meta.url));

/** Every controller class exported from a file under `src/admin/` or `src/seller/`, with its folder's space. */
async function folderControllers(): Promise<Map<unknown, Space>> {
  const found = new Map<unknown, Space>();
  for (const space of ['admin', 'seller'] as const)
    for (const file of readdirSync(join(SRC, space), {
      recursive: true,
      encoding: 'utf8',
    })) {
      if (
        !file.endsWith('.ts') ||
        file.endsWith('.spec.ts') ||
        file.endsWith('.d.ts')
      )
        continue;
      const exported = (await import(
        pathToFileURL(join(SRC, space, file)).href
      )) as Record<string, unknown>;
      for (const value of Object.values(exported))
        if (
          typeof value === 'function' &&
          Reflect.getMetadata(CONTROLLER_WATERMARK, value) === true
        )
          found.set(value, space);
    }
  return found;
}

/** Folder controllers that no module registers (dead, or registered by a path the check cannot see). */
function unregistered(
  folders: ReadonlyMap<unknown, Space>,
  routes: Route[],
): string[] {
  const registered = new Set(routes.map((r) => r.controller));
  return [...folders.keys()]
    .filter((c) => !registered.has(c as Type))
    .map((c) => (c as Type).name);
}

/** The violations of a throwaway module graph. */
async function check(
  root: Type | DynamicModule,
  owners: ReadonlyMap<unknown, Space> = new Map(),
  folders: ReadonlyMap<unknown, Space> = new Map(),
): Promise<string[]> {
  return (await registeredRoutes(root, owners, folders))
    .flatMap(violations)
    .sort();
}

/** A throwaway root module declaring `controllers`. */
function rootOf(...controllers: Type[]): Type {
  class Root {}
  Module({ controllers })(Root);
  return Root;
}

describe('every admin and seller route answers only to its role (rule C3)', () => {
  let routes: Route[] = [];
  let folders = new Map<unknown, Space>();
  beforeAll(async () => {
    folders = await folderControllers();
    routes = await registeredRoutes(AppModule, OWNER_MODULES, folders);
  });

  it('reads the routes Nest registers from AppModule, privileged and not', () => {
    const labels = routes.map((r) => r.label);
    expect(labels).toEqual(
      expect.arrayContaining([
        'AdminPingController.ping',
        'SellerPingController.ping',
      ]),
    );
    expect(
      routes.find((r) => r.label === 'AdminPingController.ping')?.paths,
    ).toEqual(['admin/ping']);
    // Unprivileged controllers are read too (the check is not folder-scoped).
    expect(new Set(routes.map((r) => r.controller)).size).toBeGreaterThan(2);
  });

  it('gives the real ping controllers their space by module ownership alone', async () => {
    const byOwnership = await registeredRoutes(AppModule, OWNER_MODULES);
    const spaces = Object.fromEntries(
      byOwnership.map((r) => [r.label, r.space]),
    );
    expect(spaces).toMatchObject({
      'AdminPingController.ping': 'admin',
      'SellerPingController.ping': 'seller',
    });
  });

  it('finds every controller of src/admin and src/seller, registered and held to its folder space', () => {
    expect(
      Object.fromEntries([...folders].map(([c, s]) => [(c as Type).name, s])),
    ).toMatchObject({
      AdminPingController: 'admin',
      SellerPingController: 'seller',
    });
    expect(unregistered(folders, routes)).toEqual([]);
    for (const [controller, space] of folders)
      for (const route of routes.filter((r) => r.controller === controller))
        expect(rank(route.space)).toBeGreaterThanOrEqual(rank(space));
  });

  it('no registered route of a privileged space lacks the right role and guards', () => {
    expect(routes.flatMap(violations)).toEqual([]);
  });

  describe('the check itself (throwaway modules compiled by Nest)', () => {
    it('compiles without initialising: no onModuleInit runs (so no database connection)', async () => {
      const init = vi.fn();
      class Connects {
        onModuleInit = init;
      }
      @Module({ providers: [Connects] })
      class Root {}
      await registeredRoutes(Root);
      expect(init).not.toHaveBeenCalled();
    });

    it('catches a handler without @Roles, wherever the controller lives', async () => {
      @Controller('seller/listings')
      class Forgotten {
        @Get()
        list() {
          return [];
        }
      }
      expect(await check(rootOf(Forgotten))).toEqual([
        'Forgotten.list: no @Roles',
      ]);
    });

    it('catches a handler that widens an admin controller to readers', async () => {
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
      expect(await check(rootOf(Widened))).toEqual([
        'Widened.mine: admin route opened to READER',
      ]);
    });

    it('catches a seller route opened to readers', async () => {
      @Roles('READER')
      @Controller('seller/stock')
      class Open {
        @Get()
        list() {
          return [];
        }
      }
      expect(await check(rootOf(Open))).toEqual([
        'Open.list: seller route opened to READER',
      ]);
    });

    it('catches roles metadata set by hand without the guards', async () => {
      @SetMetadata(ROLES_KEY, ['ADMIN'])
      @Controller('admin/raw')
      class Raw {
        @Get()
        list() {
          return [];
        }
      }
      expect(await check(rootOf(Raw))).toEqual([
        'Raw.list: roles set without AuthenticationGuard + RolesGuard',
      ]);
    });

    it('checks inherited handlers and handler paths under a neutral controller', async () => {
      class Base {
        @Get('admin/export')
        exportAll() {
          return [];
        }
      }
      @Controller()
      class Child extends Base {}
      expect(await check(rootOf(Child))).toEqual([
        'Child.exportAll: no @Roles',
      ]);
    });

    it('lets an override without a route decorator hide the base route, like Nest does', async () => {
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
      expect(await check(rootOf(Child))).toEqual([]);
    });

    it('reports a neutral controller mounted at admin by RouterModule.register', async () => {
      @Controller('desk')
      class Desk {
        @Get()
        list() {
          return [];
        }
      }
      @Module({ controllers: [Desk] })
      class DeskModule {}
      @Module({
        imports: [
          DeskModule,
          RouterModule.register([{ path: 'admin', module: DeskModule }]),
        ],
      })
      class Root {}
      const found = await registeredRoutes(Root);
      expect(found.find((r) => r.label === 'Desk.list')?.paths).toEqual([
        'admin/desk',
      ]);
      expect(found.flatMap(violations)).toEqual(['Desk.list: no @Roles']);
    });

    it('reads RouterModule children paths too', async () => {
      @Controller()
      class Nested {
        @Get('x')
        list() {
          return [];
        }
      }
      @Module({ controllers: [Nested] })
      class NestedModule {}
      @Module({})
      class Parent {}
      @Module({
        imports: [
          Parent,
          NestedModule,
          RouterModule.register([
            {
              path: 'Seller',
              module: Parent,
              children: [{ path: 'orders', module: NestedModule }],
            },
          ]),
        ],
      })
      class Root {}
      expect(await check(Root)).toEqual(['Nested.list: no @Roles']);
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
      expect(
        await check(Root, new Map([[FakeSellerModule, 'seller' as const]])),
      ).toEqual(['Orders.list: no @Roles']);
    });

    it('follows global modules only when the space module imports them by name', async () => {
      @Controller('reports')
      class Reports {
        @Get()
        list() {
          return [];
        }
      }
      @Global()
      @Module({ controllers: [Reports] })
      class GlobalReports {}
      @Controller('stats')
      class Stats {
        @Get()
        list() {
          return [];
        }
      }
      @Global()
      @Module({ controllers: [Stats] })
      class GlobalStats {}
      @Controller('audit')
      class Audit {
        @Get()
        list() {
          return [];
        }
      }
      @Global()
      @Module({ controllers: [Audit] })
      class GlobalAudit {}
      // Nest binds every global module to every module: GlobalStats is in FakeAdmin's
      // imports too, but FakeAdmin never asked for it. GlobalAudit is asked for in the
      // dynamic form's imports.
      @Module({ imports: [GlobalReports] })
      class FakeAdmin {
        static register(): DynamicModule {
          return { module: FakeAdmin, imports: [GlobalAudit] };
        }
      }
      @Module({ imports: [FakeAdmin.register(), GlobalStats] })
      class Root {}
      expect(
        await check(Root, new Map([[FakeAdmin, 'admin' as const]])),
      ).toEqual(['Audit.list: no @Roles', 'Reports.list: no @Roles']);
    });

    it('covers registrations Nest resolves: forwardRef, dynamic and promised modules', async () => {
      @Controller('admin/hidden')
      class Hidden {
        @Get()
        list() {
          return [];
        }
      }
      @Module({ controllers: [Hidden] })
      class HiddenModule {}
      @Controller('later')
      class Later {
        @Get()
        list() {
          return [];
        }
      }
      @Controller('extra')
      class Extra {
        @Get()
        list() {
          return [];
        }
      }
      @Module({})
      class Dyn {
        static register(): DynamicModule {
          return { module: Dyn, controllers: [Extra] };
        }
      }
      @Module({})
      class LaterModule {}
      @Module({
        imports: [
          forwardRef(() => HiddenModule),
          Promise.resolve({
            module: LaterModule,
            controllers: [Later],
          }) as never,
          forwardRef(() => Dyn.register()),
        ],
      })
      class FakeSeller {}
      expect(
        await check(FakeSeller, new Map([[FakeSeller, 'seller' as const]])),
      ).toEqual([
        'Extra.list: no @Roles',
        'Hidden.list: no @Roles',
        'Later.list: no @Roles',
      ]);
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
        @Module({
          imports:
            order === 'seller first'
              ? [FakeSeller, FakeAdmin]
              : [FakeAdmin, FakeSeller],
        })
        class Root {}
        const owners = new Map<unknown, Space>([
          [FakeAdmin, 'admin'],
          [FakeSeller, 'seller'],
        ]);
        expect(await check(Root, owners)).toEqual([
          'Reports.list: admin route opened to SELLER, ADMIN',
        ]);
      },
    );

    it('holds a controller exported from a space folder to that space, whatever its module and path', async () => {
      @Roles('SELLER', 'ADMIN')
      @Controller('desk')
      class Desk {
        @Get()
        list() {
          return [];
        }
      }
      @Controller('stock')
      class Stock {
        @Get()
        list() {
          return [];
        }
      }
      const folderMap = new Map<unknown, Space>([
        [Desk, 'admin'],
        [Stock, 'seller'],
      ]);
      expect(await check(rootOf(Desk, Stock), new Map(), folderMap)).toEqual([
        'Desk.list: admin route opened to SELLER, ADMIN',
        'Stock.list: no @Roles',
      ]);
    });

    it('reports a space-folder controller no module registers', async () => {
      @Controller('seller/lost')
      class Lost {}
      const found = await registeredRoutes(rootOf());
      expect(unregistered(new Map([[Lost, 'seller' as const]]), found)).toEqual(
        ['Lost'],
      );
    });

    it('matches paths case-insensitively', async () => {
      @Controller('Seller')
      class Shouting {
        @Get()
        list() {
          return [];
        }
      }
      @Controller()
      class Mixed {
        @Get('ADMIN/export')
        exportAll() {
          return [];
        }
      }
      // Lowercased, `Seller` is the seller space, not an unknown segment held to the admin rule.
      @Roles('SELLER', 'ADMIN')
      @Controller('Seller/Orders')
      class SellerCased {
        @Get()
        list() {
          return [];
        }
      }
      expect(await check(rootOf(Shouting, Mixed, SellerCased))).toEqual([
        'Mixed.exportAll: no @Roles',
        'Shouting.list: no @Roles',
      ]);
    });

    it.each([[':space/ping'], ['*rest'], ['{:space}/ping'], ['{admin}']])(
      'holds a first segment %j that could match /admin to the admin rule',
      async (path) => {
        @Controller()
        class Open {
          @Get(path)
          list() {
            return [];
          }
        }
        @Roles('SELLER', 'ADMIN')
        @Controller()
        class Wide {
          @Get(path)
          list() {
            return [];
          }
        }
        expect(await check(rootOf(Open, Wide))).toEqual([
          'Open.list: no @Roles',
          'Wide.list: admin route opened to SELLER, ADMIN',
        ]);
      },
    );

    it('holds a parameter controller path, or a parameter module path, to the admin rule', async () => {
      @Controller(':space')
      class Param {
        @Get('ping')
        ping() {
          return {};
        }
      }
      @Controller('ping')
      class Mounted {
        @Get()
        ping() {
          return {};
        }
      }
      @Module({ controllers: [Mounted] })
      class MountedModule {}
      @Module({
        imports: [
          MountedModule,
          RouterModule.register([{ path: ':space', module: MountedModule }]),
        ],
        controllers: [Param],
      })
      class Root {}
      expect(await check(Root)).toEqual([
        'Mounted.ping: no @Roles',
        'Param.ping: no @Roles',
      ]);
    });

    it('checks an empty path array as the bare path, on the controller and the handler', async () => {
      @Controller('admin')
      class EmptyHandler {
        @Get([])
        list() {
          return [];
        }
      }
      @Controller([])
      class EmptyController {
        @Get('seller/x')
        list() {
          return [];
        }
      }
      expect(await check(rootOf(EmptyHandler, EmptyController))).toEqual([
        'EmptyController.list: no @Roles',
        'EmptyHandler.list: no @Roles',
      ]);
    });

    it('catches RolesGuard running before AuthenticationGuard (class guards run first)', async () => {
      const [AuthGuard, RoleGuard] = ROLE_GUARDS;
      @UseGuards(RoleGuard)
      @SetMetadata(ROLES_KEY, ['ADMIN'])
      @Controller('admin/order')
      class Backwards {
        @UseGuards(AuthGuard)
        @Get()
        list() {
          return [];
        }
      }
      expect(await check(rootOf(Backwards))).toEqual([
        'Backwards.list: RolesGuard runs before AuthenticationGuard',
      ]);
    });

    it('accepts a correctly guarded controller, and leaves a neutral one alone', async () => {
      @Roles('SELLER', 'ADMIN')
      @Controller('seller/orders')
      class Guarded {
        @Get()
        list() {
          return [];
        }
      }
      @Controller('administration')
      class Neutral {
        @Get()
        list() {
          return [];
        }
      }
      expect(await check(rootOf(Guarded, Neutral))).toEqual([]);
    });

    it('counts a controller of an admin module as admin whatever its path', async () => {
      @Roles('SELLER', 'ADMIN')
      @Controller('desk')
      class Desk {
        @Get()
        list() {
          return [];
        }
      }
      const Root = rootOf(Desk);
      expect(await check(Root, new Map([[Root, 'admin' as const]]))).toEqual([
        'Desk.list: admin route opened to SELLER, ADMIN',
      ]);
    });
  });
});
