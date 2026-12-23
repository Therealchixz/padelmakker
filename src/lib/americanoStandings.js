/**
 * Point og stilling i Americano/Mexicano. Hver kamp spilles til et fast antal point
 * (16, 24 eller 32), som holdene deler. Spilleren får alle de point, holdet vandt.
 */

/** @typedef {{ id: string, round_number: number, court_index: number, team_a_p1: string, team_a_p2: string, team_b_p1: string, team_b_p2: string, team_a_score: number | null, team_b_score: number | null, results_locked?: boolean | null }} AmericanoMatch */

/** Hvor mange point en kamp spilles til. */
export function americanoPointsPerMatch(tournament) {
  const n = Number(tournament?.points_per_match);
  return n === 24 || n === 32 ? n : 16;
}

/**
 * Kampens resultat som [hold A, hold B], eller null når den ikke er spillet.
 * Uafgjort (fx 12-12) er tilladt.
 * @param {AmericanoMatch} match
 * @returns {[number, number] | null}
 */
export function americanoMatchScore(match, pointsPerMatch) {
  const a = match?.team_a_score;
  const b = match?.team_b_score;
  if (a == null || b == null) return null;
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a + b !== pointsPerMatch) return null;
  return [a, b];
}

/** Er resultatet gemt? Opretteren kan have låst en kamp op igen (results_locked = false). */
export function isAmericanoMatchDone(match) {
  return match?.team_a_score != null && match?.team_b_score != null && match.results_locked !== false;
}

/** Den runde, der spilles nu: den første med en kamp uden resultat. Null når alt er spillet. */
export function currentAmericanoRound(matches) {
  const open = (matches || []).filter((m) => !isAmericanoMatchDone(m)).map((m) => Number(m.round_number));
  return open.length ? Math.min(...open) : null;
}

/**
 * Det andet holds point, når det ene er skrevet ("14" af 24 giver 10). Null når tallet ikke
 * kan bruges.
 */
export function otherTeamPoints(raw, pointsPerMatch) {
  const text = String(raw ?? '').trim();
  if (!/^\d{1,2}$/.test(text)) return null;
  const n = Number(text);
  return n <= pointsPerMatch ? pointsPerMatch - n : null;
}

/**
 * Stillingen. Spillere med lige mange point deler pladsen (1, 2, 2, 4) og står i
 * alfabetisk orden, så rækkefølgen ikke skifter, fra man ser den til næste gang.
 * `lastRound` er pointene i den seneste runde med et resultat (null, hvis man sad over).
 *
 * @param {{ id: string, user_id: string, display_name: string }[]} participants
 * @param {AmericanoMatch[]} matches
 * @returns {{ id: string, userId: string, name: string, points: number, played: number, lastRound: number | null, rank: number }[]}
 */
export function americanoStandings(participants, matches, pointsPerMatch) {
  const done = (matches || [])
    .map((m) => ({ m, score: americanoMatchScore(m, pointsPerMatch) }))
    .filter((x) => x.score);
  const last = done.length ? Math.max(...done.map(({ m }) => Number(m.round_number))) : null;
  const rows = new Map((participants || []).map((p) => [p.id, {
    id: p.id, userId: String(p.user_id), name: p.display_name, points: 0, played: 0, lastRound: null, rank: 0,
  }]));
  for (const { m, score } of done) {
    [[m.team_a_p1, score[0]], [m.team_a_p2, score[0]], [m.team_b_p1, score[1]], [m.team_b_p2, score[1]]].forEach(([id, points]) => {
      const row = rows.get(id);
      if (!row) return;
      row.points += points;
      row.played += 1;
      if (Number(m.round_number) === last) row.lastRound = (row.lastRound ?? 0) + points;
    });
  }
  const sorted = [...rows.values()].sort((a, b) => b.points - a.points || String(a.name).localeCompare(String(b.name), 'da'));
  sorted.forEach((row, i) => {
    row.rank = i > 0 && sorted[i - 1].points === row.points ? sorted[i - 1].rank : i + 1;
  });
  return sorted;
}

/** Kampene samlet efter runde, og efter bane inden for runden. */
export function americanoRounds(matches) {
  const byRound = new Map();
  for (const m of matches || []) {
    const round = Number(m.round_number);
    byRound.set(round, [...(byRound.get(round) || []), m]);
  }
  return [...byRound.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([round, list]) => ({ round, matches: list.sort((a, b) => a.court_index - b.court_index) }));
}
