import { supabase } from './supabase';

/**
 * "Skriver…" i chatten. Modtagelse og afsendelse skal bruge den samme kanal: der kan kun være
 * én med samme navn. Før åbnede afsendelsen "sin egen", fik den første tilbage og ventede på et
 * svar, der aldrig kom, så ingen så nogensinde prikkerne (fundet 22. dec. 2026).
 */
const RESEND_MS = 1500;
/** Lukkes og åbnes samtalen hurtigt igen, genbruges kanalen, for en kanal på vej væk kan ikke bruges. */
const CLOSE_DELAY_MS = 3000;

/** @type {Map<string, { channel: any, ready: boolean, sentAt: number, userId: string, onTyping: any, closeTimer: any }>} */
const open = new Map();

const dmChannelName = (a, b) => `dm-typing:${[String(a), String(b)].sort().join(':')}`;
const teamChannelName = (teamId) => `liga-team-typing:${teamId}`;

function openChannel(name) {
  const entry = { channel: null, ready: false, sentAt: 0, userId: '', onTyping: null, closeTimer: 0 };
  entry.channel = supabase
    .channel(name, { config: { broadcast: { self: false } } })
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      if (!payload?.userId || String(payload.userId) === entry.userId) return;
      entry.onTyping?.(payload);
    });
  entry.channel.subscribe((status) => {
    entry.ready = status === 'SUBSCRIBED';
  });
  open.set(name, entry);
  return entry;
}

function subscribeTyping(name, userId, onTyping) {
  const entry = open.get(name) || openChannel(name);
  clearTimeout(entry.closeTimer);
  entry.userId = String(userId);
  entry.onTyping = onTyping;

  return () => {
    if (entry.onTyping !== onTyping) return;
    entry.onTyping = null;
    entry.closeTimer = setTimeout(() => {
      open.delete(name);
      supabase.removeChannel(entry.channel);
    }, CLOSE_DELAY_MS);
  };
}

function broadcastTyping(name, userId, now = Date.now()) {
  const entry = open.get(name);
  // Ét signal hvert halvandet sekund er nok; prikkerne bliver stående lidt længere end det.
  if (!entry?.ready || now - entry.sentAt < RESEND_MS) return;
  entry.sentAt = now;
  void entry.channel.send({ type: 'broadcast', event: 'typing', payload: { userId, at: now } });
}

export function subscribeDmTyping(userId, otherUserId, onTyping) {
  if (!userId || !otherUserId || typeof onTyping !== 'function') return () => {};
  return subscribeTyping(dmChannelName(userId, otherUserId), userId, onTyping);
}

export function broadcastDmTyping(userId, otherUserId) {
  if (!userId || !otherUserId) return;
  broadcastTyping(dmChannelName(userId, otherUserId), userId);
}

export function subscribeTeamTyping(teamId, userId, onTyping) {
  if (!teamId || !userId || typeof onTyping !== 'function') return () => {};
  return subscribeTyping(teamChannelName(teamId), userId, onTyping);
}

export function broadcastTeamTyping(teamId, userId) {
  if (!teamId || !userId) return;
  broadcastTyping(teamChannelName(teamId), userId);
}
