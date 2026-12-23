/**
 * Nyheder i klokken: tilbud om kampe og makkere. Der er intet at svare på, så de er læst, når man
 * har åbnet listen. Alt, der venter på et svar (invitationer, resultater, kamp-chat), er ulæst,
 * til man har åbnet det.
 *
 * Før skulle man trykke på hver enkelt eller "Markér læst". Det gjorde næsten ingen (0 af 81 i
 * december 2026), så tallet på klokken voksede bare, og databasen holdt op med at skrive om nye
 * kampe til dem med 3 ulæste.
 */
export const NEWS_NOTIFICATION_TYPES = Object.freeze([
  'open_matches_weekly',
  'match_watch_match',
  'makker_suggestion',
]);

/** @param {Array<{ id: string, type?: string, read?: boolean }>} rows */
export function unreadNewsIds(rows) {
  return (rows || [])
    .filter((n) => !n.read && NEWS_NOTIFICATION_TYPES.includes(String(n.type || '')))
    .map((n) => n.id);
}

/**
 * Markér beskeder som læst. Giver false, hvis det ikke blev gemt (supabase-js kaster ikke selv).
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {string} userId
 * @param {string[]} ids
 */
export async function saveNotificationsRead(client, userId, ids) {
  if (!userId || !ids?.length) return false;
  try {
    const { error } = await client.from('notifications').update({ read: true }).in('id', ids).eq('user_id', userId);
    if (error) {
      console.warn('notifications mark read:', error.message || error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('notifications mark read:', err?.message || err);
    return false;
  }
}
