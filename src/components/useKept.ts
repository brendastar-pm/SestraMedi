import { useCallback, useState, useSyncExternalStore, type SetStateAction } from 'react';

/**
 * State that survives the screens being drawn again from scratch (a new look or text size): the
 * chat, and whether a card was already answered, stay as they were. Kept in memory only.
 */
const kept = new Map<string, unknown>();

const watchers = new Map<string, Set<() => void>>();

/**
 * Like useState; with a key, the value lives here, so a change made by the old copy of a card
 * just as the screens were drawn again (its action switched the look) reaches the new copy too.
 */
export function useKept<T>(key: string | null | undefined, initial: T | (() => T)) {
  const [own, setOwn] = useState<T>(() => {
    const v = typeof initial === 'function' ? (initial as () => T)() : initial;
    if (key && !kept.has(key)) kept.set(key, v);
    return v;
  });
  const subscribe = useCallback(
    (cb: () => void) => {
      if (!key) return () => {};
      let set = watchers.get(key);
      if (!set) watchers.set(key, (set = new Set()));
      set.add(cb);
      return () => {
        set.delete(cb);
      };
    },
    [key],
  );
  const snapshot = useCallback(() => (key ? (kept.get(key) as T) : undefined), [key]);
  const shared = useSyncExternalStore(subscribe, snapshot);
  const set = useCallback(
    (next: SetStateAction<T>) => {
      if (!key) return setOwn(next);
      const prev = kept.get(key) as T;
      kept.set(key, typeof next === 'function' ? (next as (p: T) => T)(prev) : next);
      for (const w of watchers.get(key) ?? []) w();
    },
    [key],
  );
  return [key ? (shared as T) : own, set] as const;
}

/** A value kept the same way, read and written outside rendering (in effects and handlers). */
export function readKept<T>(key: string, fallback: T): T {
  return (kept.has(key) ? kept.get(key) : fallback) as T;
}
export function writeKept<T>(key: string, value: T): void {
  kept.set(key, value);
}

/** Forget everything kept (all data deleted). */
export function forgetKept() {
  kept.clear();
}
