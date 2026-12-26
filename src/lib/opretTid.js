/**
 * Dag og tid, når man opretter en kamp, en turnering eller en liga (forslag B, ejeren 23. dec. 2026).
 *
 * Reglerne er ejerens: tiden starter tættest på nu ("den skal vel vises tættest på det tidspunkt, man
 * prøver at lave en booking på"), og man kan vælge en dag langt ude i fremtiden.
 *
 * Ren logik uden React og Supabase, så den kan testes fra node.
 */

export const FIRST_START = 6 * 60;
export const LAST_START = 23 * 60 + 30;
export const SLOT_MINUTES = 30;

export const MONTHS = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
const MONTHS_SHORT = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'];
const WEEKDAYS = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
/** Ugen starter mandag. */
export const WEEKDAY_HEADS = ['ma', 'ti', 'on', 'to', 'fr', 'lø', 'sø'];

const DAY_MS = 86_400_000;
const pad = (n) => String(n).padStart(2, '0');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function parseYmd(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
}
const toYmd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

export function addDays(ymd, days) {
  const d = parseYmd(ymd);
  return d ? toYmd(new Date(d.getTime() + days * DAY_MS)) : '';
}

/** Minutter siden midnat, fx "19:30" = 1170. */
export function toMinutes(time) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(time || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}
export const toClock = (minutes) => `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
export const endClock = (time, duration) => toClock(toMinutes(time) + Number(duration || 0));

/** Dansk tid lige nu: { today: "2026-12-23", minutes: 853 }. */
export function danishNow(now = new Date()) {
  const [date, time] = now.toLocaleString('sv-SE', { timeZone: 'Europe/Copenhagen' }).split(' ');
  return { today: date, minutes: toMinutes(time) };
}

/** Den første halve time, der ikke er begyndt. Null, når der ikke er flere i dag. */
function nextSlotToday(minutes) {
  const slot = Math.max(FIRST_START, (Math.floor(minutes / SLOT_MINUTES) + 1) * SLOT_MINUTES);
  return slot <= LAST_START ? slot : null;
}

/** Den tid, formularen starter på: næste halve time i dag, eller i morgen kl. 6, når dagen er gået. */
export function nextStart(now = new Date()) {
  const { today, minutes } = danishNow(now);
  const slot = nextSlotToday(minutes);
  return slot == null
    ? { date: addDays(today, 1), time: toClock(FIRST_START) }
    : { date: today, time: toClock(slot) };
}

/** De starttider, man kan vælge på en dag. I dag kun dem, der ikke er gået. */
export function startTimesOn(ymd, now = new Date()) {
  const { today, minutes } = danishNow(now);
  if (ymd < today) return [];
  const first = ymd === today ? nextSlotToday(minutes) : FIRST_START;
  if (first == null) return [];
  const out = [];
  for (let t = first; t <= LAST_START; t += SLOT_MINUTES) out.push(toClock(t));
  return out;
}

/** Skift dag og behold klokkeslættet. Er det allerede gået i dag, bruges den første ledige tid. */
export function moveToDay(ymd, time, now = new Date()) {
  const times = startTimesOn(ymd, now);
  return { date: ymd, time: times.length === 0 || times.includes(time) ? time : times[0] };
}

export const hasStarted = (ymd, time, now = new Date()) => !startTimesOn(ymd, now).includes(time);

/* ── Kalenderen ── */

export function monthOf(ymd) {
  const d = parseYmd(ymd);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}
export function shiftMonth({ year, month }, by) {
  const d = new Date(Date.UTC(year, month + by, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}
export const monthTitle = ({ year, month }) => `${cap(MONTHS[month])} ${year}`;
export const isSameMonth = (a, b) => a.year === b.year && a.month === b.month;

/** Månedens dage. `column` er 1 for mandag og 7 for søndag. */
export function monthDays({ year, month }) {
  const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(year, month, i + 1));
    return {
      ymd: toYmd(d),
      day: i + 1,
      column: ((d.getUTCDay() + 6) % 7) + 1,
      label: `${WEEKDAYS[d.getUTCDay()]} den ${i + 1}. ${MONTHS[month]} ${year}`,
    };
  });
}

/* ── Tekster ── */

/** "15. jan.", og med årstal, når dagen er så langt væk, at den kan misforstås. */
export function shortDay(ymd, now = new Date()) {
  const d = parseYmd(ymd);
  if (!d) return '';
  const away = (d - parseYmd(danishNow(now).today)) / DAY_MS;
  const year = Math.abs(away) > 300 ? ` ${d.getUTCFullYear()}` : '';
  return `${d.getUTCDate()}. ${MONTHS_SHORT[d.getUTCMonth()]}${year}`;
}

/** 0 er søndag, 6 er lørdag. */
export const weekdayOf = (ymd) => parseYmd(ymd).getUTCDay();

/** "fredag 15. jan." */
export const longDay = (ymd, now = new Date()) => `${WEEKDAYS[weekdayOf(ymd)]} ${shortDay(ymd, now)}`;

/** "I dag", "I morgen" eller "Fre. 15. jan." */
export function dayText(ymd, now = new Date()) {
  const { today } = danishNow(now);
  if (ymd === today) return 'I dag';
  if (ymd === addDays(today, 1)) return 'I morgen';
  const d = parseYmd(ymd);
  return d ? `${cap(WEEKDAYS[d.getUTCDay()].slice(0, 3))}. ${shortDay(ymd, now)}` : '';
}

/** "Fredags-Americano": et navn, man kan bruge, som det er. */
export function suggestedName(ymd, format) {
  const d = parseYmd(ymd);
  return d ? `${cap(WEEKDAYS[d.getUTCDay()])}s-${format}` : format;
}

/** "2 t 42 min", "2 timer", "45 min". */
export function spanText(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  if (m) return `${h} t ${m} min`;
  return `${h} ${h === 1 ? 'time' : 'timer'}`;
}
