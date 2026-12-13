import { useEffect, useState } from "react";
import { errorMessage } from "@/lib/api/errors";

export function useEditLoad<T extends { id: number }>(
  id: number | null,
  load: (id: number) => Promise<{ data: T }>,
  apply: (record: T) => void,
) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ id: number; attempt: number; error: string | null }>();
  useEffect(() => {
    if (id === null) return;
    let active = true;
    const populate = async () => {
      try {
        if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Invalid record ID");
        const { data } = await load(id);
        if (!active) return;
        if (Number(data?.id) !== id) throw new Error("Could not load the record");
        apply(data);
        setResult({ id, attempt, error: null });
      } catch (error) {
        if (active) setResult({ id, attempt, error: errorMessage(error) });
      }
    };
    void populate();
    return () => { active = false; };
  }, [id, load, apply, attempt]);

  const current = result && Object.is(result.id, id) && result.attempt === attempt ? result : undefined;
  return {
    ready: id === null || current?.error === null,
    loading: id !== null && !current,
    error: current?.error ?? null,
    retry: () => setAttempt((value) => value + 1),
  };
}
