/**
 * Hvad står der på en spillers profil? (ejeren 26. dec. 2026, forslag "A")
 *
 * Kun det, spilleren har svaret på, vises. Før stod der fem tomme felter hos næsten alle, fordi
 * de fleste ikke har spillet en kamp i appen endnu.
 */
import { DAYS_OF_WEEK } from './platformConstants.js';
import { calcAge } from './profileUtils.js';
import { cleanSlots, resolveSharedAvailability, slotsForFilter, timesLabel } from './sharedAvailability.js';
import { distanceBetweenProfiles } from './profileLocationLabel.js';
import { formatApproxKm } from './geoDistance.js';
import { formatPlaytomicLevel } from './padelLevelUtils.js';
import { regionDisplayLabel } from './appRegions.js';
import { countLabel, kampeCount } from './danishCount.js';
import { MONTHS } from './opretTid.js';

const DAY_NAMES = { mon: 'mandag', tue: 'tirsdag', wed: 'onsdag', thu: 'torsdag', fri: 'fredag', sat: 'lørdag', sun: 'søndag' };
const WEEKEND = 'Weekender';
/** Så længe er man "Ny på PadelMakker". */
const NEW_FOR_DAYS = 60;
/** Færre kampe end det siger en procent ikke noget: "100 % vundet" efter én kamp. */
const PERCENT_FROM = 5;

/** "lørdag", "lørdag og søndag", "man, tir og ons". */
function joinDa(parts) {
  return parts.length < 2 ? parts[0] || '' : `${parts.slice(0, -1).join(', ')} og ${parts[parts.length - 1]}`;
}

/** Ord, der hører sammen ("4 km væk"), må ikke deles mellem to linjer. */
const together = (text) => String(text).replace(/ /g, '\u00a0');

/**
 * Linjen under navnet, fx ["Aalborg", "4 km væk", "34 år"]. Landsdelen vises kun, når byen mangler:
 * de to kan være uenige ("Aarhus V, Nordjylland").
 */
export function profileMetaParts(viewer, player) {
  const city = String(player?.city || '').trim();
  const place = city || (player?.area ? regionDisplayLabel(player.area) : '');
  const km = distanceBetweenProfiles(viewer, player);
  // Stedet er midten af byen, så "100 m væk" ville være forkert for to fra samme by.
  const away = km == null ? '' : km < 1 ? 'tæt på dig' : `${formatApproxKm(km)} væk`;
  const age = calcAge(player?.birth_year, player?.birth_month, player?.birth_day);
  return [place, away, age ? `${age} år` : ''].filter(Boolean).map(together);
}

/** De op til tre store svar: niveau, side og spillestil. */
export function profileFacts(player) {
  const level = player?.level != null && player.level !== '' ? formatPlaytomicLevel(player.level) : '';
  const side = String(player?.court_side || '').replace(/\s+sider?$/i, '').trim();
  const style = player?.play_style === 'Ved ikke endnu' ? '' : String(player?.play_style || '').trim();
  return [
    { label: 'Niveau', value: level },
    { label: 'Side', value: side },
    { label: 'Spillestil', value: style },
  ].filter((fact) => fact.value);
}

/** Tidsrummene på en bestemt dag. null: alle tider. "Weekender" er hele lørdag og søndag. */
function slotsOn(day, slots) {
  const chosen = slotsForFilter(slots);
  if (!chosen.length) return null;
  if ((day === 'sat' || day === 'sun') && chosen.includes(WEEKEND)) return null;
  return chosen.filter((s) => s !== WEEKEND);
}

/** De dage, hvor begge kan, og hvor deres tidsrum passer sammen. */
export function commonDays(me, other) {
  const a = resolveSharedAvailability(me);
  const b = resolveSharedAvailability(other);
  return DAYS_OF_WEEK.map((d) => d.key).filter((day) => {
    if (!a.days.includes(day) || !b.days.includes(day)) return false;
    const mine = slotsOn(day, a.availability);
    const theirs = slotsOn(day, b.availability);
    return !mine || !theirs || mine.some((s) => theirs.includes(s));
  });
}

/** Fx "I kan begge lørdag og søndag". Tom, når vi ikke ved det, eller når ingen dage passer. */
function commonDaysLabel(days) {
  if (!days.length) return '';
  if (days.length === DAYS_OF_WEEK.length) return 'I kan begge alle dage';
  const short = (key) => DAYS_OF_WEEK.find((d) => d.key === key).label.toLowerCase();
  return `I kan begge ${joinDa(days.map((key) => (days.length > 2 ? short(key) : DAY_NAMES[key])))}`;
}

/** "Kan spille": dagene, tiderne og de dage, der passer jer begge. null, når spilleren ikke har svaret. */
export function profileAvailability(viewer, player, { isMe = false } = {}) {
  const { availability, days } = resolveSharedAvailability(player);
  const list = timesLabel(cleanSlots(availability)).split(', ').filter(Boolean);
  if (!days.length && !list.length) return null;
  return { days, times: joinDa(list), common: isMe ? '' : commonDaysLabel(commonDays(viewer, player)) };
}

/** "12 kampe · 58 % vundet", "3 kampe · 2 vundet" eller bare "1 kamp". */
export function recordLine(games, wins) {
  if (!wins) return kampeCount(games);
  if (games >= PERCENT_FROM) return `${kampeCount(games)} · ${Math.round((wins / games) * 100)}\u00a0% vundet`;
  return `${kampeCount(games)} · ${wins} vundet`;
}

export const tournamentCount = (n) => countLabel(n, 'turnering', 'turneringer');

/** Til en spiller, der ikke har spillet i appen endnu. */
export function noMatchesYet(createdAt, now = Date.now()) {
  const joined = createdAt ? new Date(createdAt) : null;
  if (!joined || Number.isNaN(joined.getTime())) return { title: 'Ingen kampe i appen endnu', since: '' };
  const isNew = now - joined.getTime() < NEW_FOR_DAYS * 864e5;
  return {
    title: isNew ? 'Ny på PadelMakker' : 'Ingen kampe i appen endnu',
    since: `Med siden ${MONTHS[joined.getMonth()]} ${joined.getFullYear()}`,
  };
}
