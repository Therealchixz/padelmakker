/**
 * Ligaens tre datoer: sidste tilmelding, start og slut. Flytter man den ene, følger de andre med,
 * så rækkefølgen altid passer (ejeren 27. sep. 2026: frist, start og slut kunne skabe forvirring).
 *
 * Ren logik uden supabase, så den kan testes fra node.
 */
import { addDays } from './opretTid.js';

export const SEASON_WEEKS = [4, 6, 8];
const WEEK = 7;

export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Forslaget, når formularen åbner: hold har to uger til at melde sig, og ligaen varer seks uger. */
export function newLeagueDates(today) {
  const start = addDays(today, 3 * WEEK);
  return { deadline: addDays(start, -WEEK), start, end: addDays(start, 6 * WEEK) };
}

/**
 * @param {{ deadline: string, start: string, end: string }} dates
 * @param {'deadline' | 'start' | 'end'} which
 * @param {string} ymd
 */
export function moveLeagueDate(dates, which, ymd) {
  if (which === 'end') return { ...dates, end: ymd };
  const start = which === 'start' ? ymd : ymd > dates.start ? addDays(ymd, WEEK) : dates.start;
  const deadline = which === 'deadline' ? ymd : dates.deadline > start ? start : dates.deadline;
  // Ligaen varer lige så længe som før, når starten flyttes.
  return { deadline, start, end: addDays(start, daysBetween(dates.start, dates.end)) };
}

/** Den første dag, der kan vælges. Ligaen skal vare mindst en dag. */
export const firstLeagueDay = (dates, which, today) => (which === 'end' ? addDays(dates.start, 1) : today);

/** "6 uger", "1 uge" eller "10 dage". */
export function seasonLengthLabel(start, end) {
  const days = daysBetween(start, end);
  if (days % WEEK !== 0) return `${days} ${days === 1 ? 'dag' : 'dage'}`;
  return `${days / WEEK} ${days === WEEK ? 'uge' : 'uger'}`;
}
