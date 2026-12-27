import {
  MESSAGE_CACHE_BY_THREAD,
  MESSAGE_CACHE_TTL_MS,
  setMessageThreadCache,
} from './chatCacheUtils.js';
import { mergeFetched } from './chatOutbox.js';
import { writeScreenValue } from './screenCache.js';

/** @type {Map<string, object>} */
const PARTNER_CACHE = new Map();
/** @type {Map<string, Promise<unknown>>} */
const inflight = new Map();

export function playerChatSearch(playerId) {
  return `med=${encodeURIComponent(String(playerId || ''))}`;
}

export function playerChatPath(playerId) {
  return `/dashboard/beskeder?${playerChatSearch(playerId)}`;
}

export function playerChatState(player) {
  if (!player?.id) return undefined;
  const snapshot = snapshotChatPartner(player);
  PARTNER_CACHE.set(snapshot.id, snapshot);
  return { chatPartner: snapshot };
}

function snapshotChatPartner(player) {
  return {
    id: String(player.id),
    full_name: player.full_name || player.name || '',
    name: player.name || player.full_name || '',
    avatar: player.avatar || null,
    elo_rating: player.elo_rating ?? null,
    level: player.level ?? null,
    last_active_at: player.last_active_at ?? null,
  };
}

export function getCachedChatPartner(playerId) {
  return PARTNER_CACHE.get(String(playerId || '')) || null;
}

export function rememberChatPartner(player) {
  if (!player?.id) return;
  const snapshot = snapshotChatPartner(player);
  PARTNER_CACHE.set(snapshot.id, snapshot);
}

export function prefetchBeskedTabChunk() {
  void import('../dashboard/BeskedTab');
}

/** Hent en samtale til lageret. Er den hentet for nylig (`maxAgeMs`), hentes den ikke igen. */
export function prefetchDmThread(userId, otherId, { maxAgeMs = MESSAGE_CACHE_TTL_MS } = {}) {
  const uid = String(userId || '');
  const oid = String(otherId || '');
  if (!uid || !oid || uid === oid) return Promise.resolve(null);
  const key = `${uid}:${oid}`;
  const cached = MESSAGE_CACHE_BY_THREAD.get(key);
  if (cached?.ok && Date.now() - cached.at < maxAgeMs) {
    return Promise.resolve(cached.messages);
  }
  if (inflight.has(key)) return inflight.get(key);

  const promise = import('./chatUtils.js')
    .then(({ fetchMessages, fetchChatPartnerProfile }) =>
      Promise.all([
        fetchMessages(uid, oid),
        fetchChatPartnerProfile(oid).catch(() => null),
      ]),
    )
    .then(([fetched, partner]) => {
      // Det, der er skrevet eller kommet ind, mens vi hentede, må ikke forsvinde.
      const messages = mergeFetched(MESSAGE_CACHE_BY_THREAD.get(key)?.messages || [], fetched);
      setMessageThreadCache(key, messages);
      if (partner) rememberChatPartner(partner);
      inflight.delete(key);
      return messages;
    })
    .catch((err) => {
      inflight.delete(key);
      throw err;
    });

  inflight.set(key, promise);
  return promise;
}

/** Påbegyndte beskeder, én for hver samtale (nøglen er `<mit id>:<den andens id>`). */
export const chatDraftsKey = (userId) => `besked-kladder:${userId}`;

/**
 * Skriv en besked klar i samtalen, før den åbnes. Har man allerede skrevet noget selv, bliver det
 * stående, og spørgsmålet kommer under. `ready` er de færdige spørgsmål: de erstatter hinanden.
 */
export function prepareChatMessage(userId, otherId, text, ready = []) {
  const thread = `${userId}:${otherId}`;
  writeScreenValue(chatDraftsKey(userId), (drafts) => {
    const written = String(drafts[thread] || '').trim();
    return { ...drafts, [thread]: written && !ready.includes(written) ? `${written}\n${text}` : text };
  }, {});
}

export function openPlayerChat(navigate, player) {
  if (!player?.id || typeof navigate !== 'function') return;
  // Aabnes chatten fra spillerkortet, erstatter vi kortets tilbage-skridt.
  const replace = typeof window !== 'undefined' && Boolean(window.history.state?.pmOverlay);
  navigate(playerChatPath(player.id), { state: playerChatState(player), ...(replace ? { replace: true } : {}) });
}
