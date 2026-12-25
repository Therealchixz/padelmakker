import { supabase } from './supabase';
import { normalizeNotificationRecipientIds } from './notificationRecipients';

export { normalizeNotificationRecipientIds } from './notificationRecipients';

const BATCH_RPC = 'create_notifications_for_users';
const SINGLE_RPC = 'create_notification_for_user';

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
 * Skriv en besked til en spiller. Databasen sender den selv videre til telefonen
 * (push_outbox og dispatch-push), så den når frem, selv om man lukker appen lige efter.
 * Returnerer fejl-objekt hvis RPC fejler (så UI kan vise toast).
 */
export async function createNotification(userId, type, title, body, matchId = null, options = {}) {
  try {
    const rpcError = await insertNotificationRpc(userId, type, title, body, matchId, options);
    if (rpcError) console.warn('Notification RPC fejl:', rpcError.message || rpcError);
    return rpcError;
  } catch (e) {
    console.warn('Notification RPC fejl:', e);
    return e;
  }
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
      // Kaldet skal ogsaa naa frem, hvis brugeren navigerer videre.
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
      // En tavs catch her betoed at en blokeret eller
      // afbrudt afsendelse forsvandt sporloest. Mailen er "nice to have", saa den
      // blokerer stadig ikke noget - men den skal kunne ses i konsollen.
      .catch((e) => {
        console.warn(`[email] send-discovery-email kunne ikke kaldes: ${e?.message || e}`);
      });
  } catch (e) {
    console.warn(`[email] send-discovery-email fejlede foer afsendelse: ${e?.message || e}`);
  }
}

/**
 * Samme besked til flere (ét batch-RPC når tilgængeligt).
 * Returnerer første fejl eller null ved succes.
 */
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

  const batch = await insertNotificationsBatchRpc(ids, type, title, body, matchId, options);
  if (batch.error && !isBatchRpcUnavailable(batch.error)) {
    // Databasen har sagt nej (fx pausen paa 30 min.). Et forsoeg pr. person ville
    // bare faa samme svar og bruge af graensen for antal beskeder.
    console.warn('Batch notification RPC fejl:', batch.error.message || batch.error);
    return batch.error;
  }
  if (!batch.error) {
    return batch.inserted === 0 ? new Error('Ingen notifikationer oprettet') : null;
  }

  const results = await Promise.allSettled(
    ids.map((id) => insertNotificationRpc(id, type, title, body, matchId, options)),
  );
  const firstErr = results.find(
    (r) => r.status === 'rejected' || (r.status === 'fulfilled' && r.value),
  );
  if (firstErr?.status === 'fulfilled') return firstErr.value;
  return firstErr ? firstErr.reason : null;
}
