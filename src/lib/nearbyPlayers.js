import { getMatchSuggestions, rankMakkerSearchResults } from './matchmakingUtils.js';
import { sameLevelFirst } from './makkerLevelSplit.js';
import { eloRangeToLevelRange, formatPlaytomicLevel, profilePlaytomicLevel } from './padelLevelUtils.js';
import { distanceBetweenProfiles } from './profileLocationLabel.js';
import { formatApproxKm } from './geoDistance.js';
import { eloOf } from './matchDisplayUtils.js';
import { canonicalAppRegion } from './appRegions.js';

/** Længere væk end det kører man ikke for en kamp med en, man ikke kender. */
export const NEARBY_MAX_KM = 60;

/** Passer spillerens niveau til kampen? Uden et niveau på kampen passer alle. */
export function fitsMatchLevel(profile, eloMin, eloMax) {
  const range = eloRangeToLevelRange(eloMin, eloMax);
  if (!range) return true;
  const level = profilePlaytomicLevel(profile);
  return level >= range.min - 0.05 && level <= range.max + 0.05;
}

/**
 * De spillere, det giver mest mening at skrive til: samme regler som forslagene på
 * Find makker, dit niveau først og aldrig nogen, der bor for langt væk.
 */
export function pickNearbyPlayers(user, players, { limit = 3, excludeIds = [], eloMin = null, eloMax = null } = {}) {
  const skip = new Set([...excludeIds, user?.id].filter(Boolean).map(String));
  const eloByUserId = { [String(user?.id)]: eloOf(user) };
  const gamesByUserId = {};
  const home = canonicalAppRegion(user?.area);
  const pool = (players || []).filter((p) => {
    if (!p?.id || skip.has(String(p.id))) return false;
    const km = distanceBetweenProfiles(user, p);
    // Kendes afstanden ikke, skal I i det mindste være fra samme landsdel.
    if (km != null ? km > NEARBY_MAX_KM : !home || canonicalAppRegion(p.area) !== home) return false;
    if (!fitsMatchLevel(p, eloMin, eloMax)) return false;
    eloByUserId[String(p.id)] = eloOf(p);
    const games = Number(p.games_played);
    if (Number.isFinite(games)) gamesByUserId[String(p.id)] = games;
    return true;
  });
  const opts = { limit: pool.length, eloByUserId, gamesByUserId };
  const suggested = getMatchSuggestions(user, pool, opts);
  const { ordered } = sameLevelFirst(suggested, user?.level);
  const out = ordered.map((s) => s.profile);
  // Er der ikke nok forslag, fyldes op med de nærmeste af de andre.
  if (out.length < limit) {
    const have = new Set(out.map((p) => String(p.id)));
    for (const s of rankMakkerSearchResults(user, pool, opts)) {
      if (!have.has(String(s.profile.id))) out.push(s.profile);
    }
  }
  return out.slice(0, limit);
}

/** "Niveau 3,0 · Aalborg": saa to med samme navn kan kendes fra hinanden, naar man soeger. */
export function playerPlaceLine(p) {
  const level = p?.level != null && p.level !== '' ? `Niveau ${formatPlaytomicLevel(p.level)}` : null;
  return [level, p?.city || p?.area || null].filter(Boolean).join(' · ');
}

/** "Niveau 3,0 · 4 km" (uden placering: byen eller landsdelen). */
export function nearbyPlayerLine(user, p) {
  const level = p?.level != null && p.level !== '' ? `Niveau ${formatPlaytomicLevel(p.level)}` : null;
  const km = distanceBetweenProfiles(user, p);
  return [level, km != null ? formatApproxKm(km).replace(' ', '\u00a0') : (p?.city || p?.area || null)].filter(Boolean).join(' · ');
}
