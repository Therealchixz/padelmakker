/**
 * Ledige baner omkring en by (svaret fra /api/ledige-baner) til forsiden, bysiderne
 * og Hjem. Rene funktioner, så forside-bundtet ikke skal have hele centerlisten med.
 */
import { DateTime } from 'luxon';
import { DEFAULT_CITY_SLUG, cityBySlug } from './padelCities.js';

const ZONE = 'Europe/Copenhagen';
const CITY_KEY = 'pm-by';
const CLIENT_CACHE_MS = 2 * 60_000;
const TIMES_SHOWN = 6;

export function todayYmd(now = DateTime.now()) {
  return now.setZone(ZONE).toISODate();
}

export function addDaysYmd(ymd, days) {
  return DateTime.fromISO(ymd, { zone: ZONE }).plus({ days }).toISODate();
}

/** "i aften", "i morgen" eller "torsdag 24. december". */
export function dayPhrase(ymd, today = todayYmd()) {
  if (ymd === today) return 'i aften';
  if (ymd === addDaysYmd(today, 1)) return 'i morgen';
  return DateTime.fromISO(ymd, { zone: ZONE }).setLocale('da').toFormat('cccc d. LLLL');
}

export function fetchedLabel(iso) {
  const dt = DateTime.fromISO(String(iso || '')).setZone(ZONE).setLocale('da');
  return dt.isValid ? `Hentet ${dt.toFormat('cccc d. LLLL')} kl. ${dt.toFormat('HH:mm')}` : '';
}

/** Fra hvilken time tiderne vises først: kl. 17 på hverdage og i dag, kl. 10 i weekenden. */
export function firstShownHour(ymd, today = todayYmd()) {
  const weekend = DateTime.fromISO(ymd, { zone: ZONE }).weekday >= 6 && ymd !== today;
  return weekend ? 10 : 17;
}

/** Er det i dag, og er klokken over den time, der vises fra? */
export function eveningHasStarted(ymd, now = DateTime.now()) {
  const today = todayYmd(now);
  return ymd === today && now.setZone(ZONE).hour >= firstShownHour(ymd, today);
}

/**
 * De tider, der vises først: aftenen på hverdage, hele dagen i weekenden (de fleste
 * spiller efter arbejde). Resten kan foldes ud.
 */
export function pickTimes(times, ymd, { today = todayYmd(), limit = TIMES_SHOWN, all = false } = {}) {
  const list = times || [];
  if (all) return { shown: list, hidden: 0 };
  const from = `${firstShownHour(ymd, today)}:00`;
  const best = list.filter((t) => t.time >= from);
  const shown = (best.length ? best : ymd === today ? [] : list).slice(0, limit);
  return { shown, hidden: list.length - shown.length };
}

/** Centre delt efter, hvad der er at vise. */
export function groupFreeCourts(data, options) {
  const groups = { free: [], full: [], closed: [], members: [], failed: [] };
  if (!data) return groups;
  for (const v of data.venues || []) {
    if (v.state === 'members_only') groups.members.push(v);
    else if (v.state === 'no_slots') groups.closed.push(v);
    else if (v.state === 'error') groups.failed.push(v);
    else {
      const picked = pickTimes(v.times, data.date, options);
      if (picked.shown.length) groups.free.push({ ...v, ...picked });
      else groups.full.push(v);
    }
  }
  return groups;
}

export function readSavedCity() {
  try {
    return cityBySlug(localStorage.getItem(CITY_KEY))?.slug || null;
  } catch {
    return null;
  }
}

export function saveCity(slug) {
  try {
    if (cityBySlug(slug)) localStorage.setItem(CITY_KEY, slug);
  } catch {
    /* privat vindue: så husker vi den bare ikke */
  }
}

/** Den by, man valgte sidst; ellers et gæt ud fra netforbindelsen; ellers Aalborg. */
export async function guessCity({ signal } = {}) {
  const saved = readSavedCity();
  if (saved) return saved;
  try {
    const res = await fetch('/api/naermeste-by', { credentials: 'omit', signal });
    const slug = res.ok ? (await res.json())?.slug : null;
    return cityBySlug(slug)?.slug || DEFAULT_CITY_SLUG;
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    return DEFAULT_CITY_SLUG;
  }
}

const cache = new Map();

export async function fetchFreeCourts(slug, dateYmd, { signal } = {}) {
  const url = `/api/ledige-baner?${new URLSearchParams({ by: slug, dato: dateYmd })}`;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CLIENT_CACHE_MS) return hit.data;
  const res = await fetch(url, { credentials: 'omit', signal });
  const data = res.ok ? await res.json().catch(() => null) : null;
  if (!data) throw new Error(`ledige-baner ${res.status}`);
  cache.set(url, { at: Date.now(), data });
  return data;
}
