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
 * Stillingen. Spillere med lige mange point deler pladsen (1, 2, 2, 4) og står i
 * alfabetisk orden, så rækkefølgen ikke skifter, fra man ser den til næste gang.
 * `userId` er tom, når spilleren ikke har en konto (en ven uden appen eller en slettet spiller).
 * `lastRound` er pointene i den seneste runde med et resultat (null, hvis man sad over).
 *
 * `perGame`: sæt efter point pr. kamp. Det bruges, når turneringen er slut, eller når en er
 * stoppet undervejs: har alle spillet lige meget, er rækkefølgen den samme, og ellers er det
 * det eneste, der er fair. Databasen regner ELO på samme måde. Den, der måtte stoppe, står sidst
 * og kan ikke vinde på en enkelt god kamp.
 *
 * @param {{ id: string, user_id?: string | null, display_name: string, stopped?: boolean | null }[]} participants
 * @param {AmericanoMatch[]} matches
 * @param {number} pointsPerMatch
 * @param {{ perGame?: boolean }} [options]
 * @returns {{ id: string, userId: string, name: string, points: number, played: number, lastRound: number | null, rank: number, stopped: boolean }[]}
 */
export function americanoStandings(participants, matches, pointsPerMatch, { perGame = false } = {}) {
  const done = (matches || [])
    .map((m) => ({ m, score: americanoMatchScore(m, pointsPerMatch) }))
    .filter((x) => x.score);
  const last = done.length ? Math.max(...done.map(({ m }) => Number(m.round_number))) : null;
  const rows = new Map((participants || []).map((p) => [p.id, {
    id: p.id, userId: p.user_id ? String(p.user_id) : '', name: p.display_name, points: 0, played: 0, lastRound: null, rank: 0, stopped: p.stopped === true,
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
  // Uden en eneste kamp står man sidst. Der ganges over kors, så 28/3 og 56/6 er præcis lige gode.
  const ahead = (a, b) => Number(a.stopped) - Number(b.stopped) || (perGame
    ? Number(b.played > 0) - Number(a.played > 0) || b.points * a.played - a.points * b.played
    : b.points - a.points);
  const sorted = [...rows.values()].sort((a, b) => ahead(a, b) || String(a.name).localeCompare(String(b.name), 'da'));
  sorted.forEach((row, i) => {
    row.rank = i > 0 && ahead(sorted[i - 1], row) === 0 ? sorted[i - 1].rank : i + 1;
  });
  return sorted;
}

/** Vinderen, eller vinderne, når flere står lige. @param {ReturnType<typeof americanoStandings>} rows */
export const americanoWinners = (rows) => rows.filter((row) => row.rank === 1 && row.points > 0 && !row.stopped);

/** Har alle spillet lige mange kampe? @param {{ played: number }[]} rows */
export const sameGames = (rows) => rows.every((row) => row.played === rows[0].played);

/** "9,3" @param {{ points: number, played: number }} row */
export const pointsPerGameText = ({ points, played }) => (played ? points / played : 0).toFixed(1).replace('.', ',');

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
