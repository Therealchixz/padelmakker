import { isDecided, liveScoreText, liveSetsOf, nextSetLabel } from './liveSets.js';
import { isMatchOver, mayStillPlay } from './matchLifecycle.js';

/** Ordet på en kamp, der er startet eller skulle være det: null = i gang, ellers spillet uden (bekræftet) resultat. */
export function startedMatchLabel({ match, hasResult = false, joined = false }, now = Date.now()) {
  if (hasResult) return 'Venter på svar';
  if (!isMatchOver(match, now)) return null;
  if (!mayStillPlay(match, now)) return 'Mangler resultat';
  return joined ? 'Spiller I stadig?' : null;
}

/** Banneret øverst i Mine kampe, når ens kamp mangler et resultat. `when`: "i dag", "i går" … */
export function resultBannerTitle({ match, when, team = null }, now = Date.now()) {
  const sets = liveSetsOf(match);
  if (isDecided(sets)) return `Afslut kampen fra ${when}`;
  const score = liveScoreText(match, team);
  if (!isMatchOver(match, now)) return score ? `Det står ${score}. ${nextSetLabel(match)}` : 'Kampen er i gang. Skriv sæt 1';
  if (mayStillPlay(match, now)) return score ? `Spiller I stadig? Det står ${score}` : 'Spiller I stadig? Indtast resultatet';
  return score ? `Afslut kampen fra ${when}` : `Indtast resultatet fra ${when}`;
}

export function getKampeDetailStatusBadge({
  match = null,
  hasResult = false,
  status,
  isClosed,
  left,
  isFull,
  statusLabel,
  winnerTeam,
  joined = false,
  myTeam = null,
}) {
  if (status === 'in_progress') {
    const label = startedMatchLabel({ match, hasResult, joined });
    return label ? { label, tone: 'warm' } : { label: 'LIVE', tone: 'live' };
  }
  if (winnerTeam === 'draw') return { label: 'Uafgjort', tone: 'warm' };
  if (winnerTeam) {
    const viewerTeam = Number(myTeam);
    if (joined && (viewerTeam === 1 || viewerTeam === 2)) {
      if (viewerTeam === winnerTeam) {
        return { label: 'Du vandt', tone: 'green' };
      }
      return { label: 'Du tabte', tone: 'danger' };
    }
    return { label: `Hold ${winnerTeam} vandt`, tone: 'green' };
  }
  if (status === 'completed') {
    return { label: 'Afsluttet', tone: 'warm' };
  }
  const missing = isFull && joined ? startedMatchLabel({ match, joined }) : null;
  if (missing) return { label: missing, tone: 'warm' };
  if (status === 'full' || isFull || (status === 'open' && left === 0)) {
    return { label: 'Fuld', tone: 'full' };
  }
  if (isClosed) {
    return { label: 'Lukket', tone: 'closed' };
  }
  if (status === 'open' && left > 0) {
    return { label: statusLabel?.text || `${left} ledig${left > 1 ? 'e' : ''}`, tone: 'open' };
  }
  return { label: statusLabel?.text || status, tone: 'neutral' };
}
