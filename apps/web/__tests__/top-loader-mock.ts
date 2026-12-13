import { type Mock, vi } from "vitest";

/**
 * `nextjs-toploader` faked for component tests (story 16-02): `loader.start` / `loader.done`
 * record when the bar would start and finish, `invocationCallOrder` says what ran first.
 * Mocked for every file in `setup.ts`; a test reads `loader` to see what ran.
 */
export const loader: { start: Mock<() => void>; done: Mock<() => void> } = { start: vi.fn(), done: vi.fn() };

export const topLoaderModule: { default: () => null; useTopLoader: () => typeof loader } = { default: () => null, useTopLoader: () => loader };

/**
 * Whether the bar ran around `request`: started (in the same tick: `trackLoading(send())`
 * evaluates the request before it can start the bar) and finished after the request and the
 * start. The flows tested here do not navigate, so nothing else starts the bar.
 */
export function wrapped(request: { mock: { invocationCallOrder: number[] } }): boolean {
  const [started] = loader.start.mock.invocationCallOrder;
  const [sent] = request.mock.invocationCallOrder;
  const finished = loader.done.mock.invocationCallOrder.at(-1);
  return started !== undefined && sent !== undefined && finished !== undefined && finished > sent && finished > started;
}
