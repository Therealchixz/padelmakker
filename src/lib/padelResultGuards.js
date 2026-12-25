import { padelSetError, padelSetWinner } from './padelSetRules.js';

export function validateSubmittedPadelResult(result) {
  const sets = Array.isArray(result?.sets)
    ? result.sets.filter((s) => Number(s?.gamesTeam1) > 0 || Number(s?.gamesTeam2) > 0)
    : [];

  if (result?.completed !== true) return { ok: false, reason: 'Resultatet er ikke markeret som færdigt.' };
  if (result?.winner !== 'team1' && result?.winner !== 'team2') {
    return { ok: false, reason: 'Resultatet skal have en tydelig vinder.' };
  }
  if (sets.length < 1 || sets.length > 3) {
    return { ok: false, reason: 'Resultatet skal indeholde 1 til 3 gyldige sæt.' };
  }

  let team1Sets = 0;
  let team2Sets = 0;
  for (const set of sets) {
    const error = padelSetError(set);
    if (error) return { ok: false, reason: error };
    const winner = padelSetWinner(set);
    if (winner === 'team1') team1Sets += 1;
    if (winner === 'team2') team2Sets += 1;
  }

  const derivedWinner = team1Sets > team2Sets ? 'team1' : team2Sets > team1Sets ? 'team2' : null;
  if (!derivedWinner || derivedWinner !== result.winner) {
    return { ok: false, reason: 'Den valgte vinder matcher ikke sættene.' };
  }

  const winnerSetCount = Math.max(team1Sets, team2Sets);
  if (sets.length === 1) return { ok: true, team1Sets, team2Sets };
  if (sets.length === 2 && winnerSetCount === 2) return { ok: true, team1Sets, team2Sets };
  if (sets.length === 3 && winnerSetCount === 2) return { ok: true, team1Sets, team2Sets };

  return { ok: false, reason: 'Kampen skal afgøres som ét sæt eller bedst af tre sæt.' };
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
