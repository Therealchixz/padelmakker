/**
 * Listerne på Kampe er delt op efter dag ("I dag", "I morgen", "Torsdag 24. december"),
 * så man læser dem som en kalender (ejeren 22. dec. 2026: "kampe siden virker lidt
 * forvirrende"). Rene funktioner, så de kan testes.
 */
import { DateTime } from 'luxon';
import { copenhagenTodayYmd } from './matchDisplayUtils.js';

const ymdOf = (value) => {
  const s = String(value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && DateTime.fromISO(s).isValid ? s : '';
};

function dayDiff(ymd, todayYmd) {
  return Math.round(DateTime.fromISO(ymd).diff(DateTime.fromISO(todayYmd), 'days').days);
}

/** "I dag", "I morgen", "I går" eller "Torsdag 24. december" (med årstal, når det ikke er i år). */
export function dayHeading(value, todayYmd = copenhagenTodayYmd()) {
  const ymd = ymdOf(value);
  if (!ymd) return 'Dato ikke valgt';
  const diff = dayDiff(ymd, todayYmd);
  if (diff === 0) return 'I dag';
  if (diff === 1) return 'I morgen';
  if (diff === -1) return 'I går';
  // Omkring nytår er "2. januar" tydeligt nok; årstallet er kun til det, der er langt væk.
  const far = ymd.slice(0, 4) !== todayYmd.slice(0, 4) && Math.abs(diff) > 60;
  const text = DateTime.fromISO(ymd).setLocale('da').toFormat(far ? 'cccc d. LLLL yyyy' : 'cccc d. LLLL');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "om 3 dage", når dagen ikke allerede siger det selv ("I dag", "I morgen"). */
export function dayDistance(value, todayYmd = copenhagenTodayYmd()) {
  const ymd = ymdOf(value);
  if (!ymd) return '';
  const diff = dayDiff(ymd, todayYmd);
  return diff > 1 ? `om ${diff} dage` : '';
}

/**
 * Deler en liste op i dage. Rækkefølgen er den, listen allerede har (sorter først).
 *
 * @template T
 * @param {T[]} items
 * @param {(item: T) => unknown} getDate
 * @param {string} [todayYmd]
 * @returns {{ key: string, label: string, note: string, items: T[] }[]}
 */
export function groupByDay(items, getDate, todayYmd = copenhagenTodayYmd()) {
  const groups = new Map();
  for (const item of items || []) {
    const ymd = ymdOf(getDate(item));
    if (!groups.has(ymd)) {
      groups.set(ymd, { key: ymd || 'uden-dato', label: dayHeading(ymd, todayYmd), note: dayDistance(ymd, todayYmd), items: [] });
    }
    groups.get(ymd).items.push(item);
  }
  return [...groups.values()];
}

/** Sorteringsnøgle "2026-12-24 19:00"; uden dato sidst. */
export function whenKey(date, time) {
  const ymd = ymdOf(date);
  if (!ymd) return '9999-99-99';
  const clock = /^(\d{1,2})[:.](\d{2})/.exec(String(time || ''));
  return `${ymd} ${clock ? `${clock[1].padStart(2, '0')}:${clock[2]}` : '99:99'}`;
}
