import { shortNamesIn } from './matchTeams.js';
import { isSuperTiebreak } from './padelSetRules.js';

export function toFiniteNumber(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function hasPlayedSet(g1, g2) {
  return g1 != null && g2 != null && (g1 > 0 || g2 > 0);
}

/** `setNumber` 3 med mindst 10 point er en super tiebreak og vises med pointene: "10-8". */
export function formatSetScore(gamesTeam1, gamesTeam2, tiebreakTeam1, tiebreakTeam2, setNumber = 0) {
  const g1 = toFiniteNumber(gamesTeam1);
  const g2 = toFiniteNumber(gamesTeam2);
  if (!hasPlayedSet(g1, g2)) return null;

  const base = `${g1}-${g2}`;
  const tb1 = toFiniteNumber(tiebreakTeam1);
  const tb2 = toFiniteNumber(tiebreakTeam2);

  if (isSuperTiebreak(setNumber, tb1, tb2, g1, g2)) return `${tb1}-${tb2}`;
  if (tb1 != null && tb2 != null) {
    return `${base} (TB ${tb1}-${tb2})`;
  }

  return base;
}

export function formatSubmittedPadelScore(sets) {
  const parts = (sets || [])
    .map((set, i) => formatSetScore(
      set?.gamesTeam1,
      set?.gamesTeam2,
      set?.tiebreakTeam1,
      set?.tiebreakTeam2,
      i + 1,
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
      setNumber,
    ))
    .filter(Boolean);

  return parts.join(', ') || result?.score_display || '—';
}

/** Scoren set fra ens eget hold: "4-6, 6-3" for hold 1 er "6-4, 3-6" for hold 2. */
export function scoreSeenFrom(score, team) {
  const text = String(score || '');
  return Number(team) === 2 ? text.replace(/(\d+)-(\d+)/g, '$2-$1') : text;
}

/** Over knappen på kampens side, når resultatet er skrevet, men ikke bekræftet. */
export function pendingResultNote({ result, players, userId, needsMyAnswer = false }) {
  if (!result || result.confirmed) return '';
  const find = (id) => (players || []).find((p) => p?.user_id && String(p.user_id) === String(id));
  const me = find(userId);
  if (!me) return '';
  const mine = String(result.submitted_by) === String(userId);
  const writer = find(result.submitted_by);
  const who = mine ? 'Du' : shortNamesIn(players)(writer) || 'En spiller';
  const score = scoreSeenFrom(formatMatchResultScore(result), me.team);
  return `${who} har skrevet ${score}. ${needsMyAnswer ? 'Passer det?' : 'Modstanderne skal bekræfte det.'}`;
}

/** En super tiebreak vises med pointene som sættets tal: 10 og 8. */
const shownSet = (team1, team2, tb1, tb2, setNumber) => (isSuperTiebreak(setNumber, tb1, tb2, team1, team2)
  ? { team1: tb1, team2: tb2, tb1: null, tb2: null }
  : { team1, team2, tb1, tb2 });

/** Sættene fra et gemt resultat: [{ team1, team2, tb1, tb2 }] (kun dem, der er spillet). */
export function setsFromMatchResult(result) {
  return [1, 2, 3]
    .map((n) => shownSet(
      toFiniteNumber(result?.[`set${n}_team1`]),
      toFiniteNumber(result?.[`set${n}_team2`]),
      toFiniteNumber(result?.[`set${n}_tb1`]),
      toFiniteNumber(result?.[`set${n}_tb2`]),
      n,
    ))
    .filter((s) => hasPlayedSet(s.team1, s.team2));
}

/** Samme form ud fra det, man lige har tastet ind (PadelMatchResultInput). */
export function setsFromSubmitted(sets) {
  return (sets || [])
    .map((s, i) => shownSet(
      toFiniteNumber(s?.gamesTeam1),
      toFiniteNumber(s?.gamesTeam2),
      toFiniteNumber(s?.tiebreakTeam1),
      toFiniteNumber(s?.tiebreakTeam2),
      i + 1,
    ))
    .filter((s) => hasPlayedSet(s.team1, s.team2));
}
