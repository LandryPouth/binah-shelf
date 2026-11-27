/**
 * Test helper: a `window.matchMedia` that answers for a given viewport width, and can
 * be resized (listeners are notified, as a real browser does).
 */
type Listener = (event: MediaQueryListEvent) => void;

export function setViewport(width: number) {
  const listeners = new Set<Listener>();
  let current = width;
  const matches = (query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    const max = /max-width:\s*(\d+)px/.exec(query);
    return (!min || current >= Number(min[1])) && (!max || current <= Number(max[1]));
  };
  window.matchMedia = (query: string) =>
    ({
      get matches() {
        return matches(query);
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, listener: Listener) => listeners.add(listener),
      removeEventListener: (_: string, listener: Listener) => listeners.delete(listener),
      addListener: (listener: Listener) => listeners.add(listener),
      removeListener: (listener: Listener) => listeners.delete(listener),
      dispatchEvent: () => true,
    }) as unknown as MediaQueryList;
  return {
    resize(next: number) {
      current = next;
      for (const listener of listeners) listener({ matches: false } as MediaQueryListEvent);
    },
  };
}
