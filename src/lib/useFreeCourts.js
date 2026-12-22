import { useCallback, useEffect, useState } from 'react';
import { fetchFreeCourts } from './freeCourts';

/** Seneste svar pr. by og dag (`data: null` = kunne ikke hentes). Vises straks, når man
    kommer tilbage til siden, mens der hentes nyt, så listen ikke blinker. */
const recent = new Map();
const RECENT_MAX_AGE_MS = 5 * 60 * 1000;

function startState(slug, dateYmd) {
  const hit = recent.get(`${slug}|${dateYmd}`);
  if (!hit || Date.now() - hit.at >= RECENT_MAX_AGE_MS) return { data: null, loading: true, failed: false };
  return { data: hit.data, loading: false, failed: !hit.data };
}

/** Hent ledige baner for by og dag. `slug` null = vent. */
export function useFreeCourts(slug, dateYmd) {
  const [state, setState] = useState(() => startState(slug, dateYmd));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!slug || !dateYmd) return undefined;
    const ac = new AbortController();
    const key = `${slug}|${dateYmd}`;
    const start = startState(slug, dateYmd);
    setState(start);
    const finish = (data) => {
      recent.set(key, { at: Date.now(), data });
      setState({ data, loading: false, failed: !data });
    };
    fetchFreeCourts(slug, dateYmd, { signal: ac.signal })
      .then((data) => { if (!ac.signal.aborted) finish(data); })
      .catch((e) => {
        if (ac.signal.aborted || e?.name === 'AbortError') return;
        console.warn('useFreeCourts:', e?.message || e);
        // Kan der ikke hentes nyt, beholdes det, vi lige har vist (højst 5 minutter gammelt).
        if (!start.data) finish(null);
      });
    return () => ac.abort();
  }, [slug, dateYmd, attempt]);

  const retry = useCallback(() => {
    recent.delete(`${slug}|${dateYmd}`);
    setAttempt((n) => n + 1);
  }, [slug, dateYmd]);
  return { ...state, retry };
}
