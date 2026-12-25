function pad2(n) {
  return String(n).padStart(2, '0')
}

function parseMatchDateParts(dateVal) {
  if (dateVal == null || dateVal === '') return null
  let s = String(dateVal).trim()
  const isoDateTime = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s]\d)/.exec(s)
  if (isoDateTime) {
    s = `${isoDateTime[1]}-${isoDateTime[2]}-${isoDateTime[3]}`
  }
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (ymd) {
    const y = parseInt(ymd[1], 10)
    const mo = parseInt(ymd[2], 10)
    const day = parseInt(ymd[3], 10)
    const d = new Date(y, mo - 1, day)
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== day) return null
    return { y, mo, day }
  }
  const dmy = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s)
  if (dmy) {
    const day = parseInt(dmy[1], 10)
    const mo = parseInt(dmy[2], 10)
    const y = parseInt(dmy[3], 10)
    const d = new Date(y, mo - 1, day)
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== day) return null
    return { y, mo, day }
  }
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return null
  return { y: d.getFullYear(), mo: d.getMonth() + 1, day: d.getDate() }
}

const DA_WEEKDAYS = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag']
const DA_MONTHS_SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

/** Kampkort: "Lørdag 20. maj" (ugedag + dag + kort måned). */
export function formatMatchDateHeadlineDa(dateVal) {
  const parts = parseMatchDateParts(dateVal)
  if (!parts) return dateVal == null || dateVal === '' ? '—' : String(dateVal).trim()
  const d = new Date(parts.y, parts.mo - 1, parts.day)
  const weekday = DA_WEEKDAYS[d.getDay()] || ''
  const month = DA_MONTHS_SHORT[parts.mo - 1] || ''
  // Forkortede maaneder faar punktum ("17. nov."), som datoerne andre steder i appen; "maj" er ikke forkortet.
  const label = `${weekday} ${parts.day}. ${month}${month && month !== 'maj' ? '.' : ''}`.trim()
  return label ? label.charAt(0).toUpperCase() + label.slice(1) : '—'
}

/**
 * Kort dag til lister: "i dag", "i morgen", ugedagen inden for en uge, ellers "16. dec.".
 * Samme ord på Hjem og Kampe, og datoen kan stå på én linje under klokkeslættet.
 */
export function relativeDayLabelDa(dateVal, todayYmd = copenhagenTodayYmd()) {
  const parts = parseMatchDateParts(dateVal)
  const today = parseMatchDateParts(todayYmd)
  if (!parts || !today) return ''
  const a = Date.UTC(parts.y, parts.mo - 1, parts.day)
  const diff = Math.round((a - Date.UTC(today.y, today.mo - 1, today.day)) / 86400000)
  if (diff === 0) return 'i dag'
  if (diff === 1) return 'i morgen'
  if (diff > 1 && diff < 7) return DA_WEEKDAYS[new Date(a).getUTCDay()] || ''
  const month = DA_MONTHS_SHORT[parts.mo - 1] || ''
  return `${parts.day}. ${month}${month && month !== 'maj' ? '.' : ''}`
}

/**
 * Prisen pr. spiller, som opretteren har sat: "85 kr. pr. person · MobilePay".
 * Gratis eller ingen pris giver null, så der ikke vises noget mærke.
 */
export function formatMatchPricePerPerson(row) {
  const price = Number(row?.price_per_person)
  if (!row || row.payment_method === 'free' || !Number.isFinite(price) || price <= 0) return null
  const amount = price % 1 === 0 ? `${price} kr.` : `${price.toFixed(2).replace('.', ',')} kr.`
  const how = row.payment_method === 'cash'
    ? ' · betales ved fremmøde'
    : row.payment_method === 'mobilepay' ? ' · MobilePay' : ''
  return `${amount} pr. person${how}`
}

/**
 * Kalenderdato i EU-stil: **dd.mm.yyyy** (altid med punktum — tydeligt forskellig fra ISO YYYY-MM-DD).
 * Understøtter YYYY-MM-DD fra DB og ISO med tid; undgår locale-forskelle i browseren.
 */
export function formatMatchDateDa(dateVal) {
  if (dateVal == null || dateVal === '') return '—'
  const parts = parseMatchDateParts(dateVal)
  if (!parts) return String(dateVal).trim()
  return `${pad2(parts.day)}.${pad2(parts.mo)}.${parts.y}`
}

/** Tid **tt:mm** (24 timer, kolon), fx "18:00". */
export function formatTimeSlotDa(timeVal) {
  if (timeVal == null || timeVal === '') return '—'
  const s = String(timeVal).trim()
  const m = /^(\d{1,2}):(\d{2})/.exec(s)
  if (!m) return s
  const h = Math.min(23, Math.max(0, parseInt(m[1], 10)))
  const min = Math.min(59, Math.max(0, parseInt(m[2], 10)))
  // Kolon som i resten af appen (2v2 viser "Kl. 18:00")
  return `${pad2(h)}:${pad2(min)}`
}

/** "I dag kl. 19:30", "I morgen kl. 10:00", "Onsdag kl. 10:00" eller "Ons. 25. nov. kl. 10:00". */
export function dayAndTimeDa(dateStr, timeStr) {
  if (!dateStr) return '';
  const d = new Date(`${String(dateStr).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const diff = Math.round((d - today) / 86400000);
  let day;
  if (diff === 0) day = 'I dag';
  else if (diff === 1) day = 'I morgen';
  else if (diff > 1 && diff < 7) {
    const w = d.toLocaleDateString('da-DK', { weekday: 'long' });
    day = w.charAt(0).toUpperCase() + w.slice(1);
  } else {
    const w = d.toLocaleDateString('da-DK', { weekday: 'short', day: 'numeric', month: 'short' });
    day = w.charAt(0).toUpperCase() + w.slice(1);
  }
  const t = String(timeStr || '').slice(0, 5);
  return /^\d{2}:\d{2}$/.test(t) ? `${day} kl. ${t}` : day;
}

/** ELO fra profil-række (fallback når historik ikke er hentet). */
export function eloOf(p) {
  const v = Number(p?.elo_rating);
  return Number.isFinite(v) ? Math.round(v) : 1000;
}

export function fmtClock(t) {
  if (t == null || t === '') return '';
  return String(t).slice(0, 5);
}

/** Viser "20:00–22:00" når time_end findes, ellers kun starttid. */
export function matchTimeLabel(m) {
  const a = fmtClock(m.time);
  const b = m.time_end ? fmtClock(m.time_end) : '';
  if (a && b) return `${a}–${b}`;
  return a || '—';
}

/** Kalenderdato i København som YYYY-MM-DD (til filtrering af kommende events). */
export function copenhagenTodayYmd(now = new Date()) {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Copenhagen' });
}

export function timeToMinutes(hhmm) {
  const s = fmtClock(hhmm);
  const [h, min] = s.split(':').map((x) => parseInt(x, 10));
  if (!Number.isFinite(h) || !Number.isFinite(min)) return NaN;
  return h * 60 + min;
}

/** Nyeste afsluttede kamp først: resultat-tidsstempel, ellers kamp dato+tid. */
export function matchCompletedSortMs(m, resultsByMatchId) {
  const mr = resultsByMatchId[m.id];
  const ts = mr?.updated_at || mr?.created_at;
  if (ts) {
    const n = new Date(ts).getTime();
    if (Number.isFinite(n)) return n;
  }
  const d = m.date || '1970-01-01';
  const t = fmtClock(m.time) || '00:00';
  const n = new Date(`${d}T${t}:00`).getTime();
  return Number.isFinite(n) ? n : 0;
}
