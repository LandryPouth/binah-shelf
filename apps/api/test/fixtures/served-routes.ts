import type { INestApplication } from '@nestjs/common';
import { compile, parse, type Token } from 'path-to-regexp';

/** What the sweeps over every served route share (privileged routes, terms acceptance). */

/** A served route: its method (`null` for `all`) and its path pattern as registered. */
export interface ServedRoute {
  method: string | null;
  path: string;
}

/** The slice of an Express 5 application (`router@2`) this test reads. */
interface ExpressApp {
  router?: {
    stack: Array<{
      route?: { path: string | string[]; methods: Record<string, boolean> };
      /** The path a layer was mounted on, routes and middleware alike (`router@2.3`). */
      rawPath?: unknown;
    }>;
  };
}

/** The router stack, or a loud failure when the adapter no longer exposes it. */
export function routerStack(app: INestApplication) {
  const express = app.getHttpAdapter().getInstance() as ExpressApp;
  if (!Array.isArray(express.router?.stack))
    throw new Error(
      'the HTTP adapter has no Express router stack: the route enumeration needs updating',
    );
  return express.router.stack;
}

/**
 * Every route the HTTP adapter really serves, read from its router after `init()`: the
 * global prefix, URI versioning and `RouterModule` paths are all applied. The app runs
 * on `@nestjs/platform-express` (Nest's default, Express 5): each route is a layer of
 * `app.router.stack` with a `route`; middleware layers have none.
 */
export function servedRoutes(app: INestApplication): ServedRoute[] {
  return routerStack(app).flatMap(({ route }) =>
    route
      ? [route.path].flat().flatMap((path) =>
          Object.keys(route.methods).map((m) => ({
            method: m === '_all' ? null : m.toUpperCase(),
            path,
          })),
        )
      : [],
  );
}

/** The parameter and wildcard names of a parsed path, groups included. */
const keysOf = (tokens: Token[]): Token[] =>
  tokens.flatMap((t) =>
    t.type === 'group' ? keysOf(t.tokens) : t.type === 'text' ? [] : [t],
  );

/**
 * A concrete URL for a route pattern, built by the router's own `path-to-regexp`: every
 * parameter is `x`, every wildcard one `x` segment, optional groups kept (quoted names
 * and escaped characters read as Express 5 reads them).
 */
export const concrete = (path: string): string =>
  compile(path)(
    Object.fromEntries(
      keysOf(parse(path).tokens).map((k) => [
        (k as { name: string }).name,
        k.type === 'wildcard' ? ['x'] : 'x',
      ]),
    ),
  );
