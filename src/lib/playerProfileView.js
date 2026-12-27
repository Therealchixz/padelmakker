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
import { SAME_LEVEL_MAX_DIFF } from './makkerLevelSplit.js';
import { firstNameOrDeleted } from './deletedPlayer.js';

const DAY_NAMES = { mon: 'mandag', tue: 'tirsdag', wed: 'onsdag', thu: 'torsdag', fri: 'fredag', sat: 'lørdag', sun: 'søndag' };
const WEEKEND = 'Weekender';
/** Så længe er man "Ny på PadelMakker". */
const NEW_FOR_DAYS = 60;
/** Så lille en forskel er "samme niveau". */
const LEVEL_TIE = 0.5;
/** Så meget skal passe, før der står "I passer godt sammen". */
const REASONS_FROM = 2;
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

const sideOf = (player) => String(player?.court_side || '').replace(/\s+sider?$/i, '').trim();
const levelOf = (player) => (player?.level == null || player.level === '' ? NaN : Number(player.level));

/** De op til tre store svar: niveau, side og spillestil. */
export function profileFacts(player) {
  const level = player?.level != null && player.level !== '' ? formatPlaytomicLevel(player.level) : '';
  const side = sideOf(player);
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

/** Fornavnet, som det bruges i sætninger om spilleren ("Om Sofie"). */
export const profileFirstName = (player) => firstNameOrDeleted(player?.full_name || player?.name, 'spilleren');

const SAME_INTENT = {
  hygge: 'I vil begge helst spille hyggekampe',
  træning: 'I vil begge gerne blive bedre',
  traening: 'I vil begge gerne blive bedre',
  konkurrence: 'I vil begge gerne konkurrere',
  fast_makker: 'I søger begge en fast makker',
  turnering: 'I vil begge gerne spille Americano/Mexicano',
};

function sidesReason(viewer, player) {
  const mine = sideOf(viewer).toLowerCase();
  const theirs = sideOf(player).toLowerCase();
  if (!mine || !theirs || (mine === theirs && mine !== 'begge')) return '';
  if (mine === theirs) return 'I kan frit vælge side';
  const text = (side) => (side === 'begge' ? 'begge sider' : side);
  return `Du spiller ${text(mine)}, ${profileFirstName(player)} spiller ${text(theirs)}`;
}

/**
 * "I passer godt sammen": kun det, begge har svaret på, og som passer. Tom, når færre end to ting
 * passer, eller når I er langt fra hinanden i niveau, for så passer I ikke godt sammen på banen.
 */
export function matchReasons(viewer, player) {
  if (!viewer || !player) return [];
  const gap = Math.abs(levelOf(viewer) - levelOf(player));
  if (gap > SAME_LEVEL_MAX_DIFF + 1e-9) return [];
  const reasons = [
    Number.isNaN(gap) ? '' : gap <= LEVEL_TIE + 1e-9 ? 'I er på samme niveau' : 'I er næsten på samme niveau',
    sidesReason(viewer, player),
    commonDaysLabel(commonDays(viewer, player)),
    viewer.intent_now && viewer.intent_now === player.intent_now ? SAME_INTENT[player.intent_now] || '' : '',
  ].filter(Boolean);
  return reasons.length < REASONS_FROM ? [] : reasons;
}

/**
 * "Spørg Sofie": spørgsmål om det, spilleren ikke har svaret på. Et tryk åbner chatten med teksten
 * skrevet klar. Tom, når der ikke mangler noget.
 */
export function openQuestions(player) {
  const { availability, days } = resolveSharedAvailability(player);
  const missing = [
    !days.length && !cleanSlots(availability).length ? 'Hvornår kan du spille?' : '',
    sideOf(player) ? '' : 'Hvilken side spiller du?',
  ].filter(Boolean);
  return missing.length ? [...missing, 'Skal vi tage en kamp?'] : [];
}

/** Sådan står spørgsmålet i chatten. */
export const questionText = (player, question) => `Hej ${profileFirstName(player)}! ${question}`;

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

/** Nederst: "Med på PadelMakker siden marts 2026". Tom, når vi ikke ved det. */
export function memberSince(createdAt, now = Date.now()) {
  const joined = createdAt ? new Date(createdAt) : null;
  if (!joined || Number.isNaN(joined.getTime())) return '';
  if (now - joined.getTime() < NEW_FOR_DAYS * 864e5) return 'Ny på PadelMakker';
  return `Med på PadelMakker siden ${MONTHS[joined.getMonth()]} ${joined.getFullYear()}`;
}
