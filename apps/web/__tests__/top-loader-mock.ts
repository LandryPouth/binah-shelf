import { type Mock, vi } from "vitest";

/**
 * `nextjs-toploader` faked for component tests (story 16-02): `loader.start` / `loader.done`
 * record when the bar would start and finish, `invocationCallOrder` says what ran first.
 * Mocked for every file in `setup.ts`; a test reads `loader` to see what ran.
 */
export const loader: { start: Mock<() => void>; done: Mock<() => void> } = { start: vi.fn(), done: vi.fn() };

export const topLoaderModule: { default: () => null; useTopLoader: () => typeof loader } = { default: () => null, useTopLoader: () => loader };

/** Whether the bar was running (started, not finished since) at each `answered` request's answer. */
const runningAtAnswer: boolean[] = [];

function running(): boolean {
  const started = loader.start.mock.invocationCallOrder.at(-1);
  const finished = loader.done.mock.invocationCallOrder.at(-1);
  return started !== undefined && (finished === undefined || finished < started);
}

/** Forgets the answers seen, between tests (`setup.ts`). */
export function forgetAnswers(): void {
  runningAtAnswer.length = 0;
}

/**
 * A fake request's answer, held one microtask: `trackLoading(send())` starts the bar right after
 * `send()` returns, so a bar that runs while the request is pending is running when this lands.
 * A bar started only after the request (`await send(); trackLoading(...)`) is not (review round 2).
 */
export function answered<T>(value: T): Promise<T> {
  return Promise.resolve().then(() => {
    runningAtAnswer.push(running());
    return value;
  });
}

/**
 * Whether the bar ran around `request`, answered through `answered`: running while the request
 * was pending, and finished after the request and the start. The flows tested here do not
 * navigate, so nothing else starts the bar. Reads and forgets the answers seen so far.
 */
export function wrapped(request: { mock: { invocationCallOrder: number[] } }): boolean {
  const [started] = loader.start.mock.invocationCallOrder;
  const [sent] = request.mock.invocationCallOrder;
  const finished = loader.done.mock.invocationCallOrder.at(-1);
  const pending = runningAtAnswer.length > 0 && runningAtAnswer.every(Boolean);
  runningAtAnswer.length = 0;
  return pending && started !== undefined && sent !== undefined && finished !== undefined && finished > sent && finished > started;
}
