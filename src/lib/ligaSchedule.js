/**
 * Liga-kampsystemer: round robin, Swiss og knockout.
 * Swiss-parring lever i ligaStandings.generatePairings — wrapper her.
 */
import { countLabel } from './danishCount.js';
import { computeStandings, generatePairings, groupByDivision, knockoutRanking } from './ligaStandings.js';

export const LIGA_MATCH_SYSTEMS = Object.freeze(['round_robin', 'swiss', 'knockout']);

/** @param {{ match_system?: string|null }} league */
export function resolveLigaMatchSystem(league) {
  const raw = String(league?.match_system || '').toLowerCase().trim();
  if (raw === 'round_robin' || raw === 'swiss' || raw === 'knockout') return raw;
  // Ældre ligaer uden felt brugte Swiss-parring.
  return 'swiss';
}

/** Alias — samme Swiss-algoritme som historisk generatePairings. */
export function generateSwissPairings(standings, allMatches) {
  return generatePairings(standings, allMatches);
}

export function swissTotalRounds(teamCount) {
  const n = Math.max(2, Number(teamCount) || 2);
  return Math.min(n - 1, Math.max(3, Math.ceil(Math.log2(n)) + 1));
}

export function knockoutTotalRounds(teamCount) {
  const n = Math.max(2, Number(teamCount) || 2);
  return Math.ceil(Math.log2(n));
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
  const group = Number(league?.num_divisions) > 1 ? rows.filter((t) => divisionOf(t) === divisionOf(me)) : rows;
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

export function nextPowerOfTwo(n) {
  let p = 1;
  const target = Math.max(1, Number(n) || 1);
  while (p < target) p *= 2;
  return p;
}

/**
 * Circle-method alle-mod-alle.
 * Lige n → n-1 runder; ulige n → n runder (én bye pr. runde).
 * @param {string[]} teamIds
 * @returns {{ rounds: Array<Array<{ team1_id: string, team2_id: string|null }>>, totalRounds: number }}
 */
export function generateRoundRobinRounds(teamIds) {
  const ids = [...new Set((teamIds || []).filter(Boolean))];
  if (ids.length < 2) {
    return { rounds: [], totalRounds: 0 };
  }

  let arr = [...ids];
  const odd = arr.length % 2 === 1;
  if (odd) arr.push(null);

  const n = arr.length;
  const half = n / 2;
  const totalRounds = n - 1;
  const rounds = [];

  for (let r = 0; r < totalRounds; r += 1) {
    const pairs = [];
    for (let i = 0; i < half; i += 1) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      if (a && b) pairs.push({ team1_id: a, team2_id: b });
      else if (a || b) pairs.push({ team1_id: a || b, team2_id: null });
    }
    rounds.push(pairs);
    // Roter alle undtagen første position.
    arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
  }

  return { rounds, totalRounds };
}

/**
 * Pladserne i et knockout-skema, så de stærkeste først kan mødes til sidst.
 * 8 hold → [1, 8, 4, 5, 2, 7, 3, 6]: nr. 1 og 2 kan tidligst mødes i finalen.
 * @param {number} bracketSize potens af 2
 */
export function knockoutSeedOrder(bracketSize) {
  let order = [1];
  while (order.length < bracketSize) {
    const sum = order.length * 2 + 1;
    order = order.flatMap((seed) => [seed, sum - seed]);
  }
  return order;
}

/**
 * Knockout runde 1: seedet rækkefølge (stærkest først), byes til top seeds.
 * Kampene står i skema-rækkefølge: vinderne af kamp 1 og 2 mødes i næste runde osv.
 * @param {string[]} seededTeamIds
 */
export function generateKnockoutRound1(seededTeamIds) {
  const seeds = [...(seededTeamIds || [])].filter(Boolean);
  if (seeds.length < 2) return [];

  const order = knockoutSeedOrder(nextPowerOfTwo(seeds.length));
  const pairs = [];
  for (let i = 0; i < order.length; i += 2) {
    pairs.push({ team1_id: seeds[order[i] - 1], team2_id: seeds[order[i + 1] - 1] || null });
  }
  return pairs;
}

