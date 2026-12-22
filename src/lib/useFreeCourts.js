import { useCallback, useEffect, useState } from 'react';
import { fetchFreeCourts } from './freeCourts';

/** Hent ledige baner for by og dag. `slug` null = vent. */
export function useFreeCourts(slug, dateYmd) {
  const [state, setState] = useState({ data: null, loading: true, failed: false });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!slug || !dateYmd) return undefined;
    const ac = new AbortController();
    setState({ data: null, loading: true, failed: false });
    fetchFreeCourts(slug, dateYmd, { signal: ac.signal })
      .then((data) => { if (!ac.signal.aborted) setState({ data, loading: false, failed: false }); })
      .catch((e) => {
        if (ac.signal.aborted || e?.name === 'AbortError') return;
        console.warn('useFreeCourts:', e?.message || e);
        setState({ data: null, loading: false, failed: true });
      });
    return () => ac.abort();
  }, [slug, dateYmd, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
