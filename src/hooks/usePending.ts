import { useCallback, useState } from "react";

/** Track overlapping requests independently, even when two use the same action key. */
export function usePending() {
  const [running, setRunning] = useState<ReadonlyMap<string, number>>(() => new Map());
  const run = useCallback(async <T,>(key: string, action: () => Promise<T>): Promise<T> => {
    const change = (by: number) => setRunning((previous) => {
      const next = new Map(previous);
      const count = (next.get(key) ?? 0) + by;
      if (count > 0) next.set(key, count);
      else next.delete(key);
      return next;
    });
    change(1);
    try {
      return await action();
    } finally {
      change(-1);
    }
  }, []);
  return { pending: (key: string) => running.has(key), run };
}
