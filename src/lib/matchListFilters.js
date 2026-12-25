import { matchPassesKampeListFilter } from './kampeListFilterCore.js';
import { isMatchOver, mayStillPlay } from './matchLifecycle.js';

export function getMatchStatus(match) {
  return (match?.status ?? 'open').toString().toLowerCase();
}

export function buildMatchSearchIndex(matches = [], matchPlayers = {}) {
  const index = {};
  for (const match of matches) {
    const players = matchPlayers[match.id] || [];
    const playerNames = players.map((player) => (player.user_name || '').toLowerCase()).join(' ');
    const courtName = (match.court_name || '').toLowerCase();
    const description = (match.description || '').toLowerCase();
    const range = (match.level_range || '').toLowerCase();
    index[String(match.id)] = `${playerNames} ${courtName} ${description} ${range}`;
  }
  return index;
}

function matchesSearch(match, searchIndex, searchQuery) {
  const query = searchQuery.trim().toLowerCase();
  if (!query) return true;
  return (searchIndex[String(match.id)] || '').includes(query);
}

/** "2026-12-17 19:00" til sortering; kampe uden dato til sidst. */
function matchWhenKey(match) {
  const date = String(match?.date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const time = String(match?.time || '').slice(0, 5);
  return `${date} ${/^\d{2}:\d{2}$/.test(time) ? time : '99:99'}`;
}

export function compareMatchWhen(a, b) {
  const ka = matchWhenKey(a);
  const kb = matchWhenKey(b);
  if (ka && kb) return ka < kb ? -1 : ka > kb ? 1 : 0;
  if (ka) return -1;
  if (kb) return 1;
  return 0;
}

export function buildKampeMatchLists({
  matches = [],
  matchPlayers = {},
  matchResults = {},
  joinedMatchIds = new Set(),
  isMine = false,
  currentUserId,
  searchQuery = '',
  listFilter = null,
  profilesById = {},
  userLevel = null,
  courtFacilitiesById = {},
  completedSortMs = () => 0,
  now = Date.now(),
} = {}) {
  const currentUserKey = String(currentUserId);
  const joinedIds = joinedMatchIds instanceof Set ? joinedMatchIds : new Set(joinedMatchIds || []);
  const searchIndex = buildMatchSearchIndex(matches, matchPlayers);

  // En fuld kamp, hvor tiden er gået, venter på et resultat, også selvom ingen trykkede
  // "Start kamp" (ejeren 22. dec. 2026). Den hører sammen med kampe i gang, og kun hos dem,
  // der er med.
  const awaitsResult = (match) => {
    const status = getMatchStatus(match);
    if (status !== 'open' && status !== 'full') return false;
    return (matchPlayers[match.id] || []).length >= (Number(match.max_players) || 4) && isMatchOver(match, now);
  };

  const openMatches = matches
    .filter((match) => {
      const status = getMatchStatus(match);
      if (status !== 'open' && status !== 'full') return false;
      if (awaitsResult(match)) return false;
      // En kamp, hvor tiden er gået, kan man ikke melde sig til. Er den din, står den under
      // "Mine kampe" (ejeren 22. dec. 2026).
      if (!isMine && isMatchOver(match, now)) return false;
      if ((matchPlayers[match.id] || []).length === 0) return false;
      // Mine kampe: både dem, du har oprettet, og dem du har meldt dig til (ejeren 16. dec.
      // 2026; før stod kun dine egne, så kampe du var med i manglede).
      if (isMine && String(match.creator_id) !== currentUserKey && !joinedIds.has(String(match.id))) return false;
      // Mine kampe viser alle dine kampe: søgning og filtre gælder kun "Alle kampe" (Filter er
      // skjult under Mine kampe, så et glemt filter ikke gemmer dine egne kampe).
      if (!isMine && !matchesSearch(match, searchIndex, searchQuery)) return false;
      if (!isMine && !matchPassesKampeListFilter(match, listFilter, { profilesById, userLevel, courtFacilitiesById })) return false;
      return true;
    })
    // Tidligste kamp først (dato og tid), som man forventer i en kalender. Før stod de
    // efter, hvornår de blev oprettet, så datoerne hoppede (ejeren 16. dec. 2026).
    .sort((a, b) => {
      const byWhen = compareMatchWhen(a, b);
      if (byWhen !== 0) return byWhen;
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });

  const activeMatches = matches.filter((match) => {
    if (awaitsResult(match)) return joinedIds.has(String(match.id));
    if (getMatchStatus(match) !== 'in_progress') return false;
    if (isMine && !joinedIds.has(String(match.id))) return false;
    // Den mangler bare et resultat. Det er kun noget for dem, der er med.
    if (!joinedIds.has(String(match.id)) && isMatchOver(match, now) && !mayStillPlay(match, now)) return false;
    if (!isMine && !matchesSearch(match, searchIndex, searchQuery)) return false;
    if (!isMine && !matchPassesKampeListFilter(match, listFilter, { profilesById, userLevel, courtFacilitiesById })) return false;
    return true;
  });

  const completedMatches = matches
    .filter((match) => {
      if (getMatchStatus(match) !== 'completed') return false;
      if (isMine && !joinedIds.has(String(match.id))) return false;
      if (!isMine && !matchesSearch(match, searchIndex, searchQuery)) return false;
      if (!isMine && !matchPassesKampeListFilter(match, listFilter, { profilesById, userLevel, courtFacilitiesById })) return false;
      return true;
    })
    .sort((a, b) => completedSortMs(b, matchResults) - completedSortMs(a, matchResults));

  return {
    openMatches,
    activeMatches,
    completedMatches,
  };
}
