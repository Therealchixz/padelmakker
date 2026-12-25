import { NEARBY_MAX_KM, pickNearbyPlayers } from './nearbyPlayers.js';
import { isSeekingActiveProfile } from './seekingFeedTtl.js';
import { distanceBetweenProfiles } from './profileLocationLabel.js';
import { formatApproxKm } from './geoDistance.js';
import { formatPlaytomicLevel } from './padelLevelUtils.js';
import { regionDisplayLabel } from './appRegions.js';

/** Så mange kort kan man bladre i. Resten ligger bag "Se alle". */
export const SOEGER_CARDS = 10;
/** Færre end tre i nærheden: så er "Makkere nær dig" en bedre hjælp, når man ingen kamp har. */
export const SOEGER_MIN_NEAR = 3;

const seekingSince = (p) => new Date(p.seeking_match_at || 0).getTime() || 0;

/**
 * Hvem skal stå på Hjem? (ejeren 25. dec. 2026, forslag "B")
 * "Søger makker" er dem, der selv har sagt, at de søger: dem i nærheden på dit niveau først, så
 * de nyeste. "Makkere nær dig" er en reserve, så der aldrig står to næsten ens felter.
 * @returns {{ kind: 'soeger', players: any[], total: number } | { kind: 'naer', players: any[] } | null}
 */
export function pickHomeMakkere(user, players, { planned = false } = {}) {
  const seekers = (players || []).filter((p) => p?.id && String(p.id) !== String(user?.id) && isSeekingActiveProfile(p));
  const near = pickNearbyPlayers(user, seekers, { limit: SOEGER_CARDS });
  if (planned ? seekers.length > 0 : near.length >= SOEGER_MIN_NEAR) {
    const have = new Set(near.map((p) => String(p.id)));
    const rest = seekers.filter((p) => !have.has(String(p.id))).sort((a, b) => seekingSince(b) - seekingSince(a));
    return { kind: 'soeger', players: [...near, ...rest].slice(0, SOEGER_CARDS), total: seekers.length };
  }
  if (planned) return null;
  const picks = pickNearbyPlayers(user, players, { limit: 3 });
  return picks.length > 0 ? { kind: 'naer', players: picks } : null;
}

/** Linjen på kortet: "3,0 · 4 km", eller landsdelen for dem, der bor langt væk: "3,0 · Midtjylland". */
export function seekerLine(user, p) {
  const level = p?.level != null && p.level !== '' ? formatPlaytomicLevel(p.level) : null;
  const km = distanceBetweenProfiles(user, p);
  const place = km != null && km <= NEARBY_MAX_KM ? formatApproxKm(km) : p?.area ? regionDisplayLabel(p.area) : p?.city;
  return [level, place ? String(place).replace(/ /g, '\u00a0') : null].filter(Boolean).join(' · ');
}
