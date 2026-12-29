import { useEffect, useMemo, useState } from 'react';
import { fetchMakkerePlayerProfiles } from './profileQueries.js';
import { isScreenLoaded, markScreenLoaded, useScreenState } from './screenCache.js';
import { fetchDmHiddenUserIds } from './userModeration.js';

/**
 * Spillerne bag "Makkere nær dig" og "Invitér spillere nær dig". Listen er den samme som på
 * Find makker (samme hukommelse), så den kun hentes én gang. Er en af jer blokeret af den
 * anden, foreslås I ikke for hinanden.
 */
export function useNearbyPlayers(userId) {
  const cacheKey = `makkere:${userId}`;
  const [players, setPlayers] = useScreenState(`${cacheKey}:players`, []);
  const [hidden, setHidden] = useScreenState(`${cacheKey}:hidden`, null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    fetchDmHiddenUserIds(userId)
      .then((ids) => setHidden(ids))
      .catch(() => setHidden(new Set()));
    if (!isScreenLoaded(cacheKey)) {
      fetchMakkerePlayerProfiles()
        .then((rows) => {
          markScreenLoaded(cacheKey);
          setPlayers((rows || []).filter((p) => p.id !== userId));
        })
        .catch((e) => {
          console.warn('spillere nær dig:', e?.message || e);
          if (!cancelled) setFailed(true);
        });
    }
    return () => { cancelled = true; };
  }, [userId, cacheKey, setPlayers, setHidden]);

  const visible = useMemo(
    () => (hidden ? players.filter((p) => !hidden.has(String(p.id))) : []),
    [players, hidden],
  );
  return { players: visible, loading: !failed && (!hidden || !isScreenLoaded(cacheKey)), failed };
}
