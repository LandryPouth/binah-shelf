import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  Controller,
  Get,
  Global,
  Module,
  RequestMethod,
  SetMetadata,
  UseGuards,
  forwardRef,
  type DynamicModule,
  type MiddlewareConsumer,
  type NestModule as ConfiguresMiddleware,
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
import { RoutesMapper } from '@nestjs/core/middleware/routes-mapper.js';
import { PathsExplorer } from '@nestjs/core/router/paths-explorer.js';
import { RoutePathFactory } from '@nestjs/core/router/route-path-factory.js';
import { Test } from '@nestjs/testing';
import { AppModule } from './app.module.js';
import { AdminModule } from './admin/admin.module.js';
import { SellerModule } from './seller/seller.module.js';
import { ADMIN_GUARDS, isAdminOnly, ROLE_GUARDS, ROLES_KEY, Roles, SECOND_FACTOR_EXEMPT_KEY } from './identity/public/index.js';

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
 * - ownership: its module is AdminModule/SellerModule, or a module class exported from
 *   a file under `src/admin/` or `src/seller/`, or reachable down their imports (a
 *   global module only when the space module imports it by name: every module is bound
 *   to the global ones);
 * - folder: its controller class is exported from a file under `src/admin/` or
 *   `src/seller/`, or registered by a module exported from there (spec edge case). Each
 *   file must give as many controllers as it has `@Controller(` decorators, so a
 *   controller the scan cannot reach fails loudly;
 * - path: the first segment of the full route path, lowercased. A first segment that is
 *   not a plain literal (a parameter `:x`, a wildcard `*x`, an optional group `{…}`)
 *   could match `/admin`, so it is held to the admin rule. `administration` is no space.
 *   An empty path array registers no route in Nest; it is checked as the bare path.
 *
 * Middleware runs before guards, so a middleware bound in a space could answer there
 * unguarded: every module's `configure()` is run on a recording consumer and each
 * binding in a space fails unless allow-listed (`ALLOWED_MIDDLEWARE`). A plain-string
 * binding is mounted with `use()`, which also matches the paths below it, so the root
 * `/` counts as every space.
 *
 * `/v1` is the global prefix (`setGlobalPrefix` in `configureApp`), not part of these
 * paths. The e2e `test/identity/privileged-routes.e2e-spec.ts` reads what the HTTP
 * adapter really serves and calls every route whose first segment after `/v1` (and an
 * optional `v<n>` version segment) is `admin` or `seller`, every middleware mount there,
 * and random paths under both; a route whose first segment is not a literal is checked
 * here only, by the admin rule.
 *
 * Limit: a middleware mounted at `/` outside the modules (`app.use` in `configureApp`)
 * that answers on some paths only, or a handler set on the raw HTTP server, is seen by
 * neither layer, except where the e2e's random paths happen to hit it.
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

/** The container a module belongs to (private in the typings, set by Nest on every module). */
const nestContainerOf = (module: NestModule): NestContainer =>
  (module as unknown as { container: NestContainer }).container;

