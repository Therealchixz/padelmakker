import { useEffect, useRef } from 'react';
import { supabase } from './supabase';
import { uniqueChannelName } from './realtimeChannel';

const RETRY_MS = [2000, 5000, 15000, 30000];
/** Har telefonen ligget i lommen så længe, kan forbindelsen være væk, uden at vi har fået det at vide. */
const ASLEEP_MS = 5000;

/**
 * Henter igen, når andre ændrer noget: fx et resultat fra bane 2, mens man selv kigger på bane 1.
 * Flere ændringer lige efter hinanden giver én hentning. Ligger appen i baggrunden, hentes der
 * først, når den er fremme igen.
 *
 * Tabellerne SKAL være i databasens `supabase_realtime` (tests/unit/liveTabeller.test.mjs holder
 * øje): er bare én af dem ikke, kommer der ingen ændringer fra nogen af dem.
 *
 * @param {{
 *   name: string,
 *   tables: Array<{ table: string, filter?: string, event?: 'INSERT' | 'UPDATE' | 'DELETE' | '*' }>,
 *   onChange: () => void,
 *   enabled?: boolean,
 *   delayMs?: number,
 *   everyMs?: number,
 * }} args
 *   everyMs: hent også så tit, mens siden er fremme. Til skærme, hvor alle står og venter, hvis
 *   nettet i hallen ikke lader ændringerne komme igennem af sig selv.
 */
export function useLiveRefetch({ name, tables, onChange, enabled = true, delayMs = 800, everyMs = 0 }) {
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  // Tabellerne skrives som en fast liste hos kalderen; teksten er den samme, så længe den er det.
  const tablesKey = JSON.stringify(tables);

  useEffect(() => {
    if (!enabled) return undefined;
    let closed = false;
    let missedWhileHidden = false;
    let hiddenAt = document.visibilityState === 'hidden' ? Date.now() : null;
    let failures = 0;
    let timer = null;
    let retryTimer = null;
    let channel = null;

    const run = () => {
      if (closed) return;
      if (document.visibilityState === 'hidden') {
        missedWhileHidden = true;
        return;
      }
      onChangeRef.current?.();
    };
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(run, delayMs);
    };
    const connect = () => {
      channel = supabase.channel(uniqueChannelName(name));
      for (const t of JSON.parse(tablesKey)) {
        channel.on(
          'postgres_changes',
          { event: t.event || '*', schema: 'public', table: t.table, ...(t.filter ? { filter: t.filter } : {}) },
          schedule,
        );
      }
      channel.subscribe((status) => {
        if (closed) return;
        if (status === 'SUBSCRIBED') {
          // Var forbindelsen væk, kan der være sket noget imens.
          if (failures > 0) schedule();
          failures = 0;
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          const wait = RETRY_MS[Math.min(failures, RETRY_MS.length - 1)];
          failures += 1;
          if (retryTimer) clearTimeout(retryTimer);
          retryTimer = setTimeout(() => {
            if (closed) return;
            const old = channel;
            connect();
            void supabase.removeChannel(old);
          }, wait);
        }
      });
    };
    const onVisible = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      const asleep = hiddenAt != null && Date.now() - hiddenAt > ASLEEP_MS;
      hiddenAt = null;
      if (!asleep && !missedWhileHidden) return;
      missedWhileHidden = false;
      schedule();
    };

    connect();
    const interval = everyMs > 0 ? setInterval(() => {
      if (document.visibilityState !== 'hidden') run();
    }, everyMs) : null;
    document.addEventListener('visibilitychange', onVisible);
    // Var telefonen uden net, kan der være sket noget imens.
    window.addEventListener('online', schedule);
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      if (retryTimer) clearTimeout(retryTimer);
      if (interval) clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', schedule);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [name, tablesKey, enabled, delayMs, everyMs]);
}
