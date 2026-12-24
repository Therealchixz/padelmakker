/**
 * Regnestykkerne bag "Tilpas billedet": hvor stort billedet vises i den runde ramme, og hvor langt
 * det må flyttes. Alt regnes i rammens bredde (1 = hele cirklen), så det passer på alle skærme, og
 * så den gemte fil bliver præcis det, man så.
 *
 * En visning er `{ zoom, x, y }`. Zoom 1: billedet fylder lige cirklen ud. `x` og `y` er, hvor langt
 * billedets midte er flyttet fra cirklens midte.
 */

export const MAX_ZOOM = 4;

/** Billedets bredde og højde i rammen. */
export function shownSize({ width, height }, zoom) {
  const short = Math.min(width, height) || 1;
  return { w: (width / short) * zoom, h: (height / short) * zoom };
}

/** Så langt kan man zoome ud: også hjørnerne er inde i cirklen, så intet er skåret af. */
export function wholeZoom({ width, height }) {
  return Math.min(width, height) / Math.hypot(width, height);
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Fylder billedet mere end rammen, må der ikke komme en tom kant. Er det mindre, bliver det i rammen. */
export function limits(image, zoom) {
  const { w, h } = shownSize(image, zoom);
  return { x: Math.abs(w - 1) / 2, y: Math.abs(h - 1) / 2 };
}

export function clampView(image, view) {
  const zoom = clamp(view.zoom, wholeZoom(image), MAX_ZOOM);
  const max = limits(image, zoom);
  return { zoom, x: clamp(view.x, -max.x, max.x), y: clamp(view.y, -max.y, max.y) };
}

/** Zoom ind på et punkt, så det, der er under fingrene, bliver under fingrene. */
export function zoomAt(image, view, zoom, at = { x: 0, y: 0 }) {
  const next = clamp(zoom, wholeZoom(image), MAX_ZOOM);
  const grow = next / view.zoom;
  return { zoom: next, x: at.x - (at.x - view.x) * grow, y: at.y - (at.y - view.y) * grow };
}

/** Skyderen går fra 0 til 100, og hvert ryk føles lige stort. */
export function zoomToSlider(image, zoom) {
  const min = Math.log(wholeZoom(image));
  return Math.round(((Math.log(zoom) - min) / (Math.log(MAX_ZOOM) - min)) * 100);
}

export function sliderToZoom(image, value) {
  const min = Math.log(wholeZoom(image));
  return Math.exp(min + (Number(value) / 100) * (Math.log(MAX_ZOOM) - min));
}

/** Hvor billedet skal tegnes på et kvadrat med siden `px`. */
export function drawBox(image, view, px) {
  const { w, h } = shownSize(image, view.zoom);
  return { left: (0.5 + view.x - w / 2) * px, top: (0.5 + view.y - h / 2) * px, width: w * px, height: h * px };
}

/** Gennemsnittet af kanten på et lille billede (rgba-tal), så den tomme plads falder i med billedet. */
export function edgeColor(data, size) {
  const sum = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < size * size; i += 1) {
    const col = i % size;
    const row = Math.floor(i / size);
    if (col > 0 && col < size - 1 && row > 0 && row < size - 1) continue;
    for (let c = 0; c < 3; c += 1) sum[c] += data[i * 4 + c];
    count += 1;
  }
  return `rgb(${sum.map((s) => Math.round(s / count)).join(', ')})`;
}
