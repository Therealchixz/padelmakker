export function isTiebreakScore(scoreText) {
  return !!(scoreText && /7-6|6-7/.test(scoreText));
}

/**
 * Sættene i en gemt liga-score: "6-4, 3-6, 7-6 (TB 7-5)" → [[6, 4], [3, 6], [7, 6]].
 * Point i tiebreak står i parentes og tæller ikke som partier.
 * @returns {number[][]}
 */
export function parseLeagueSets(scoreText) {
  const plain = String(scoreText || '').replace(/\([^)]*\)/g, ' ');
  return [...plain.matchAll(/(\d+)\s*[-–]\s*(\d+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
}

const sumSide = (sets, side) => sets.reduce((sum, set) => sum + set[side], 0);
const setsWonBy = (sets, side) => sets.filter((set) => set[side] > set[1 - side]).length;

/**
 * Scoren set fra det hold, der står til venstre. Den gemte score er skrevet af det hold, der
 * meldte resultatet ind, med deres egne tal først, så den skal vendes, når det var det andet hold.
 * @param {string | null | undefined} scoreText
 * @param {boolean} leftWon vandt holdet til venstre?
 * @returns {{ sets: number[][], won: [number, number] }}
 */
export function leagueScoreFrom(scoreText, leftWon) {
  const sets = parseLeagueSets(scoreText);
  const won = [setsWonBy(sets, 0), setsWonBy(sets, 1)];
  if (!isScoreTurned(sets, leftWon)) return { sets, won: [won[0], won[1]] };
  return { sets: sets.map(([a, b]) => [b, a]), won: [won[1], won[0]] };
}

/** Står scoren skrevet fra det andet holds side end det til venstre? */
function isScoreTurned(sets, leftWon) {
  const won = [setsWonBy(sets, 0), setsWonBy(sets, 1)];
  const firstWon = won[0] === won[1] ? sumSide(sets, 0) >= sumSide(sets, 1) : won[0] > won[1];
  return firstWon !== Boolean(leftWon);
}

/**
 * En gemt ligakamp som udgangspunkt for "Indtast resultat", set fra hold 1, med tiebreak-point.
 * @returns {{ team1: string, team2: string, sets: object[], winner: 'team1' | 'team2' | null, completed: boolean }}
 */
export function leagueMatchToPadelResult(match, team1 = 'Hold 1', team2 = 'Hold 2') {
  const oneWon = Boolean(match?.winner_id) && match.winner_id === match.team1_id;
  const turned = isScoreTurned(parseLeagueSets(match?.score_text), oneWon);
  const pattern = /(\d+)\s*[-–]\s*(\d+)(?:\s*\(TB\s*(\d+)\s*[-–]\s*(\d+)\))?/g;
  const sets = [...String(match?.score_text || '').matchAll(pattern)].slice(0, 3).map((m, i) => {
    const [a, b, tbA, tbB] = m.slice(1, 5).map((n) => (n === undefined ? undefined : Number(n)));
    // Vinduet viser et sæt med tiebreak som 6-6 plus tiebreak-point (som i 2v2).
    const games = tbA !== undefined ? [6, 6] : turned ? [b, a] : [a, b];
    const tiebreak = turned ? [tbB, tbA] : [tbA, tbB];
    return {
      setNumber: i + 1,
      gamesTeam1: games[0],
      gamesTeam2: games[1],
      ...(tbA === undefined ? {} : { tiebreakTeam1: tiebreak[0], tiebreakTeam2: tiebreak[1] }),
    };
  });
  return {
    team1,
    team2,
    sets,
    winner: match?.winner_id ? (oneWon ? 'team1' : 'team2') : null,
    completed: sets.length > 0,
  };
}

/** Forskel i partier over alle sæt, set fra team1. */
export function parseGameDiff(scoreText, winnerId, team1Id) {
  const { sets } = leagueScoreFrom(scoreText, winnerId === team1Id);
  return sumSide(sets, 0) - sumSide(sets, 1);
}

export function computeStandings(teams, matches, opts = {}) {
  const pointsWin = Number.isFinite(opts.pointsWin) ? opts.pointsWin : 3;
  const pointsDraw = Number.isFinite(opts.pointsDraw) ? opts.pointsDraw : 1;
  const pointsLoss = Number.isFinite(opts.pointsLoss) ? opts.pointsLoss : 0;
  const map = {};
  for (const t of teams) map[t.id] = { ...t, points: 0, wins: 0, losses: 0, played: 0, gameDiff: 0 };
  for (const m of matches) {
    if (m.status !== 'reported' || !m.winner_id) continue;
    const winner = map[m.winner_id];
    const loserId = m.winner_id === m.team1_id ? m.team2_id : m.team1_id;
    const loser = loserId ? map[loserId] : null;
    const tb = isTiebreakScore(m.score_text);
    const diffT1 = parseGameDiff(m.score_text, m.winner_id, m.team1_id);
    if (winner) {
      winner.wins++;
      winner.points += pointsWin;
      winner.played++;
      winner.gameDiff += m.winner_id === m.team1_id ? diffT1 : -diffT1;
    }
    if (loser) {
      loser.losses++;
      loser.points += tb ? pointsDraw : pointsLoss;
      loser.played++;
      loser.gameDiff += loserId === m.team1_id ? diffT1 : -diffT1;
    }
  }
  return Object.values(map).sort((a, b) =>
    b.points !== a.points ? b.points - a.points :
    b.gameDiff !== a.gameDiff ? b.gameDiff - a.gameDiff :
    b.wins !== a.wins ? b.wins - a.wins :
    b.elo_combined - a.elo_combined
  );
}

/**
 * Knockout har ingen point: de hold, der stadig er med, står øverst, og resten står efter,
 * hvor langt de nåede. `out` er sand, når holdet har tabt.
 */
export function knockoutRanking(teams, matches) {
  const lostIn = new Map();
  for (const m of matches || []) {
    if (m.status !== 'reported' || !m.winner_id || !m.team2_id) continue;
    lostIn.set(m.winner_id === m.team1_id ? m.team2_id : m.team1_id, Number(m.round_number) || 0);
  }
  return computeStandings(teams, matches)
    .map((t) => ({ ...t, out: lostIn.has(t.id) }))
    .sort((a, b) => (lostIn.get(b.id) ?? Infinity) - (lostIn.get(a.id) ?? Infinity) || 0);
}

const pairKey = (a, b) => [a, b].sort().join('|');

/** Usynlig modstander ved ulige antal: den, der får den, sidder over. */
const BYE = '__bye__';

/**
 * Finder par til alle hold uden omkampe: hvert hold får den nærmeste mulige
 * modstander i stillingen. Går et valg i hårdknude, prøves det næste.
 * @param {(pairs: string[][]) => boolean} [accept] siger nej til en ellers mulig runde
 * @returns {string[][] | null}
 */
function pairAllWithoutRematch(ids, played, budget, accept = () => true, chosen = []) {
  if (ids.length === 0) return accept(chosen) ? chosen : null;
  const [first, ...rest] = ids;
  for (let i = 0; i < rest.length; i += 1) {
    if (budget.steps <= 0) return null;
    budget.steps -= 1;
    if (played.has(pairKey(first, rest[i]))) continue;
    const pairs = pairAllWithoutRematch(
      rest.filter((_, k) => k !== i),
      played,
      budget,
      accept,
      [...chosen, [first, rest[i]]],
    );
    if (pairs) return pairs;
  }
  return null;
}

/**
 * Swiss-parring: nærmeste modstander uden omkamp. Ved ulige antal sidder netop ét
 * hold over: så lavt placeret som muligt, og ikke det samme to gange.
 */
export function generatePairings(standings, allMatches) {
  const played = new Set(
    allMatches
      .filter((m) => m.team1_id && m.team2_id)
      .map((m) => pairKey(m.team1_id, m.team2_id))
  );
  const ids = standings.map((t) => t.id);
  const slots = ids.length % 2 === 1 ? [...ids, BYE] : ids;
  const playedOrBye = new Set([
    ...played,
    ...allMatches.filter((m) => m.team1_id && !m.team2_id).map((m) => pairKey(m.team1_id, BYE)),
  ]);
  // Helst en runde, der ikke spærrer for den næste (med 6 hold kan det ellers ske).
  const leavesNextRound = (pairs) => Boolean(pairAllWithoutRematch(
    slots,
    new Set([...playedOrBye, ...pairs.map(([a, b]) => pairKey(a, b))]),
    { steps: 500 },
  ));
  const round = pairAllWithoutRematch(slots, playedOrBye, { steps: 2000 }, leavesNextRound)
    || pairAllWithoutRematch(slots, playedOrBye, { steps: 5000 })
    || pairAllWithoutRematch(slots, played, { steps: 5000 });
  if (round) return round.map(([a, b]) => ({ team1_id: a, team2_id: b === BYE ? null : b }));

  // Alle har mødt hinanden på kryds og tværs: så mange nye kampe som muligt.
  const pairings = [];
  const used = new Set();
  for (let i = 0; i < standings.length; i++) {
    if (used.has(standings[i].id)) continue;
    const t1 = standings[i];
    let paired = false;
    for (let j = i + 1; j < standings.length; j++) {
      if (used.has(standings[j].id)) continue;
      const t2 = standings[j];
      if (played.has(pairKey(t1.id, t2.id))) continue;
      pairings.push({ team1_id: t1.id, team2_id: t2.id });
      used.add(t1.id);
      used.add(t2.id);
      paired = true;
      break;
    }
    if (!paired && !used.has(t1.id)) {
      pairings.push({ team1_id: t1.id, team2_id: null });
      used.add(t1.id);
    }
  }
  return pairings;
}

/** Eksplicit alias — samme algoritme som generatePairings. */
export function generateSwissPairings(standings, allMatches) {
  return generatePairings(standings, allMatches);
}

export function validatePadelScore(score) {
  const s = score.trim();
  if (!s) return 'Angiv scoren før du indberetter resultatet.';
  const m = s.match(/^(\d+)-(\d+)$/);
  if (!m) return 'Scoren skal skrives som X-Y, f.eks. 6-4';
  const a = parseInt(m[1], 10);
  const b = parseInt(m[2], 10);
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  if ((hi === 6 && lo <= 4) || (hi === 7 && (lo === 5 || lo === 6))) return null;
  return 'Ugyldig padel-score. Gyldige resultater: 6-0 → 6-4, 7-5 eller 7-6';
}

/**
 * Inddel hold i divisioner efter niveau (elo_combined). Division 1 = højeste
 * niveau. Grupperne gøres så jævnstore som muligt.
 * @returns {Map<string, number>} teamId → division (1-baseret)
 */
export function assignDivisionsByElo(teams, numDivisions) {
  const n = teams.length;
  const divs = Math.max(1, Math.min(numDivisions || 1, n));
  const sorted = [...teams].sort((a, b) => (b.elo_combined || 0) - (a.elo_combined || 0));
  const base = Math.floor(n / divs);
  const rem = n % divs;
  const map = new Map();
  let idx = 0;
  for (let d = 1; d <= divs; d++) {
    const size = base + (d <= rem ? 1 : 0);
    for (let k = 0; k < size; k++) {
      if (idx < sorted.length) map.set(sorted[idx].id, d);
      idx++;
    }
  }
  return map;
}

/** Grupperer hold/standings-rækker efter deres division-felt (default 1). */
export function groupByDivision(teamsOrStandings) {
  const groups = new Map();
  for (const t of teamsOrStandings) {
    const d = Number(t.division) || 1;
    if (!groups.has(d)) groups.set(d, []);
    groups.get(d).push(t);
  }
  return [...groups.entries()].sort((a, b) => a[0] - b[0]); // [[1, rows], [2, rows], ...]
}
