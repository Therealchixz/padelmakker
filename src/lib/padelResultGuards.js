import { padelOutcome } from './padelSetRules.js';

/** En 2v2-kamp. Den må ende uafgjort, og det sidste sæt må være stoppet undervejs (ejeren 25. dec. 2026). */
export function validateSubmittedPadelResult(result) {
  const sets = Array.isArray(result?.sets)
    ? result.sets.filter((s) => Number(s?.gamesTeam1) > 0 || Number(s?.gamesTeam2) > 0)
    : [];
  if (result?.completed !== true) return { ok: false, reason: 'Resultatet er ikke markeret som færdigt.' };

  const outcome = padelOutcome(sets);
  if (outcome.error) return { ok: false, reason: outcome.error };
  if (outcome.winner !== result.winner) return { ok: false, reason: 'Den valgte vinder matcher ikke sættene.' };
  return { ok: true, team1Sets: outcome.team1Sets, team2Sets: outcome.team2Sets };
}

export function validateMatchRosterForElo(players, getTeam = (player) => Number(player?.team)) {
  // Gæster har ingen konto, men fylder en plads (kampen tæller så ikke i ELO).
  const roster = Array.isArray(players) ? players.filter((p) => p?.user_id != null || p?.is_guest === true) : [];
  const ids = roster.filter((p) => p.user_id != null).map((p) => String(p.user_id));
  if (ids.length !== new Set(ids).size) {
    return { ok: false, reason: 'Samme spiller ligger på kampen mere end én gang. Resultatet er ikke gemt.' };
  }

  const team1 = roster.filter((p) => Number(getTeam(p)) === 1);
  const team2 = roster.filter((p) => Number(getTeam(p)) === 2);
  if (team1.length !== 2 || team2.length !== 2) {
    return { ok: false, reason: 'Der skal være 2 spillere på hvert hold, før resultatet kan gemmes. Mangler I én, kan I sætte en gæst på.' };
  }

  return { ok: true, team1, team2 };
}
