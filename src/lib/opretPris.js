/** Prisen skrives frit (ejeren 23. dec. 2026: "det kan jo være, det bliver 19 kr. pr. person"). */

export const PRICE_MAX = 5000;

/** Kun tal og ét komma med højst to decimaler, fx "62.5" bliver "62,5". */
export function cleanPrice(text) {
  const raw = String(text ?? '').replace(/\./g, ',').replace(/[^\d,]/g, '');
  const [whole, ...rest] = raw.split(',');
  const kr = whole.replace(/^0+(?=\d)/, '');
  if (Number(kr) >= PRICE_MAX) return String(PRICE_MAX);
  return rest.length ? `${kr || '0'},${rest.join('').slice(0, 2)}` : kr;
}

/** Tomt felt er gratis. */
export function priceNumber(text) {
  const n = parseFloat(String(text ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.min(PRICE_MAX, Math.round(n * 100) / 100) : 0;
}

export function priceText(value) {
  const n = priceNumber(value);
  if (n === 0) return 'Gratis';
  return `${n % 1 === 0 ? n : n.toFixed(2).replace('.', ',')} kr.`;
}

export const PAYMENT_WAYS = [
  { value: 'mobilepay', label: 'MobilePay' },
  { value: 'cash', label: 'På stedet' },
];

/** "Gratis" eller "62,50 kr. · MobilePay". */
export function priceWithPayment(price, payment) {
  const text = priceText(price);
  if (priceNumber(price) === 0) return text;
  return `${text} · ${PAYMENT_WAYS.find((w) => w.value === payment)?.label ?? 'MobilePay'}`;
}
