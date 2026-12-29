/**
 * Aktiv søgning — én switch pr. kanal (synlighed + notifikationer).
 * Bygger på eksisterende makker/match_search_prefs uden ny backend.
 */

import { canonicalRegionForForm } from './profileUtils.js';
import {
  normalizeMakkerSearchPrefs,
  buildProfilePatchFromMakkerSearchPrefs,
  resolveMakkerFilterRegion,
} from './makkerSearchFilterCore.js';
import {
  normalizeMatchSearchPrefs,
  buildProfilePatchFromMatchSearchPrefs,
  resolveFilterRegion,
} from './matchSearchFilterCore.js';
import {
  isProfileMakkerFeedVisible,
  isProfileMatchFeedVisible,
} from './seekingFeedTtl.js';

/** @typedef {'makker' | 'kamp'} SeekingChannel */

/**
 * @param {object} user
 * @param {SeekingChannel} channel
 */
export function normalizeChannelPrefs(user, channel) {
  return channel === 'kamp'
    ? normalizeMatchSearchPrefs(user?.match_search_prefs, user)
    : normalizeMakkerSearchPrefs(user?.makker_search_prefs, user);
}

/**
 * @param {object} user
 * @param {SeekingChannel} channel
 */
export function hasSeekingRegion(user, channel) {
  if (channel === 'kamp') {
    const prefs = normalizeMatchSearchPrefs(user?.match_search_prefs, user);
    return Boolean(resolveFilterRegion(prefs, user));
  }
  const prefs = normalizeMakkerSearchPrefs(user?.makker_search_prefs, user);
  return Boolean(resolveMakkerFilterRegion(prefs, user));
}

/**
 * Prefs siger ON — uafhængigt af TTL. "Synlig som makker" er kun synligheden: beskeden kan slås
 * fra for sig på siden "Besked om nye makkere", og så er man stadig synlig for andre.
 * @param {object} user
 * @param {SeekingChannel} channel
 */
export function isCombinedSeekingEnabled(user, channel) {
  const prefs = normalizeChannelPrefs(user, channel);
  return Boolean(prefs.feedVisible && (channel === 'makker' || prefs.notify));
}

/**
 * Faktisk aktiv i UI: prefs ON og feed inden for TTL.
 * @param {object} user
 * @param {SeekingChannel} channel
 */
export function isSeekingUiActive(user, channel) {
  if (!isCombinedSeekingEnabled(user, channel)) return false;
  return isChannelFeedLive(user, channel);
}

/**
 * Prefs siger synlig, men TTL er udløbet.
 * @param {object} user
 * @param {SeekingChannel} channel
 */
export function isSeekingTtlExpired(user, channel) {
  const prefs = normalizeChannelPrefs(user, channel);
  if (!prefs.feedVisible) return false;
  return !isChannelFeedLive(user, channel);
}

/**
 * Feed-synlighed inden for TTL (andre kan se dig i feed/liste).
 * @param {object} user
 * @param {SeekingChannel} channel
 */
export function isChannelFeedLive(user, channel) {
  if (!user) return false;
  return channel === 'kamp'
    ? isProfileMatchFeedVisible(user)
    : isProfileMakkerFeedVisible(user);
}

/**
 * @param {object} user
 * @param {SeekingChannel} channel
 * @param {string} [regionOverride]
 */
export function buildEnableSeekingPrefs(user, channel, regionOverride) {
  const prefs = normalizeChannelPrefs(user, channel);
  const fallbackRegion =
    canonicalRegionForForm(regionOverride)
    || canonicalRegionForForm(user?.area)
    || user?.area
    || '';
  const resolved = channel === 'kamp'
    ? resolveFilterRegion(prefs, user)
    : resolveMakkerFilterRegion(prefs, user);

  const renewing = !isChannelFeedLive(user, channel);
  return {
    ...prefs,
    feedVisible: true,
    notify: true,
    region: resolved || fallbackRegion || prefs.region || '',
    ...(renewing ? { feedVisibleSince: new Date().toISOString() } : {}),
  };
}

/**
 * @param {object} user
 * @param {SeekingChannel} channel
 */
export function buildDisableSeekingPrefs(user, channel) {
  const prefs = normalizeChannelPrefs(user, channel);
  return {
    ...prefs,
    feedVisible: false,
    notify: false,
  };
}

/**
 * @param {object} user
 * @param {SeekingChannel} channel
 * @param {boolean} enabled
 * @param {string} [regionOverride]
 */
export function buildSeekingProfilePatch(user, channel, enabled, regionOverride) {
  const prefs = enabled
    ? buildEnableSeekingPrefs(user, channel, regionOverride)
    : buildDisableSeekingPrefs(user, channel);
  return channel === 'kamp'
    ? buildProfilePatchFromMatchSearchPrefs(prefs, user)
    : buildProfilePatchFromMakkerSearchPrefs(prefs, user);
}

/**
 * "Besked om nye kampe": serveren sender til alle med match_watch_enabled,
 * uden udløb. Kolonnen er derfor sandheden, ikke den kombinerede switch.
 * @param {object} user
 */
export function isMatchNotifyOn(user) {
  return user?.match_watch_enabled === true;
}

/**
 * Får spilleren besked om nye makkere? Samme regel som notify_makker_watchers i databasen: har man
 * aldrig selv taget stilling (makker_watch_at er tom), er det til, også selv om filteret siger nej.
 * @param {object} user
 */
export function isMakkerNotifyOn(user) {
  if (normalizeChannelPrefs(user, 'makker').notify) return true;
  return user?.makker_watch_enabled === true && !user?.makker_watch_at;
}

/**
 * @param {SeekingChannel} channel
 */
export function seekingFilterPath(channel) {
  return channel === 'kamp' ? '/dashboard/kamp-filter' : '/dashboard/makker-filter';
}

/**
 * Slår kanaler fra i DB når TTL er udløbet men prefs stadig siger ON.
 * @param {object} user
 * @returns {object | null} profil-patch eller null
 */
export function buildExpiredSeekingSyncPatch(user) {
  if (!user) return null;
  /** @type {object | null} */
  let patch = null;
  let merged = user;

  for (const ch of /** @type {const} */ (['makker', 'kamp'])) {
    if (!isSeekingTtlExpired(merged, ch)) continue;
    // Kun synligheden udløber. "Besked om nye kampe" varer, til brugeren selv
    // slår den fra, så notify bevares for kamp.
    const chPatch = ch === 'kamp'
      ? buildProfilePatchFromMatchSearchPrefs(
        { ...normalizeChannelPrefs(merged, 'kamp'), feedVisible: false, notify: isMatchNotifyOn(merged) },
        merged,
      )
      : buildSeekingProfilePatch(merged, ch, false);
    merged = {
      ...merged,
      ...chPatch,
      makker_search_prefs: chPatch.makker_search_prefs ?? merged.makker_search_prefs,
      match_search_prefs: chPatch.match_search_prefs ?? merged.match_search_prefs,
    };
    patch = { ...patch, ...chPatch };
  }

  return patch;
}
