/**
 * GET /api/ledige-baner?by=aalborg&dato=YYYY-MM-DD
 * Ledige tider hos de nærmeste centre omkring en by, samlet i ét svar. Bruges uden
 * login på forsiden, bysiderne og Hjem.
 *
 * Svaret gemmes i Vercels cache i 5 minutter (samme svar til alle), så centrene
 * højst bliver spurgt et par gange i timen pr. by. MATCHi svarer 429, hvis man
 * spørger mange gange hurtigt, så vi spørger højst fire centre ad gangen.
 */
import { DateTime } from 'luxon';
import { BANER_VENUES } from '../../src/lib/banerVenues.js';
import { cityBySlug, nearestCity, venuesNearCity } from '../../src/lib/padelCities.js';
import {
  normalizeVenueSlots,
  venueBookingUrl,
  venueDisplayAddress,
  venueDisplayName,
  venueShowsTimes,
  venueTimeSummary,
} from '../../src/lib/venueSlots.js';
import { getBookliVenue } from '../bookliAllowlist.js';
import { fetchBookliTimelineForDate } from '../bookliTimeline.js';
import { fetchHalbookingPadelSchedule } from '../halbookingFetch.js';
import { getAllowlistedVenue } from '../halbookingVenuesAllowlist.js';
import { getMatchiVenue, matchiScheduleUrl } from '../matchiAllowlist.js';
import { fetchMatchiSchedule } from '../matchiSchedule.js';
import { checkRateLimit, getClientIp } from '../rateLimit.js';
import { setCorsHeaders } from '../cors.js';

const ZONE = 'Europe/Copenhagen';
const MAX_VENUES = 8;
const MAX_PARALLEL = 4;
const MAX_DAYS_AHEAD = 14;
const VENUE_TIMEOUT_MS = 7_000;
const MEMO_MS = 4 * 60_000;
/** Svarer centret ikke (fx 429), bruger vi det sidste svar, hvis det er nyt nok. */
const MEMO_FALLBACK_MS = 15 * 60_000;

/** Samme center kan ligge nær flere byer: genbrug svaret, så længe funktionen er varm. */
const memo = new Map();

async function fetchSchedule(venue, dateYmd) {
  if (venue.kind === 'halbooking') {
    const cfg = getAllowlistedVenue(venue.id);
    if (!cfg) return { error: 'ukendt' };
    return fetchHalbookingPadelSchedule(cfg.procBaner, cfg.omraede, {
      targetDateYmd: dateYmd,
      ...(cfg.assumePadel ? { assumePadel: true } : {}),
    });
  }
  if (venue.kind === 'matchi') {
    const cfg = getMatchiVenue(venue.id);
    return cfg ? fetchMatchiSchedule(matchiScheduleUrl(cfg, dateYmd)) : { error: 'ukendt' };
  }
  const cfg = getBookliVenue(venue.id);
  return cfg ? fetchBookliTimelineForDate(dateYmd, cfg) : { error: 'ukendt' };
}

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); }),
  ]).finally(() => clearTimeout(timer));
}

async function venueSchedule(venue, dateYmd) {
  const key = `${venue.id}|${dateYmd}`;
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < MEMO_MS) return hit.data;
  const fallback = hit && Date.now() - hit.at < MEMO_FALLBACK_MS ? hit.data : null;
  let data = null;
  try {
    data = await withTimeout(fetchSchedule(venue, dateYmd), VENUE_TIMEOUT_MS);
  } catch (e) {
    if (fallback) return fallback;
    throw e;
  }
  if (!data || data.error) {
    console.warn('ledige-baner', venue.id, data?.error || 'tomt svar');
    return fallback || data;
  }
  if (memo.size > 300) memo.clear();
  memo.set(key, { at: Date.now(), data });
  return data;
}

/** Én linje pr. center: navn, afstand og de starttider, man kan booke. */
export function toFreeCourtsRow({ venue, km }, data, dateYmd, clock) {
  const base = {
    id: venue.id,
    name: venueDisplayName(venue),
    address: venueDisplayAddress(venue),
    indoor: venue.indoor === true,
    km: Math.round(km * 10) / 10,
    url: venueBookingUrl(venue, dateYmd),
  };
  if (!data || data.error) return { ...base, state: 'error', times: [] };
  // Datoen er den, vi spurgte om (Halbooking svarer uden en læsbar dato).
  const { courts, notice } = normalizeVenueSlots({ ...data, scheduleDate: dateYmd }, dateYmd, clock);
  const times = venueTimeSummary(courts).map((t) => ({
    time: t.time,
    courts: t.courts,
    url: venueBookingUrl(venue, dateYmd, t),
  }));
  return { ...base, state: notice || (times.length ? 'ok' : 'full'), times };
}

async function mapLimited(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}

export async function handleLedigeBaner(req, res) {
  setCorsHeaders(req, res);
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const rawUrl = req.url || '';
  const params = new URLSearchParams(rawUrl.includes('?') ? rawUrl.slice(rawUrl.indexOf('?') + 1) : '');
  const city = cityBySlug(params.get('by'));
  const today = DateTime.now().setZone(ZONE).startOf('day');
  const date = DateTime.fromISO(params.get('dato') || today.toISODate(), { zone: ZONE }).startOf('day');
  if (!city) {
    res.status(400).json({ error: 'Ukendt by' });
    return;
  }
  if (!date.isValid || date < today || date > today.plus({ days: MAX_DAYS_AHEAD })) {
    res.status(400).json({ error: 'Vælg en dag inden for de næste to uger.' });
    return;
  }
  if (!(await checkRateLimit(`${getClientIp(req)}:ledige`, 20, 60_000))) {
    res.status(429).json({ error: 'For mange forespørgsler. Prøv igen om et øjeblik.' });
    return;
  }

  const dateYmd = date.toISODate();
  const near = venuesNearCity(city, BANER_VENUES);
  const withTimes = near.filter((x) => venueShowsTimes(x.venue)).slice(0, MAX_VENUES);

  const venues = await mapLimited(withTimes, MAX_PARALLEL, async (x) => {
    try {
      return toFreeCourtsRow(x, await venueSchedule(x.venue, dateYmd), dateYmd);
    } catch (e) {
      console.warn('ledige-baner', x.venue.id, e?.message || e);
      return toFreeCourtsRow(x, null, dateYmd);
    }
  });

  // Fejlede alle, må svaret ikke blive hængende i cachen. Fejlede nogle, prøver vi snart igen.
  const failed = venues.filter((v) => v.state === 'error').length;
  const cache = failed === 0
    ? 'public, s-maxage=300, stale-while-revalidate=600'
    : failed === venues.length ? 'no-store' : 'public, s-maxage=60, stale-while-revalidate=300';
  res.setHeader('Cache-Control', cache);
  res.status(200).json({
    city: { slug: city.slug, name: city.name },
    date: dateYmd,
    fetchedAt: new Date().toISOString(),
    centreCount: near.length,
    venues,
  });
}

/**
 * GET /api/naermeste-by: gæt på den besøgendes by ud fra netforbindelsen (Vercel
 * sætter omtrentlige koordinater på forespørgslen). Kun byens navn sendes tilbage,
 * og intet gemmes.
 */
export function handleNaermesteBy(req, res) {
  setCorsHeaders(req, res);
  res.setHeader('Cache-Control', 'private, no-store');
  const h = req.headers || {};
  const city = h['x-vercel-ip-country'] === 'DK'
    ? nearestCity(h['x-vercel-ip-latitude'], h['x-vercel-ip-longitude'])
    : null;
  res.status(200).json({ slug: city?.slug || null });
}