/**
 * Næste knockout-runde: par tilstødende vindere i den rækkefølge kampene stod.
 * @param {Array<{ winner_id?: string|null, team1_id?: string, team2_id?: string|null }>} prevRoundMatches
 */
export function generateKnockoutNextRound(prevRoundMatches) {
  const rows = Array.isArray(prevRoundMatches) ? prevRoundMatches : [];
  const winners = rows.map((m) => m?.winner_id).filter(Boolean);
  if (winners.length < 2) return [];

  const pairs = [];
  for (let i = 0; i < winners.length; i += 2) {
    if (i + 1 < winners.length) {
      pairs.push({ team1_id: winners[i], team2_id: winners[i + 1] });
    } else {
      pairs.push({ team1_id: winners[i], team2_id: null });
    }
  }
  return pairs;
}

function pairingToMatchRow(leagueId, roundNumber, pairing) {
  const hasOpponent = Boolean(pairing.team2_id);
  return {
    league_id: leagueId,
    round_number: roundNumber,
    team1_id: pairing.team1_id,
    team2_id: pairing.team2_id || null,
    status: hasOpponent ? 'pending' : 'reported',
    winner_id: hasOpponent ? null : pairing.team1_id,
  };
}

/**
 * Rækker, der indsættes samlet, får samme tidspunkt i databasen, og så går
 * skemaets rækkefølge tabt. Derfor ét millisekund mellem hver.
 */
function withBracketOrder(rows, now = Date.now()) {
  return rows.map((row, i) => ({ ...row, created_at: new Date(now + i).toISOString() }));
}

function teamsSortedByElo(teams) {
  return [...(teams || [])].sort(
    (a, b) => (Number(b.elo_combined) || 0) - (Number(a.elo_combined) || 0),
  );
}

/**
 * @param {{ league: object, teamsByDivision: Array<[number, object[]]> }} args
 * @returns {{ rows: object[], totalRounds: number }}
 */
export function buildInitialLeagueMatches({ league, teamsByDivision }) {
  const leagueId = league?.id;
  const system = resolveLigaMatchSystem(league);
  const groups = Array.isArray(teamsByDivision) && teamsByDivision.length
    ? teamsByDivision
    : [[1, []]];

  const rows = [];
  let totalRounds = 0;

  for (const [, divTeams] of groups) {
    const teams = Array.isArray(divTeams) ? divTeams : [];
    if (teams.length < 2) continue;

    if (system === 'round_robin') {
      const { rounds, totalRounds: rrRounds } = generateRoundRobinRounds(teams.map((t) => t.id));
      totalRounds = Math.max(totalRounds, rrRounds);
      rounds.forEach((pairings, idx) => {
        const rn = idx + 1;
        for (const p of pairings) rows.push(pairingToMatchRow(leagueId, rn, p));
      });
      continue;
    }

    if (system === 'knockout') {
      const seeded = teamsSortedByElo(teams).map((t) => t.id);
      const pairings = generateKnockoutRound1(seeded);
      totalRounds = Math.max(totalRounds, knockoutTotalRounds(teams.length));
      for (const p of pairings) rows.push(pairingToMatchRow(leagueId, 1, p));
      continue;
    }

    // swiss
    const standings = computeStandings(teams, []);
    const pairings = generateSwissPairings(standings, []);
    totalRounds = Math.max(totalRounds, swissTotalRounds(teams.length));
    for (const p of pairings) rows.push(pairingToMatchRow(leagueId, 1, p));
  }

  return {
    rows: system === 'knockout' ? withBracketOrder(rows) : rows,
    totalRounds: Math.max(1, totalRounds),
  };
}

