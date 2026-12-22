const DA_MONTHS_SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

/** "2026-12-25" → { day: 25, mon: 'dec' } til venstre side af kortet, når der ikke er et klokkeslæt. */
export function listDateParts(dateVal) {
  if (!dateVal) return null;
  const d = new Date(`${String(dateVal).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return { day: d.getDate(), mon: DA_MONTHS_SHORT[d.getMonth()] };
}
