/**
 * Velkommen spørger: "Hvornår vil du spille din første kamp?" (forslag A, ejeren 23. dec. 2026).
 * Af 57 nye spillere kom 5 med i en kamp. Før var der tre lige store valg, og ingen af dem førte
 * hele vejen.
 *
 * Ren logik uden React og Supabase, så den kan testes fra node.
 */
import { distanceBetweenProfiles } from './profileLocationLabel.js';
import { haversineKm, parseGeoCoords } from './geoDistance.js';
import { canonicalAppRegion, NOTIFY_REACH_KM } from './appRegions.js';
import { isSameLevel } from './makkerLevelSplit.js';
import { levelsOverlap, matchLevelBounds, profilePlaytomicLevel } from './padelLevelUtils.js';
import { addDays, danishNow, longDay, moveToDay, nextStart, shortDay, startTimesOn, toMinutes, weekdayOf } from './opretTid.js';
import { venueCoordsByName } from './venueCoords.js';

/** Har man spillet før, giver "din første kamp" ingen mening (fx på en ny telefon). */
export const hasPlayed = (user) => Number(user?.games_played) > 0 || Number(user?.americano_played) > 0;

const EVENING = 16 * 60;
/** Senere end det når man ikke at samle fire i dag. */
const TOO_LATE = 21 * 60;
const SATURDAY = 6;

/**
 * De dage, man kan vælge imellem. `when` er dagen midt i en sætning ("i weekenden").
 * @returns {{ id: string, label: string, sub: string, when: string, dates: string[] }[]}
 */
export function dayChoices(now = new Date()) {
  const { today, minutes } = danishNow(now);
  const tomorrow = addDays(today, 1);
  const out = [];
  if (minutes < TOO_LATE && startTimesOn(today, now).length > 0) {
    const label = minutes < EVENING ? 'I dag' : 'I aften';
    out.push({ id: 'today', label, sub: longDay(today, now), when: label.toLowerCase(), dates: [today] });
  }
  out.push({ id: 'tomorrow', label: 'I morgen', sub: longDay(tomorrow, now), when: 'i morgen', dates: [tomorrow] });

  const weekday = weekdayOf(today);
  const toSaturday = (SATURDAY - weekday + 7) % 7;
  if (weekday === 5) {
    // Fredag: lørdag er "i morgen", så kun søndag er tilbage af weekenden.
    const sunday = addDays(today, 2);
    out.push({ id: 'weekend', label: 'Søndag', sub: shortDay(sunday, now), when: 'søndag', dates: [sunday] });
  } else {
    const isWeekend = isWeekendDay(today);
    const saturday = addDays(today, toSaturday || 7);
    const label = isWeekend ? 'Næste weekend' : 'I weekenden';
    out.push({ id: 'weekend', label, sub: isWeekend ? `fra ${longDay(saturday, now)}` : 'lørdag og søndag', when: label.toLowerCase(), dates: [saturday, addDays(saturday, 1)] });
  }
  return out;
}

const isWeekendDay = (ymd) => [0, SATURDAY].includes(weekdayOf(ymd));

/** Det, der er valgt fra start: den næste weekenddag, for dér har flest tid. */
export const defaultChoice = (choices) => choices.find((c) => c.id !== 'today' && c.dates.some(isWeekendDay));

/** En dag valgt i kalenderen. */
export function pickedDay(ymd, now = new Date()) {
  return { id: 'other', label: 'En anden dag', sub: longDay(ymd, now), when: `den ${shortDay(ymd, now)}`, dates: [ymd] };
}

/**
 * Tiden, "Opret kamp" åbner med: i dag den nærmeste halve time (ejerens regel), ellers et
 * tidspunkt, de fleste kan.
 */
export function startFor([date], now = new Date()) {
  if (date === danishNow(now).today) {
    const next = nextStart(now);
    return next.date === date ? next : moveToDay(date, next.time, now);
  }
  return { date, time: isWeekendDay(date) ? '14:00' : '19:00' };
}

/** Bor man tæt nok på kampen? Banen, når vi kender den, ellers dér, hvor opretteren bor. */
export function isMatchNear(user, match, creator) {
  const me = parseGeoCoords(user?.latitude, user?.longitude);
  const court = venueCoordsByName(match?.court_name);
  const km = me && court
    ? haversineKm(me.latitude, me.longitude, court.latitude, court.longitude)
    : distanceBetweenProfiles(user, creator);
  if (km != null) return km <= NOTIFY_REACH_KM;
  const home = canonicalAppRegion(user?.area);
  return Boolean(home) && home === canonicalAppRegion(creator?.area);
}

/** Kan man melde sig til kampen, og giver det mening: plads, niveau, afstand og ikke begyndt. */
export function isMatchForMe(user, match, creator, players = [], now = new Date()) {
  const me = String(user?.id);
  if (String(match.creator_id) === me || players.some((p) => String(p.user_id) === me)) return false;
  if (spotsLeft(match, players) <= 0) return false;
  if (hasBegun(match, now)) return false;
  const level = profilePlaytomicLevel(user);
  const wanted = matchLevelBounds(match, creator);
  return levelsOverlap(level, level, wanted.min, wanted.max) && isMatchNear(user, match, creator);
}

function hasBegun({ date, time }, now) {
  const { today, minutes } = danishNow(now);
  const day = String(date || '').slice(0, 10);
  return day < today || (day === today && toMinutes(time) <= minutes);
}

export function spotsLeft(match, players = []) {
  const taken = Math.max(Number(match.current_players) || 0, players.length);
  return Math.max(0, (Number(match.max_players) || 4) - taken);
}

const COUNT = ['', 'én spiller', 'to spillere', 'tre spillere'];

/** Overskriften, når der er kampe den dag. */
export function foundTitle(matches, when) {
  if (matches.length > 1) return `Der er ${matches.length} kampe ${when}`;
  return `Der mangler ${COUNT[matches[0].left] || 'spillere'}`;
}

/** Toppen af "Opret kamp", når der ingen kampe er den dag. */
export function nothingFoundIntro({ when, dates }, hasPlayersNear) {
  return {
    dates,
    title: `Ingen kamp ${when} endnu. Skal vi lave en?`,
    sub: hasPlayersNear ? 'Spillere på dit niveau nær dig får besked.' : 'Så kan andre melde sig til.',
  };
}

const NEAR_KM = 25;
const ENOUGH = 3;

/**
 * Hvor mange på ens niveau bor i nærheden? Er der under tre inden for 25 km, kigges der lidt
 * længere ud. Null, når der ingen er, så der aldrig står "0 spillere".
 */
export function playersOnMyLevel(user, players) {
  const near = (players || [])
    .map((p) => ({ p, km: distanceBetweenProfiles(user, p) }))
    .filter(({ p, km }) => km != null && km <= NOTIFY_REACH_KM && isSameLevel(user?.level, p.level))
    .sort((a, b) => a.km - b.km);
  const close = near.filter((x) => x.km <= NEAR_KM);
  const list = close.length >= ENOUGH ? close : near;
  if (list.length === 0) return null;
  const within = list.every((x) => x.km <= NEAR_KM) ? NEAR_KM : NOTIFY_REACH_KM;
  return {
    faces: list.slice(0, ENOUGH).map((x) => x.p),
    text: `${list.length === 1 ? '1 spiller' : `${list.length} spillere`} på dit niveau bor inden for ${within} km`,
  };
}