/**
 * @param {{
 *   league: object,
 *   teamsByDivision: Array<[number, object[]]>,
 *   allMatches: object[],
 * }} args
 * @returns {{ rows?: object[], advanceOnly?: boolean, done?: boolean, reason?: string }}
 */
export function buildNextLeagueRound({ league, teamsByDivision, allMatches }) {
  const leagueId = league?.id;
  const system = resolveLigaMatchSystem(league);
  const currentRound = Number(league?.current_round) || 1;
  const nextRound = currentRound + 1;
  const matches = Array.isArray(allMatches) ? allMatches : [];
  const groups = Array.isArray(teamsByDivision) && teamsByDivision.length
    ? teamsByDivision
    : [[1, []]];

  const totalRounds = Number(league?.total_rounds) || 0;
  if (totalRounds && currentRound >= totalRounds) {
    return { done: true, reason: 'all_rounds_played' };
  }

  if (system === 'round_robin') {
    const existingNext = matches.filter((m) => Number(m.round_number) === nextRound);
    if (existingNext.length > 0) {
      return { advanceOnly: true, rows: [] };
    }
    return { done: true, reason: 'schedule_exhausted' };
  }

  if (system === 'knockout') {
    const rows = [];
    let anyReal = false;
    let champions = 0;

    for (const [, divTeams] of groups) {
      const teamIds = new Set((divTeams || []).map((t) => t.id));
      // Bevar bracket-rækkefølge (insert/created_at) — ikke team-id alfabetisk.
      const prev = matches
        .filter((m) => Number(m.round_number) === currentRound)
        .filter((m) => teamIds.has(m.team1_id) || (m.team2_id && teamIds.has(m.team2_id)))
        .slice()
        .sort((a, b) => {
          const ta = a.created_at ? Date.parse(a.created_at) : NaN;
          const tb = b.created_at ? Date.parse(b.created_at) : NaN;
          if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) return ta - tb;
          return String(a.id || '').localeCompare(String(b.id || ''));
        });

      const winners = prev.map((m) => m.winner_id).filter(Boolean);
      if (winners.length <= 1) {
        if (winners.length === 1) champions += 1;
        continue;
      }

      const pairings = generateKnockoutNextRound(prev);
      for (const p of pairings) {
        if (p.team2_id) anyReal = true;
        rows.push(pairingToMatchRow(leagueId, nextRound, p));
      }
    }

    if (!rows.length) {
      return { done: true, reason: champions > 0 ? 'champion' : 'no_pairings' };
    }
    if (!anyReal && rows.every((r) => !r.team2_id)) {
      return { done: true, reason: 'champion' };
    }
    return { rows: withBracketOrder(rows) };
  }

  // swiss
  const rows = [];
  let anyReal = false;
  for (const [, divTeams] of groups) {
    const teams = Array.isArray(divTeams) ? divTeams : [];
    if (teams.length < 2) continue;
    const divTeamIds = new Set(teams.map((t) => t.id));
    const divMatches = matches.filter(
      (m) => divTeamIds.has(m.team1_id) || (m.team2_id && divTeamIds.has(m.team2_id)),
    );
    const standings = computeStandings(teams, divMatches);
    const pairings = generateSwissPairings(standings, divMatches);
    for (const p of pairings) {
      if (p.team2_id) anyReal = true;
      rows.push(pairingToMatchRow(leagueId, nextRound, p));
    }
  }

  if (!anyReal) {
    return { done: true, reason: 'no_pairings' };
  }
  return { rows };
}

/**
 * Hjælper: bygg division-grupper fra teams med division-felt.
 * @param {object[]} teams
 * @param {number} numDivisions
 */
export function divisionGroupsFromTeams(teams, numDivisions = 1) {
  const list = Array.isArray(teams) ? teams : [];
  const numDiv = Math.min(Math.max(1, Number(numDivisions) || 1), Math.max(1, list.length));
  if (numDiv > 1) return groupByDivision(list);
  return [[1, list]];
}
