import { playerPlaceLine } from './nearbyPlayers.js';
import { countLabel } from './danishCount.js';
import { formatPlaytomicLevel } from './padelLevelUtils.js';

/**
 * Kan spilleren ikke vælges til et nyt hold i ligaen? Samme regler som databasen
 * (guard_league_team_signup), så man får det at vide, før man har trykket "Send".
 *
 * @param {{ player1_id: string, player2_id: string, status: string }[]} teams
 * @param {string} playerId
 * @returns {string} tom, når spilleren er ledig
 */
export function leaguePartnerBusy(teams, playerId) {
  const id = String(playerId);
  if ((teams || []).some((t) => String(t.player1_id) === id || (t.status === 'ready' && String(t.player2_id) === id))) {
    return 'Er allerede på et hold';
  }
  return (teams || []).some((t) => t.status === 'pending' && String(t.player2_id) === id)
    ? 'Er spurgt af et andet hold'
    : '';
}

/** "Niveau 3,0 · 7 kampe sammen". Har I ikke spillet sammen, står byen der i stedet. */
export function partnerLine(player) {
  if (!player?.gamesTogether) return playerPlaceLine(player);
  const level = player.level != null && player.level !== '' ? `Niveau ${formatPlaytomicLevel(player.level)}` : null;
  return [level, `${countLabel(player.gamesTogether, 'kamp', 'kampe')} sammen`].filter(Boolean).join(' · ');
}
