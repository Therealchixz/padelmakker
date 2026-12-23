export function toFiniteNumber(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function hasPlayedSet(g1, g2) {
  return g1 != null && g2 != null && (g1 > 0 || g2 > 0);
}

export function formatSetScore(gamesTeam1, gamesTeam2, tiebreakTeam1, tiebreakTeam2) {
  const g1 = toFiniteNumber(gamesTeam1);
  const g2 = toFiniteNumber(gamesTeam2);
  if (!hasPlayedSet(g1, g2)) return null;

  const base = `${g1}-${g2}`;
  const tb1 = toFiniteNumber(tiebreakTeam1);
  const tb2 = toFiniteNumber(tiebreakTeam2);

  if (tb1 != null && tb2 != null) {
    return `${base} (TB ${tb1}-${tb2})`;
  }

  return base;
}

export function formatSubmittedPadelScore(sets) {
  const parts = (sets || [])
    .map((set) => formatSetScore(
      set?.gamesTeam1,
      set?.gamesTeam2,
      set?.tiebreakTeam1,
      set?.tiebreakTeam2,
    ))
    .filter(Boolean);

  return parts.join(', ') || '—';
}

export function formatMatchResultScore(result) {
  const parts = [1, 2, 3]
    .map((setNumber) => formatSetScore(
      result?.[`set${setNumber}_team1`],
      result?.[`set${setNumber}_team2`],
      result?.[`set${setNumber}_tb1`],
      result?.[`set${setNumber}_tb2`],
    ))
    .filter(Boolean);

  return parts.join(', ') || result?.score_display || '—';
}

/** Sættene fra et gemt resultat: [{ team1, team2, tb1, tb2 }] (kun dem, der er spillet). */
export function setsFromMatchResult(result) {
  return [1, 2, 3]
    .map((n) => ({
      team1: toFiniteNumber(result?.[`set${n}_team1`]),
      team2: toFiniteNumber(result?.[`set${n}_team2`]),
      tb1: toFiniteNumber(result?.[`set${n}_tb1`]),
      tb2: toFiniteNumber(result?.[`set${n}_tb2`]),
    }))
    .filter((s) => hasPlayedSet(s.team1, s.team2));
}

/** Samme form ud fra det, man lige har tastet ind (PadelMatchResultInput). */
export function setsFromSubmitted(sets) {
  return (sets || [])
    .map((s) => ({
      team1: toFiniteNumber(s?.gamesTeam1),
      team2: toFiniteNumber(s?.gamesTeam2),
      tb1: toFiniteNumber(s?.tiebreakTeam1),
      tb2: toFiniteNumber(s?.tiebreakTeam2),
    }))
    .filter((s) => hasPlayedSet(s.team1, s.team2));
}
