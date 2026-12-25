import { isSuperTiebreak } from './padelSetRules.js';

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

/** Pointene, når tredje sæt var en super tiebreak: "6-4, 3-6, 7-6 (TB 10-8)" → [10, 8]. Ellers null. */
function superTiebreakIn(scoreText) {
  const third = String(scoreText || '').split(',')[2];
  const points = /\(TB\s*(\d+)\s*[-–]\s*(\d+)\)/.exec(third || '')?.slice(1, 3).map(Number);
  return points && isSuperTiebreak(3, points[0], points[1]) ? points : null;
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
  const points = superTiebreakIn(scoreText);
  const shown = points ? [...sets.slice(0, 2), points] : sets;
  if (!isScoreTurned(sets, leftWon)) return { sets: shown, won: [won[0], won[1]] };
  return { sets: shown.map(([a, b]) => [b, a]), won: [won[1], won[0]] };
}

/** Scoren som tekst, set fra det ene hold, med tiebreak-point: "4-6, 6-7 (TB 5-7)". @param {string} scoreText @param {boolean} won */
export function leagueScoreText(scoreText, won) {
  const text = superTiebreakIn(scoreText)
    ? String(scoreText).replace(/[^,]*\(TB\s*([^)]*)\)\s*$/, ' $1')
    : String(scoreText);
  if (!isScoreTurned(parseLeagueSets(scoreText), won)) return text;
  return text.replace(/(\d+)(\s*[-–]\s*)(\d+)/g, '$3$2$1');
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
  const sets = parseLeagueSets(scoreText);
  const diff = sumSide(sets, 0) - sumSide(sets, 1);
  return isScoreTurned(sets, winnerId === team1Id) ? 0 - diff : diff;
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
  // Hold, der har trukket sig, står nederst.
  return Object.values(map).sort((a, b) =>
    Boolean(a.stopped) !== Boolean(b.stopped) ? Number(Boolean(a.stopped)) - Number(Boolean(b.stopped)) :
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
  // Et hold, der trak sig, før det nåede at tabe, står lige efter dem, der stadig er med.
  const reached = (t) => lostIn.get(t.id) ?? (t.stopped ? Number.MAX_SAFE_INTEGER : Infinity);
  return computeStandings(teams, matches)
    .map((t) => ({ ...t, out: lostIn.has(t.id) || Boolean(t.stopped) }))
    .sort((a, b) => reached(b) - reached(a) || 0);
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
