import { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { emitNotificationsSync } from './notificationDismissStorage';
import { saveNotificationsRead, unreadNewsIds } from './notificationNews';

const NONE = new Set();

/**
 * Markerer nyhederne som læst, når listen er åben. Prikken bliver stående, til man lukker, så man
 * kan se, hvad der var nyt.
 *
 * @param {{ userId?: string, open: boolean, rows: Array<{ id: string, type?: string, read?: boolean }>, onSeen: (ids: string[]) => void }} props
 * @returns {Set<string>} id'erne, der var nye, da listen blev åbnet
 */
export function useSeenNews({ userId, open, rows, onSeen }) {
  const [fresh, setFresh] = useState(NONE);
  const sentRef = useRef(new Set());
  const onSeenRef = useRef(onSeen);
  useEffect(() => { onSeenRef.current = onSeen; }, [onSeen]);

  useEffect(() => {
    if (!open) {
      sentRef.current = new Set();
      setFresh(NONE);
      return;
    }
    // Hver besked sendes kun én gang pr. åbning, også hvis det ikke kunne gemmes.
    const ids = unreadNewsIds(rows).filter((id) => !sentRef.current.has(id));
    if (!userId || !ids.length) return;
    ids.forEach((id) => sentRef.current.add(id));
    setFresh((prev) => new Set([...prev, ...ids]));
    void saveNotificationsRead(supabase, userId, ids).then((saved) => {
      if (!saved) return;
      onSeenRef.current(ids);
      emitNotificationsSync();
    });
  }, [open, rows, userId]);

  return fresh;
}
