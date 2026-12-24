import { supabase } from './supabase';
import { resolveNotificationPushPolicy, isImportantPushType } from './notificationPolicy';
import { isPushChannelEnabled, pushLevelAllows } from './notificationPreferences';
import { normalizeNotificationRecipientIds } from './notificationRecipients';
import { deliverPush, pushResult } from './pushDelivery';

export { normalizeNotificationRecipientIds } from './notificationRecipients';

const BATCH_RPC = 'create_notifications_for_users';
const SINGLE_RPC = 'create_notification_for_user';

const prefsCache = new Map();

/** Ryd cache når bruger ændrer push-kanaler i klokken (ellers stale prefs ved send-push). */
export function invalidateNotificationPrefsCache(userId) {
  const key = String(userId || '');
  if (key) prefsCache.delete(key);
}

async function loadNotificationPrefsForUser(userId) {
  const key = String(userId || '');
  if (!key) return null;
  if (prefsCache.has(key)) return prefsCache.get(key);
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('notification_prefs')
      .eq('id', key)
      .maybeSingle();
    if (error) return null;
    const prefs = data?.notification_prefs ?? null;
    prefsCache.set(key, prefs);
    return prefs;
  } catch {
    return null;
  }
}

async function sendPushNotification(userId, type, title, body, matchId, options = {}) {
  const pushPolicy = resolveNotificationPushPolicy(type, options?.pushPolicy);
  if (!pushPolicy.sendPush) return pushResult(false, 'skipped', 'politik sender ikke push');
  if (options.notificationPrefs != null) {
    // Master-niveau (Alle / Kun det vigtige / Fra) gælder før kanal-til/fra.
    if (!pushLevelAllows(options.notificationPrefs, isImportantPushType(type))) {
      return pushResult(false, 'skipped', 'brugerens push-niveau');
    }
    if (!isPushChannelEnabled(options.notificationPrefs, pushPolicy.channel)) {
      return pushResult(false, 'skipped', `kanal "${pushPolicy.channel}" slaaet fra`);
    }
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  if (!supabaseUrl) return pushResult(false, 'not_configured', 'VITE_SUPABASE_URL mangler');
  if (!import.meta.env.VITE_VAPID_PUBLIC_KEY) {
    return pushResult(false, 'not_configured', 'VITE_VAPID_PUBLIC_KEY mangler');
  }

  let session = null;
  try {
    ({ data: { session } } = await supabase.auth.getSession());
  } catch (e) {
    return pushResult(false, 'no_session', e?.message || String(e));
  }
  if (!session?.access_token) return pushResult(false, 'no_session');

  const udfald = await deliverPush({
    url: `${supabaseUrl}/functions/v1/send-push`,
    accessToken: session.access_token,
    payload: {
      targetUserId: userId,
      title,
      body,
      matchId,
      entityType: options.entityType || null,
      entityId: options.entityId || null,
      type: pushPolicy.type,
      channel: pushPolicy.channel,
      level: pushPolicy.level,
      silent: pushPolicy.silent,
      urgency: pushPolicy.urgency,
      cooldownSeconds: pushPolicy.cooldownSeconds,
      aggregate: pushPolicy.aggregate,
      renotify: pushPolicy.renotify,
    },
  });

  // Tidligere blev en fejl her kastet vaek med `.catch(() => {})`. Konsekvensen var
  // at appen meldte "sendt", uanset om kaldet var blokeret eller doede med siden.
  if (!udfald.ok && udfald.reason !== 'skipped') {
    console.warn(`[push] send-push: ${udfald.reason}${udfald.detail ? ` - ${udfald.detail}` : ''}`);
  }
  return udfald;
}

/** Altid send entity-args (null når ingen) — ellers vælger Postgres forkert overload af create_notification_for_user. */
function entityRpcArgs(options = {}) {
  const entityType = options.entityType ? String(options.entityType) : null;
  const entityId = options.entityId ? String(options.entityId) : null;
  return {
    p_entity_type: entityType,
    p_entity_id: entityId,
  };
}

async function insertNotificationRpc(userId, type, title, body, matchId, options = {}) {
  const { error } = await supabase.rpc(SINGLE_RPC, {
    p_user_id: userId,
    p_type: type,
    p_title: title,
    p_body: body,
    p_match_id: matchId,
    ...entityRpcArgs(options),
  });
  return error || null;
}

async function insertNotificationsBatchRpc(userIds, type, title, body, matchId, options = {}) {
  const { data, error } = await supabase.rpc(BATCH_RPC, {
    p_user_ids: userIds,
    p_type: type,
    p_title: title,
    p_body: body,
    p_match_id: matchId,
    ...entityRpcArgs(options),
  });
  if (error) return { error, inserted: 0 };
  return { error: null, inserted: Number(data) || 0 };
}

function isBatchRpcUnavailable(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    msg.includes('could not find the function')
    || msg.includes('does not exist')
    || msg.includes('schema cache')
  );
}

/**
 * Opret in-app notifikation + send browser push hvis brugeren har tilmeldt sig.
 * Returnerer fejl-objekt hvis RPC fejler (så UI kan vise toast).
 */