/** The module classes a module declares in its `imports` (static and dynamic), unwrapped as Nest does. */
async function declaredImports(module: NestModule): Promise<unknown[]> {
  // The container keeps the dynamic metadata.
  const container = nestContainerOf(module);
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

/** A middleware binding a module's `configure()` sets up: the paths it runs on, without `/v1`. */
interface Binding {
  label: string;
  /** Lowercased, without leading or trailing slashes (the root is empty). */
  paths: string[];
  /** The space of the controller it is bound to, if it is bound to one. */
  space?: Space;
}

/**
 * Every middleware binding of the container, read as Nest's `MiddlewareModule` reads it
 * at `init()`: each module's `configure()` runs, here on a recording consumer, and
 * every `forRoutes` target is mapped by Nest's own `RoutesMapper` (a controller gives
 * its routes, module path included). `exclude()` is ignored: a binding is judged on
 * everything it names.
 */
async function middlewareOf(
  container: ModulesContainer,
  routes: Route[],
): Promise<Binding[]> {
  const bindings: Binding[] = [];
  for (const module of container.values()) {
    const instance = module.instance as Partial<ConfiguresMiddleware>;
    if (typeof instance.configure !== 'function') continue;
    // `MiddlewareConfigProxy` is not exported by @nestjs/common: the type `apply()` returns.
    type Proxy = ReturnType<MiddlewareConsumer['apply']>;
    const targets: Parameters<Proxy['forRoutes']> = [];
    const consumer: MiddlewareConsumer = {
      apply: () => {
        const proxy: Proxy = {
          exclude: () => proxy,
          forRoutes: (...named) => {
            targets.push(...named);
            return consumer;
          },
        };
        return proxy;
      },
    };
    await instance.configure(consumer);
    const mapper = new RoutesMapper(
      nestContainerOf(module),
      new ApplicationConfig(),
    );
    for (const target of targets)
      bindings.push({
        label: `${module.metatype.name}.configure`,
        paths: mapper
          .mapRouteToRouteInfo(target as never)
          .map((info) => info.path.replace(/^\/+|\/+$/g, '').toLowerCase()),
        space: routes
          .filter((r) => r.controller === target)
          .reduce<Space | undefined>(
            (s, r) => stricter(s, routeSpace(r)),
            undefined,
          ),
      });
  }
  return bindings;
}

/** What Nest registers from a module graph: its routes and its middleware bindings. */
interface Registered {
  routes: Route[];
  middleware: Binding[];
}

/**
 * Compiles `root` as Nest would (no init) and reads its routes and middleware. A
 * throwaway graph has no authentication registry, so its `AuthenticationGuard` instances
 * (the hidden one of admin-only routes too) are stubbed: the guard metadata the check reads is untouched.
 */
async function analyse(
  root: Type | DynamicModule,
  owners: ReadonlyMap<unknown, Space> = new Map(),
  folders: ReadonlyMap<unknown, Space> = new Map(),
): Promise<Registered> {
  const builder = Test.createTestingModule({ imports: [root] });
  if (root !== AppModule)
    for (const guard of [ROLE_GUARDS[0], ADMIN_GUARDS[0]])
      builder.overrideGuard(guard).useValue({ canActivate: () => false });
  const moduleRef = await builder.compile();
  try {
    const container = moduleRef.get(ModulesContainer);
    const routes = await routesOf(container, owners, folders);
    return { routes, middleware: await middlewareOf(container, routes) };
  } finally {
    await moduleRef.close();
  }
}

/** The routes of a compiled module graph (see `analyse`). */
async function registeredRoutes(
  root: Type | DynamicModule,
  owners: ReadonlyMap<unknown, Space> = new Map(),
  folders: ReadonlyMap<unknown, Space> = new Map(),
): Promise<Route[]> {
  return (await analyse(root, owners, folders)).routes;
}

/** A first segment made only of plain URL characters: no parameter, wildcard or group. */
const LITERAL_SEGMENT = /^[a-z0-9._~-]*$/;

/** The space a route path falls in, from its first segment (see the header). */
function spaceOf(path: string): Space | undefined {
  const first = path.split('/')[0] ?? '';
  if (!LITERAL_SEGMENT.test(first)) return 'admin';
  return first === 'admin' || first === 'seller' ? first : undefined;
}

/** The space of a route: the stricter of its ownership or folder space and its paths' spaces. */
const routeSpace = ({ paths, space }: Route): Space | undefined =>
  paths.reduce<Space | undefined>((s, p) => stricter(s, spaceOf(p)), space);

/** What is wrong with a route, as readable lines (none when it is not privileged or is right). */
function violations(route: Route): string[] {
  const { label, controller, handler } = route;
  const space = routeSpace(route);
  const roles =
    reflector.getAllAndOverride<string[] | undefined>(ROLES_KEY, [
      handler as never,
      controller,
    ]) ?? [];
  // An admin-only route outside the spaces (`/v1/me/second-factor`, story 10-07) still hides itself.
  if (!space && !isAdminOnly(roles as never)) return [];
  if (!roles.length) return [`${label}: no @Roles`];
  const problems: string[] = [];
  if (space === 'admin' && !(roles.length === 1 && roles[0] === 'ADMIN'))
    problems.push(`${label}: admin route opened to ${roles.join(', ')}`);
  else if (space && !roles.every((r) => ALLOWED[space].includes(r)))
    problems.push(`${label}: seller route opened to ${roles.join(', ')}`);
  // Nest runs class guards, then handler guards, each list in order: sign-in must come first.
  const guards = [
    ...((Reflect.getMetadata(GUARDS_METADATA, controller) as
      unknown[] | undefined) ?? []),
    ...((Reflect.getMetadata(GUARDS_METADATA, handler) as
      unknown[] | undefined) ?? []),
  ];
  // `@Roles('ADMIN')` alone hides the route and asks the second factor (story 10-07); any other
  // role list signs in, then checks the role.
  const required: readonly Type[] = isAdminOnly(roles as never) ? ADMIN_GUARDS : ROLE_GUARDS;
  // A sign-in is any authentication guard, the hidden one included (it signs in too).
  const position = (wanted: Type) =>
    guards.findIndex((guard) => guard === wanted || (typeof guard === 'function' && guard.prototype instanceof wanted));
  if (!required.every((guard) => guards.includes(guard)))
    problems.push(`${label}: roles set without ${required.map((guard) => guard.name).join(' + ')}`);
  else
    for (let i = 1; i < required.length; i++)
      if (position(required[i]!) < position(required[i - 1]!))
        problems.push(`${label}: ${required[i]!.name} runs before ${required[i - 1]!.name}`);
  return problems;
}

/**
 * Middleware bindings allowed in a space, as the violation line they would raise
 * (`Module.configure: middleware on /path`). Each needs a reason: it must never answer.
 */
const ALLOWED_MIDDLEWARE: ReadonlySet<string> = new Set<string>();

/** A middleware path's space: as a route's, and the root `/` (every path below it) as admin. */
const middlewareSpaceOf = (path: string): Space | undefined =>
  (path.split('/')[0] ?? '') === '' ? 'admin' : spaceOf(path);

/** The middleware bindings that sit in a space without being allow-listed. */
const middlewareViolations = ({ label, paths, space }: Binding): string[] =>
  paths
    .filter((p) => stricter(space, middlewareSpaceOf(p)))
    .map((p) => `${label}: middleware on /${p}`)
    .filter((line) => !ALLOWED_MIDDLEWARE.has(line));

const SRC = dirname(fileURLToPath(import.meta.url));
/** Self-test folders: `admin/desk.module.ts` (hidden controller), `admin/hidden.ts` (unreachable one). */
const FIXTURES = join(SRC, '..', 'test', 'fixtures', 'roles-coverage');

/** What the space folders hold (see the header). */
interface FolderScan {
  /** Controllers exported from a space folder, or registered by a module exported from there. */
  controllers: Map<unknown, Space>;
  /** Module classes exported from a space folder: owners of that space. */
  modules: Map<unknown, Space>;
  /** Files with more `@Controller(` decorators than controllers the scan reached. */
  unreached: string[];
}

const isController = (value: unknown): value is Type =>
  typeof value === 'function' &&
  Reflect.getMetadata(CONTROLLER_WATERMARK, value) === true;
const MODULE_KEYS = [
  MODULE_METADATA.CONTROLLERS,
  MODULE_METADATA.IMPORTS,
  MODULE_METADATA.PROVIDERS,
  MODULE_METADATA.EXPORTS,
];
const isModule = (value: unknown): value is Type =>
  typeof value === 'function' &&
  MODULE_KEYS.some((key) => Reflect.hasOwnMetadata(key, value));
const CONTROLLER_DECORATOR = /@Controller\s*\(/g;

/** Scans `root/admin/**` and `root/seller/**` (`root` is `src/` but for the self-tests). */
async function folderScan(root = SRC): Promise<FolderScan> {
  const scan: FolderScan = {
    controllers: new Map(),
    modules: new Map(),
    unreached: [],
  };
  for (const space of ['admin', 'seller'] as const) {
    const dir = join(root, space);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir, {
      recursive: true,
      encoding: 'utf8',
    })) {
      if (
        !file.endsWith('.ts') ||
        file.endsWith('.spec.ts') ||
        file.endsWith('.d.ts')
      )
        continue;
      const path = join(dir, file);
      const exported = Object.values(
        (await import(pathToFileURL(path).href)) as Record<string, unknown>,
      );
      const reached = new Set(exported.filter(isController));
      for (const module of exported.filter(isModule)) {
        scan.modules.set(module, space);
        for (const controller of (Reflect.getMetadata(
          MODULE_METADATA.CONTROLLERS,
          module,
        ) as unknown[] | undefined) ?? [])
          if (isController(controller)) reached.add(controller);
      }
      for (const controller of reached) scan.controllers.set(controller, space);
      // Only the controllers declared in this file answer for its decorators.
      const source = readFileSync(path, 'utf8');
      const declared = source.match(CONTROLLER_DECORATOR)?.length ?? 0;
      const own = [...reached].filter((c) =>
        new RegExp(`\\bclass\\s+${c.name}\\b`).test(source),
      ).length;
      if (own < declared)
        scan.unreached.push(
          `${space}/${file}: ${declared} @Controller, ${own} reached`,
        );
    }
  }
  return scan;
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

/** The violations of a throwaway module graph: its routes, then its middleware. */
async function check(
  root: Type | DynamicModule,
  owners: ReadonlyMap<unknown, Space> = new Map(),
  folders: ReadonlyMap<unknown, Space> = new Map(),
): Promise<string[]> {
  const { routes, middleware } = await analyse(root, owners, folders);
  return [
    ...routes.flatMap(violations),
    ...middleware.flatMap(middlewareViolations),
  ].sort();
}

/** A throwaway root module declaring `controllers`. */
function rootOf(...controllers: Type[]): Type {
  class Root {}
  Module({ controllers })(Root);
  return Root;
}

describe('every admin and seller route answers only to its role (rule C3)', () => {
  let routes: Route[] = [];
  let middleware: Binding[] = [];
  let scan: FolderScan;
  let folders = new Map<unknown, Space>();
  beforeAll(async () => {
    scan = await folderScan();
    folders = scan.controllers;
    ({ routes, middleware } = await analyse(
      AppModule,
      new Map([...OWNER_MODULES, ...scan.modules]),
      folders,
    ));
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
    expect(scan.unreached).toEqual([]);
    expect(
      Object.fromEntries(
        [...scan.modules].map(([m, s]) => [(m as Type).name, s]),
      ),
    ).toMatchObject({ AdminModule: 'admin', SellerModule: 'seller' });
    for (const [controller, space] of folders)
      for (const route of routes.filter((r) => r.controller === controller))
        expect(rank(route.space)).toBeGreaterThanOrEqual(rank(space));
  });

  it('no registered route of a privileged space lacks the right role and guards', () => {
    expect(routes.flatMap(violations)).toEqual([]);
  });

  it('only the second-factor routes skip the second factor; every admin-only route hides itself (story 10-07)', () => {
    const exempt = routes.filter((r) =>
      reflector.getAllAndOverride<boolean | undefined>(SECOND_FACTOR_EXEMPT_KEY, [r.handler as never, r.controller]),
    );
    expect(exempt.map((r) => r.label).sort()).toEqual([
      'SecondFactorController.confirm',
      'SecondFactorController.setup',
      'SecondFactorController.status',
      'SecondFactorController.verify',
    ]);
    const adminOnly = routes.filter((r) =>
      isAdminOnly((reflector.getAllAndOverride<string[] | undefined>(ROLES_KEY, [r.handler as never, r.controller]) ?? []) as never),
    );
    // Every admin-only route, in or out of the admin space, is held to the admin guards above.
    expect(adminOnly.length).toBeGreaterThanOrEqual(exempt.length + 10);
    expect(adminOnly.flatMap(violations)).toEqual([]);
  });

  it('no module binds middleware in a privileged space', () => {
    expect(middleware.flatMap(middlewareViolations)).toEqual([]);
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
        'Raw.list: roles set without HiddenAuthenticationGuard + RolesGuard + SecondFactorGuard',
      ]);
    });

    it('catches an admin-only route guarded like a shared one: it would answer 401/403 and skip the second factor (story 10-07)', async () => {
      @UseGuards(...ROLE_GUARDS)
      @SetMetadata(ROLES_KEY, ['ADMIN'])
      @Controller('admin/plain')
      class Plain {
        @Get()
        list() {
          return [];
        }
      }
      @UseGuards(...ROLE_GUARDS)
      @SetMetadata(ROLES_KEY, ['ADMIN'])
      @Controller('me/plain-admin')
      class OutsideTheSpace {
        @Get()
        list() {
          return [];
        }
      }
      expect(await check(rootOf(Plain, OutsideTheSpace))).toEqual([
        'OutsideTheSpace.list: roles set without HiddenAuthenticationGuard + RolesGuard + SecondFactorGuard',
        'Plain.list: roles set without HiddenAuthenticationGuard + RolesGuard + SecondFactorGuard',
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
      @SetMetadata(ROLES_KEY, ['SELLER', 'ADMIN'])
      @Controller('seller/order')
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

    it('catches the admin guards out of order: role or second factor before the hidden sign-in (story 10-07)', async () => {
      const [HiddenAuth, RoleGuard, FactorGuard] = ADMIN_GUARDS;
      @UseGuards(RoleGuard)
      @SetMetadata(ROLES_KEY, ['ADMIN'])
      @Controller('admin/order')
      class Backwards {
        @UseGuards(HiddenAuth, FactorGuard)
        @Get()
        list() {
          return [];
        }
      }
      @UseGuards(HiddenAuth, FactorGuard, RoleGuard)
      @SetMetadata(ROLES_KEY, ['ADMIN'])
      @Controller('admin/factor-first')
      class FactorFirst {
        @Get()
        list() {
          return [];
        }
      }
      expect(await check(rootOf(Backwards, FactorFirst))).toEqual([
        'Backwards.list: RolesGuard runs before HiddenAuthenticationGuard',
        'FactorFirst.list: SecondFactorGuard runs before RolesGuard',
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

    it('owns the hidden controller of a module exported from a space folder, imported outside AdminModule', async () => {
      const fixture = await folderScan(FIXTURES);
      const { DeskModule } =
        await import('../test/fixtures/roles-coverage/admin/desk.module.js');
      expect(fixture.modules.get(DeskModule)).toBe('admin');
      expect(
        [...fixture.controllers].map(([c, s]) => [(c as Type).name, s]),
      ).toEqual([['DeskController', 'admin']]);
      // Served at /desk/users, imported by the root module alone: only the folder knows.
      @Module({ imports: [DeskModule] })
      class Root {}
      expect(await check(Root)).toEqual([]);
      expect(await check(Root, fixture.modules)).toEqual([
        'DeskController.list: no @Roles',
      ]);
      expect(await check(Root, new Map(), fixture.controllers)).toEqual([
        'DeskController.list: no @Roles',
      ]);
    });

    it('fails loudly on a space-folder controller the scan cannot reach', async () => {
      expect((await folderScan(FIXTURES)).unreached).toEqual([
        'admin/hidden.ts: 1 @Controller, 0 reached',
      ]);
    });

    it('catches middleware bound in a space: by path, by RouteInfo, on a space controller, or everywhere', async () => {
      const answer = (_req: unknown, res: { json: (body: unknown) => void }) =>
        res.json({});
      @Roles('ADMIN')
      @Controller('desk')
      class Desk {
        @Get()
        list() {
          return [];
        }
      }
      @Module({ controllers: [Desk] })
      class Owned implements ConfiguresMiddleware {
        configure(consumer: MiddlewareConsumer) {
          consumer.apply(answer).forRoutes('Admin/export');
          consumer
            .apply(answer)
            .exclude('seller/public')
            .forRoutes(
              { path: 'seller/stock', method: RequestMethod.GET },
              Desk,
            );
          consumer.apply(answer).forRoutes('/');
          consumer.apply(answer).forRoutes(':space/x', 'health');
        }
      }
      expect(await check(Owned, new Map([[Owned, 'admin' as const]]))).toEqual([
        'Owned.configure: middleware on /',
        'Owned.configure: middleware on /:space/x',
        'Owned.configure: middleware on /admin/export',
        'Owned.configure: middleware on /desk',
        'Owned.configure: middleware on /seller/stock',
      ]);
    });

    it('reads the path a RouterModule mount gives a controller middleware is bound to', async () => {
      @Roles('SELLER', 'ADMIN')
      @Controller('stock')
      class Listed {
        @Get()
        list() {
          return [];
        }
      }
      @Module({ controllers: [Listed] })
      class ListedModule implements ConfiguresMiddleware {
        configure(consumer: MiddlewareConsumer) {
          consumer.apply(() => undefined).forRoutes(Listed);
        }
      }
      @Module({
        imports: [
          ListedModule,
          RouterModule.register([{ path: 'seller', module: ListedModule }]),
        ],
      })
      class Mounted {}
      expect(await check(Mounted)).toEqual([
        'ListedModule.configure: middleware on /seller/stock',
      ]);
    });
  });
});
