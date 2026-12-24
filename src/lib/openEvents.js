/**
 * Åbne turneringer og ligaer til "Alle" på Kampe (ejeren 22. dec. 2026): de står i samme
 * liste som 2v2-kampene, så man ikke skal kigge under tre faner for at se, hvad der er.
 * Hentningen står øverst; filtrene er rene funktioner, så de kan testes.
 */
import { isWaitingPlayer } from './americanoPlayers.js';
import { leagueRegionLabel } from './appRegions.js';
import {
  kampeLevelFilterRangeFromUser,
  normalizeKampeListFilter,
  profileAreaMatchesKampeRegionFilter,
  tournamentPassesKampeRegionFilter,
} from './kampeListFilterCore.js';

export const EMPTY_OPEN_EVENTS = { tournaments: [], leagues: [] };

const freeSeats = (max, taken) => (Number(max) > 0 ? Math.max(0, Number(max) - taken) : null);

/**
 * Samler rå rækker til det, listen viser. Private turneringer vises kun for opretteren og
 * dem, der er med.
 *
 * @param {{ tournaments?: any[], participants?: any[], leagues?: any[], teams?: any[], profilesById?: Record<string, any>, courts?: any[] }} raw
 * @param {string} userId
 */
export function buildOpenEvents({ tournaments = [], participants = [], leagues = [], teams = [], profilesById = {}, courts = [] }, userId) {
  const me = String(userId || '');
  const area = (id) => String(profilesById[String(id)]?.area || '');
  const courtNameById = new Map(courts.map((c) => [String(c.id), String(c.name || '').trim()]));

  const partsByTournament = new Map();
  for (const p of [...participants].sort((a, b) => String(a.joined_at || '').localeCompare(String(b.joined_at || '')))) {
    const key = String(p.tournament_id);
    const profile = profilesById[String(p.user_id)];
    if (!partsByTournament.has(key)) partsByTournament.set(key, []);
    partsByTournament.get(key).push({
      user_id: p.user_id ? String(p.user_id) : '',
      display_name: String(profile?.full_name || profile?.name || p.display_name || 'Spiller').trim() || 'Spiller',
      avatar: profile?.avatar || null,
      is_guest: p.is_guest === true,
      accepted: p.accepted !== false,
    });
  }

  const teamsByLeague = new Map();
  for (const t of teams) {
    const key = String(t.league_id);
    if (!teamsByLeague.has(key)) teamsByLeague.set(key, []);
    teamsByLeague.get(key).push(t);
  }

  return {
    tournaments: tournaments
      .map((tournament) => {
        const people = partsByTournament.get(String(tournament.id)) || [];
        return {
          tournament,
          participants: people,
          joined: people.some((p) => p.user_id === me),
          // Opretteren har sat dig på, og du har ikke svaret endnu.
          asked: people.some((p) => p.user_id === me && isWaitingPlayer(p)),
          left: freeSeats(tournament.player_slots, people.length),
          courtName: courtNameById.get(String(tournament.court_id)) || String(tournament.court_name || '').trim() || 'Bane ikke valgt',
          creatorArea: area(tournament.creator_id),
        };
      })
      .filter((x) => x.tournament.is_public !== false || x.joined || String(x.tournament.creator_id) === me),
    leagues: leagues.map((league) => {
      const own = teamsByLeague.get(String(league.id)) || [];
      const maxTeams = Number(league.max_teams) || null;
      return {
        league,
        regionLabel: leagueRegionLabel(league, area(league.created_by)),
        regCount: own.length,
        maxTeams,
        // Den, der er spurgt som makker, er først med, når holdet er sagt ja til (status ready).
        joined: own.some((t) => String(t.player1_id) === me || (String(t.player2_id) === me && t.status === 'ready')),
        left: freeSeats(maxTeams, own.length),
      };
    }),
  };
}

/**
 * Samme filtre og søgning som 2v2-listen. En liga har hverken bane eller niveau, så den
 * vises ikke, når man har valgt faciliteter eller booket bane.
 */
export function filterOpenEvents(events, { listFilter, searchQuery = '', userLevel = null, courtFacilitiesById = {} } = {}) {
  const f = normalizeKampeListFilter(listFilter);
  const q = String(searchQuery || '').trim().toLowerCase();
  const { min, max } = f.eloBandId ? kampeLevelFilterRangeFromUser(f.eloBandId, userLevel ?? 3) : { min: null, max: null };

  const tournaments = (events?.tournaments || []).filter((x) => {
    const t = x.tournament;
    if (!tournamentPassesKampeRegionFilter(t, f.regionId, x.creatorArea, x.courtName)) return false;
    if (min != null && max != null && t.level_min != null && t.level_max != null
      && !(Number(t.level_min) <= max && min <= Number(t.level_max))) return false;
    if (f.onlyOpen && x.left === 0) return false;
    if (f.onlyBooked && !t.court_id && !String(t.court_name || '').trim()) return false;
    if (f.facilities.length > 0) {
      const has = new Set((courtFacilitiesById[String(t.court_id)] || []).map(String));
      if (!f.facilities.every((key) => has.has(key))) return false;
    }
    if (!q) return true;
    return [t.name, x.courtName, ...x.participants.map((p) => p.display_name)]
      .some((text) => String(text || '').toLowerCase().includes(q));
  });

  const leagues = (events?.leagues || []).filter((x) => {
    if (f.onlyBooked || f.facilities.length > 0) return false;
    if (f.onlyOpen && x.left === 0) return false;
    if (f.regionId && !profileAreaMatchesKampeRegionFilter(x.regionLabel, f.regionId)) return false;
    if (!q) return true;
    return [x.league.name, x.league.description].some((text) => String(text || '').toLowerCase().includes(q));
  });

  return { tournaments, leagues };
}
