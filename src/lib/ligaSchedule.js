/**
 * Liga-kampsystemer: alle mod alle, Swiss og knockout. Selve kampene lægges af databasen
 * (supabase/sql/liga_og_2v2_gaar_ikke_i_staa.sql), så en ny runde kommer, uden at nogen har appen åben.
 */
import { countLabel } from './danishCount.js';
import { computeStandings, knockoutRanking } from './ligaStandings.js';

export const LIGA_MATCH_SYSTEMS = Object.freeze(['round_robin', 'swiss', 'knockout']);

/** @param {{ match_system?: string|null }} league */
export function resolveLigaMatchSystem(league) {
  const raw = String(league?.match_system || '').toLowerCase().trim();
  if (raw === 'round_robin' || raw === 'swiss' || raw === 'knockout') return raw;
  // Ældre ligaer uden felt brugte Swiss-parring.
  return 'swiss';
}

export function swissTotalRounds(teamCount) {
  const n = Math.max(2, Number(teamCount) || 2);
  // Med 3 hold sidder ét over hver gang, så der skal 3 runder til, før alle har mødt hinanden.
  return Math.min(n === 3 ? 3 : n - 1, Math.max(3, Math.ceil(Math.log2(n)) + 1));
}

export function knockoutTotalRounds(teamCount) {
  const n = Math.max(2, Number(teamCount) || 2);
  return Math.ceil(Math.log2(n));
}

/**
 * Hvor mange divisioner ligaen har. Med få hold kan der blive færre end planlagt, så efter starten
 * tælles de, holdene er lagt i.
 */
export function leagueDivisionCount(league, teams) {
  if (league?.status === 'registration' || !teams?.length) return Number(league?.num_divisions) || 1;
  return Math.max(1, ...teams.map((t) => Number(t.division) || 1));
}

/** Stillingen med ligaens egne point. I knockout tæller det i stedet, hvor langt holdet er nået. */
export function leagueRanking(league, teams, matches) {
  if (resolveLigaMatchSystem(league) === 'knockout') return knockoutRanking(teams, matches);
  return computeStandings(teams, matches, {
    pointsWin: league?.points_win,
    pointsDraw: league?.points_draw,
    pointsLoss: league?.points_loss,
  });
}

/**
 * Holdets plads. Er ligaen delt i divisioner, er det pladsen i holdets egen division.
 * @returns {{ rank: number, of: number } | null}
 */
export function leagueTeamRank(league, ranking, teamId) {
  const rows = ranking || [];
  const me = rows.find((t) => t.id === teamId);
  if (!me) return null;
  const divisionOf = (t) => Number(t.division) || 1;
  const group = leagueDivisionCount(league, rows) > 1 ? rows.filter((t) => divisionOf(t) === divisionOf(me)) : rows;
  return { rank: group.indexOf(me) + 1, of: group.length };
}

/**
 * Hvor mange runder ligaen har. Er den ikke startet, regnes der med, at alle pladser bliver
 * fyldt (`upTo`): med færre hold bliver der færre runder. null, når der ingen grænse er for hold.
 * @returns {{ rounds: number, upTo: boolean } | null}
 */
export function plannedLigaRounds(league) {
  const fixed = Number(league?.total_rounds) || 0;
  if (fixed > 0) return { rounds: fixed, upTo: false };
  const teams = Math.ceil((Number(league?.max_teams) || 0) / Math.max(1, Number(league?.num_divisions) || 1));
  if (teams < 2) return null;
  const system = resolveLigaMatchSystem(league);
  const rounds = system === 'knockout'
    ? knockoutTotalRounds(teams)
    : system === 'swiss'
      ? swissTotalRounds(teams)
      : teams % 2 === 0 ? teams - 1 : teams;
  return { rounds, upTo: true };
}

/** "7 runder" eller "Op til 7 runder", når ligaen ikke er startet. Tom, når man ikke kan vide det. */
export function ligaRoundsLabel(league) {
  const planned = plannedLigaRounds(league);
  if (!planned) return '';
  return `${planned.upTo ? 'Op til ' : ''}${countLabel(planned.rounds, 'runde', 'runder')}`;
}
