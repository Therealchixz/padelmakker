/** Filtre på Admin → Brugere og de samme tal på Oversigt, så de altid passer sammen. */

const DAY_MS = 24 * 60 * 60 * 1000;
export const ADMIN_RECENT_DAYS = 30;

export const ADMIN_USER_FILTERS = [
  { id: 'all', label: 'Alle' },
  { id: 'new', label: 'Nye' },
  { id: 'active', label: 'Aktive' },
  { id: 'never_played', label: 'Aldrig spillet' },
  { id: 'banned', label: 'Udelukket' },
];

function within(value, days, nowMs) {
  const t = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(t) && t >= nowMs - days * DAY_MS;
}

/**
 * @param {Array<object>} users
 * @param {string} filter et id fra ADMIN_USER_FILTERS
 * @param {Set<string> | null} playedIds spillere med mindst én spillet kamp. null = ikke hentet endnu
 */
export function filterAdminUsers(users, filter, playedIds, nowMs = Date.now()) {
  const list = users || [];
  if (filter === 'new') return list.filter((u) => within(u.created_at, ADMIN_RECENT_DAYS, nowMs));
  if (filter === 'active') return list.filter((u) => within(u.last_active_at, ADMIN_RECENT_DAYS, nowMs));
  // Kendes de spillede ikke, må ingen få mærket "aldrig spillet".
  if (filter === 'never_played') return playedIds ? list.filter((u) => !playedIds.has(String(u.id))) : [];
  if (filter === 'banned') return list.filter((u) => Boolean(u.is_banned));
  return list;
}

/** Antal pr. filter. "Aldrig spillet" er null, når vi ikke ved, hvem der har spillet. */
export function countAdminUsers(users, playedIds, nowMs = Date.now()) {
  const count = (id) => filterAdminUsers(users, id, playedIds, nowMs).length;
  return {
    all: (users || []).length,
    new: count('new'),
    new7: (users || []).filter((u) => within(u.created_at, 7, nowMs)).length,
    active: count('active'),
    never_played: playedIds ? count('never_played') : null,
    banned: count('banned'),
  };
}
