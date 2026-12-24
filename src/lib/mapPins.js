/** Reglerne for spillerne på kortet: hvor de står, hvornår de samles, og hvad man ser først. */

/** Ét felt på kortet er 512 px ved zoom 0. */
const WORLD_PX = 512;
/** Ca. 500 m. Den midterste plads er tom, så byens navn kan stå der. */
const STEP_DEG = 0.0045;
/** Bredere end høj: kortet ligger ned, og byens navn skal kunne stå i midten. */
const WIDER = 1.4;
const GOLDEN_ANGLE = 2.399963;
const CLEAR_KM = 0.6;

const rad = (deg) => (deg * Math.PI) / 180;

/** Det bedste match først, så forslagene, så de andre spillere i nærheden. */
const RANK = { best: 0, forslag: 1, andre: 2 };
export const pinRank = (pin) => RANK[pin?.kind] ?? RANK.forslag;

/** Afstand i km, nøjagtig nok inden for Danmark. */
const kmBetween = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lng - b.lng) * 111.2 * Math.cos(rad(a.lat)));

/** Et steds plads på et helt verdenskort i pixels, så to steder kan måles mod hinanden. */
export function worldPx({ lat, lng }, zoom) {
  const size = WORLD_PX * 2 ** zoom;
  const s = Math.sin(rad(lat));
  return { x: ((lng + 180) / 360) * size, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size };
}

/** Plads nummer `n` i en spiral om `center`. */
function spiralSpot({ lat, lng }, n) {
  const r = STEP_DEG * Math.sqrt(n + 2);
  const angle = n * GOLDEN_ANGLE + 0.6;
  return { lat: lat + Math.sin(angle) * r, lng: lng + (Math.cos(angle) * r * WIDER) / Math.cos(rad(lat)) };
}

/**
 * Vi kender kun byen, ikke adressen, så alle i samme by har den samme placering. De spredes i en
 * spiral om byens midte med forslagene inderst. Ellers følger pladsen spillerens id, så ingen
 * hopper, fordi listen kommer i en anden rækkefølge. Er en plads taget af dig selv eller en
 * spiller fra nabobyen, springes den over.
 *
 * @template {{ id: any, latitude?: any, longitude?: any }} T
 * @param {T[]} players
 * @param {{ lat: number, lng: number } | null} [me]
 * @returns {(T & { lat: number, lng: number })[]}
 */
export function spreadPins(players, me = null) {
  const taken = me ? [me] : [];
  const nextInTown = new Map();
  return (players || [])
    .filter((p) => p?.latitude != null && p?.longitude != null)
    .sort((a, b) => pinRank(a) - pinRank(b) || (String(a.id) < String(b.id) ? -1 : 1))
    .map((p) => {
      const town = { lat: Number(p.latitude), lng: Number(p.longitude) };
      const key = `${town.lat},${town.lng}`;
      let n = nextInTown.get(key) || 0;
      let at = spiralSpot(town, n);
      while (taken.some((t) => kmBetween(t, at) < CLEAR_KM)) {
        n += 1;
        at = spiralSpot(town, n);
      }
      nextInTown.set(key, n + 1);
      taken.push(at);
      return { ...p, ...at };
    });
}

/**
 * Mærker, der ellers ville ligge oven i hinanden, samles til ét med et tal. De første i listen
 * bestemmer, hvor tallet står.
 *
 * @template {{ lat: number, lng: number }} T
 * @param {T[]} pins
 * @param {number} zoom
 * @param {number} [gap] så tæt må to mærker stå (px)
 * @returns {{ lat: number, lng: number, pins: T[] }[]}
 */
export function groupPins(pins, zoom, gap = 34) {
  const groups = [];
  for (const pin of pins) {
    const at = worldPx(pin, zoom);
    const near = groups.find((g) => Math.hypot(g.at.x - at.x, g.at.y - at.y) < gap);
    if (near) near.pins.push(pin);
    else groups.push({ at, lat: pin.lat, lng: pin.lng, pins: [pin] });
  }
  return groups.map(({ lat, lng, pins: members }) => ({ lat, lng, pins: members }));
}

const NEAR_KM = 12;
const AT_LEAST = 3;
const AT_MOST = 7;
const TOO_FAR_KM = 70;

/**
 * Det første udsnit: dig, det bedste match og de nærmeste forslag. Bor en enkelt langt væk, eller
 * er der mange i byen, må de ikke trække kortet ud, så man kun ser tal. Er der næsten ingen tæt
 * på, kommer de nærmeste med.
 */
export function framePins(me, pins) {
  const byDistance = pins
    .map((pin) => ({ pin, km: kmBetween(me, pin) }))
    .filter((x) => x.km <= TOO_FAR_KM)
    .sort((a, b) => a.km - b.km);
  const chosen = new Set([
    ...byDistance.filter((x) => x.pin.kind === 'best'),
    ...byDistance.filter((x) => x.km <= NEAR_KM && pinRank(x.pin) <= RANK.forslag).slice(0, AT_MOST),
  ]);
  for (const x of byDistance) {
    if (chosen.size >= AT_LEAST) break;
    chosen.add(x);
  }
  return [...chosen].map((x) => x.pin);
}

/** @returns {[[number, number], [number, number]]} hjørnerne [vest, syd], [øst, nord] */
export function boundsOf(points) {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  return [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]];
}

/** "Anna Eksempel Testesen" bliver til "AT". */
export function initials(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}
