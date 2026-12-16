/**
 * Tal med det rigtige ental eller flertal: "1 kamp", "2 kampe", "0 kampe".
 * Bruges, så der aldrig står "1 kampe" eller "1 spillere" i appen.
 */
export function countLabel(n, one, many) {
  const num = Number(n);
  const safe = Number.isFinite(num) ? num : 0;
  return `${safe} ${safe === 1 ? one : many}`;
}

export function kampeCount(n) {
  return countLabel(n, 'kamp', 'kampe');
}