export async function createNotification(userId, type, title, body, matchId = null, options = {}) {
  let rpcError = null;

  try {
    rpcError = await insertNotificationRpc(userId, type, title, body, matchId, options);
    if (rpcError) {
      console.warn('Notification RPC fejl:', rpcError.message || rpcError);
    }
  } catch (e) {
    console.warn('Notification RPC fejl:', e);
    rpcError = e;
  }

  if (rpcError) return rpcError;

  const prefs = options.notificationPrefs ?? await loadNotificationPrefsForUser(userId);
  const push = await sendPushNotification(userId, type, title, body, matchId, {
    ...options,
    notificationPrefs: prefs,
  });
  // Opt-in: kaldere der vil vide om push'en faktisk gik af sted, kan spoerge.
  // Returvaerdien holdes uaendret, saa eksisterende kaldere ikke paavirkes.
  if (typeof options.onPushResult === 'function') {
    try {
      options.onPushResult(push);
    } catch {
      /* en fejl i callbacken maa ikke vaelte notifikationen */
    }
  }
  return rpcError;
}

/**
 * Opret notifikationer til flere brugere (ét batch-RPC når tilgængeligt).
 * Returnerer første fejl eller null ved succes.
 */
/** Send kun browser-push (in-app notifikationer forventes allerede oprettet). */
export async function sendPushNotificationsForUsers(
  userIds,
  type,
  title,
  body,
  matchId = null,
  options = {},
) {
  const ids = normalizeNotificationRecipientIds(userIds);
  if (ids.length === 0) return;
  await Promise.allSettled(
    ids.map((id) => sendPushNotification(id, type, title, body, matchId, options)),
  );
}

/**
 * leave_match og kick_player_from_match skriver selv deres beskeder i databasen og giver dem
 * tilbage. Her sendes de samme til telefonen. Serveren (send-push) siger kun ja, når beskeden
 * faktisk ligger der, for den, der lige er gået, er ikke længere med i kampen.
 *
 * @param {Array<{ user_id: string, type: string, title: string, body: string, match_id?: string, entity_type?: string, entity_id?: string }> | null | undefined} notices
 * @param {string | null} [matchId] Bruges, når beskederne ikke selv siger, hvilken kamp de handler om.
 */
export async function sendMatchNoticePushes(notices, matchId = null) {
  await Promise.allSettled((Array.isArray(notices) ? notices : []).map((n) => (
    sendPushNotificationsForUsers([n.user_id], n.type, n.title, n.body, n.match_id || matchId, {
      entityType: n.entity_type || null,
      entityId: n.entity_id || null,
    })
  )));
}

/**
 * Valgfri discovery-e-mail (makker/kamp-match) via edge function.
 * Kun sendes hvis modtager har slået e-mail til — filtreres server-side.
 */
export async function sendDiscoveryEmailsForUsers(
  userIds,
  type,
  title,
  body,
  matchId = null,
  options = {},
) {
  const ids = normalizeNotificationRecipientIds(userIds);
  if (ids.length === 0) return;
  if (type !== 'makker_suggestion' && type !== 'match_watch_match') return;

  try {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    if (!supabaseUrl) return;

    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return;

    fetch(`${supabaseUrl}/functions/v1/send-discovery-email`, {
      method: 'POST',
      // Som push: kaldet skal ogsaa naa frem, hvis brugeren navigerer videre.
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        targetUserIds: ids,
        type,
        title,
        body,
        matchId,
        entityType: options.entityType || null,
        entityId: options.entityId || null,
      }),
    })
      .then(async (res) => {
        if (res.ok) return;
        let details = '';
        try {
          details = await res.text();
        } catch {
          /* ingen krop at laese */
        }
        console.warn(`[email] send-discovery-email svarede ${res.status}${details ? `: ${details}` : ''}`);
      })
      // Samme fejl som push havde: en tavs catch her betoed at en blokeret eller
      // afbrudt afsendelse forsvandt sporloest. Mailen er "nice to have", saa den
      // blokerer stadig ikke noget - men den skal kunne ses i konsollen.
      .catch((e) => {
        console.warn(`[email] send-discovery-email kunne ikke kaldes: ${e?.message || e}`);
      });
  } catch (e) {
    console.warn(`[email] send-discovery-email fejlede foer afsendelse: ${e?.message || e}`);
  }
}

export async function createNotificationsForUsers(
  userIds,
  type,
  title,
  body,
  matchId = null,
  options = {},
) {
  const ids = normalizeNotificationRecipientIds(userIds);
  if (ids.length === 0) return null;

  if (ids.length === 1) {
    return createNotification(ids[0], type, title, body, matchId, options);
  }

  let rpcError = null;
  let inserted = 0;

  const batch = await insertNotificationsBatchRpc(ids, type, title, body, matchId, options);
  if (batch.error && !isBatchRpcUnavailable(batch.error)) {
    // Databasen har sagt nej (fx pausen paa 30 min.). Et forsoeg pr. person ville
    // bare faa samme svar og bruge af graensen for antal beskeder.
    console.warn('Batch notification RPC fejl:', batch.error.message || batch.error);
    return batch.error;
  }
  if (batch.error) {
    const results = await Promise.allSettled(
      ids.map((id) => insertNotificationRpc(id, type, title, body, matchId, options)),
    );
    const firstErr = results.find(
      (r) => r.status === 'rejected' || (r.status === 'fulfilled' && r.value),
    );
    if (firstErr?.status === 'fulfilled' && firstErr.value) rpcError = firstErr.value;
    else if (firstErr?.status === 'rejected') rpcError = firstErr.reason;
    inserted = results.filter((r) => r.status === 'fulfilled' && !r.value).length;
  } else {
    inserted = batch.inserted;
    if (inserted === 0) {
      rpcError = new Error('Ingen notifikationer oprettet');
    }
  }

  if (rpcError) return rpcError;

  await Promise.allSettled(
    ids.map(async (id) => {
      const prefs = options.notificationPrefs ?? await loadNotificationPrefsForUser(id);
      return sendPushNotification(id, type, title, body, matchId, { ...options, notificationPrefs: prefs });
    }),
  );

  return null;
}
