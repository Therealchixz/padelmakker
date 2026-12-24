import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { MAP_COLORS, PIN_SOURCE, mapStyle } from '../../src/lib/mapStyle.js';
import { boundsOf, framePins, groupPins, initials, spreadPins, worldPx } from '../../src/lib/mapPins.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const AALBORG = { latitude: 57.048, longitude: 9.9187 };
const inTown = (n, town = AALBORG) => Array.from({ length: n }, (_, i) => ({ id: `s${String(i).padStart(2, '0')}`, ...town }));
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lng - b.lng) * 111.2 * Math.cos((57 * Math.PI) / 180));

test('kortets udseende er gyldigt i lyst og mørkt', () => {
  for (const theme of ['light', 'dark']) assert.deepEqual(validateStyleMin(mapStyle(theme)), [], theme);
  assert.deepEqual(Object.keys(MAP_COLORS.light), Object.keys(MAP_COLORS.dark));
});

test('fladen bag kortet har samme farve som landet, så der ikke er et blink, mens det henter', () => {
  const css = read('src/styles/variables.css');
  assert.ok(css.includes(`--pm-map-land:    ${MAP_COLORS.light.land};`));
  assert.ok(css.includes(`--pm-map-land:    ${MAP_COLORS.dark.land};`));
});

test('bynavnene viger for mærkerne: mærkerne får plads først, og de overlever et skift af tema', () => {
  const pins = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [9.9, 57] }, properties: {} }] };
  const style = mapStyle('dark', pins);
  assert.equal(style.layers.at(-1).id, PIN_SOURCE); // det øverste lag placeres først
  assert.equal(style.sources[PIN_SOURCE].data, pins);
  for (const id of ['storby', 'koebstad', 'landsby']) {
    const spots = style.layers.find((l) => l.id === id).layout['text-variable-anchor-offset'];
    assert.ok(spots.length > 2, id);
  }
  assert.match(read('src/components/PmMap.jsx'), /map\.setStyle\(mapStyle\(currentTheme\(\), view\.pins\)\)/);
});

test('spillere i samme by spredes, og ingen flytter sig, når rækkefølgen er en anden', () => {
  const a = spreadPins(inTown(12));
  const b = spreadPins([...inTown(12)].reverse());
  assert.deepEqual(a, b);
  for (let i = 0; i < a.length; i += 1) {
    assert.ok(km(a[i], { lat: AALBORG.latitude, lng: AALBORG.longitude }) < 3, 'stadig i byen');
    for (let j = 0; j < i; j += 1) assert.ok(km(a[i], a[j]) > 0.7, `${i} og ${j} ligger for tæt`);
  }
});

test('ingen spiller lægges oven i din egen prik, og spillere uden placering springes over', () => {
  const me = { lat: AALBORG.latitude + 0.006, lng: AALBORG.longitude };
  const pins = spreadPins([...inTown(10), { id: 'x' }, null], me);
  assert.equal(pins.length, 10);
  for (const p of pins) assert.ok(km(p, me) >= 0.59);
});

test('to postnumre tæt på hinanden får ikke spillerne oven i hinanden, og forslagene ligger inderst', () => {
  const next = { latitude: AALBORG.latitude + 0.001, longitude: AALBORG.longitude + 0.003 };
  const pins = spreadPins([
    ...inTown(15).map((p) => ({ ...p, kind: 'andre' })),
    ...inTown(6, next).map((p) => ({ ...p, id: `n${p.id}`, kind: 'forslag' })),
  ]);
  assert.equal(pins.length, 21);
  for (let i = 0; i < pins.length; i += 1) for (let j = 0; j < i; j += 1) assert.ok(km(pins[i], pins[j]) >= 0.59);
  assert.ok(pins.slice(0, 6).every((p) => p.kind === 'forslag'));
});

test('mærker samles til et tal, når man zoomer ud, og ingen forsvinder', () => {
  const pins = spreadPins(inTown(20));
  assert.equal(groupPins(pins, 13).length, 20);
  const far = groupPins(pins, 7);
  assert.equal(far.length, 1);
  assert.equal(far[0].pins.length, 20);
  for (const zoom of [8, 9, 10, 11, 12]) {
    const groups = groupPins(pins, zoom);
    assert.equal(groups.flatMap((g) => g.pins).length, 20, `zoom ${zoom}`);
    // Tallet står, hvor den første (den vigtigste) står.
    for (const g of groups) assert.deepEqual([g.lat, g.lng], [g.pins[0].lat, g.pins[0].lng]);
  }
});

test('to steder ligger det rigtige antal pixels fra hinanden', () => {
  const [a, b] = [worldPx({ lat: 0, lng: 0 }, 0), worldPx({ lat: 0, lng: 180 }, 0)];
  assert.deepEqual([a.x, a.y, b.x], [256, 256, 512]);
  assert.ok(worldPx({ lat: 57, lng: 0 }, 0).y < 256);
});

test('kortet åbner på byen og ikke på hele landsdelen', () => {
  const me = { lat: 57.048, lng: 9.9187 };
  const near = spreadPins(inTown(4));
  const hjoerring = { id: 'h', lat: 57.464, lng: 9.982 };
  const koebenhavn = { id: 'k', lat: 55.676, lng: 12.568 };
  assert.deepEqual(framePins(me, [...near, hjoerring, koebenhavn]).map((p) => p.id).sort(), near.map((p) => p.id).sort());
  // Det bedste match skal altid kunne ses, og er der få tæt på, kommer de nærmeste med.
  assert.ok(framePins(me, [...near, { ...hjoerring, kind: 'best' }]).some((p) => p.id === 'h'));
  assert.deepEqual(framePins(me, [hjoerring, koebenhavn]).map((p) => p.id), ['h']);
  assert.deepEqual(framePins(me, []), []);
  // Mange i den samme by: kun de nærmeste forslag bestemmer, hvor tæt på kortet åbner.
  const many = spreadPins(inTown(40).map((p, i) => ({ ...p, kind: i === 30 ? 'best' : i > 20 ? 'forslag' : 'andre' })));
  const shown = framePins(me, many);
  assert.ok(shown.length <= 8);
  assert.ok(shown.every((p) => p.kind !== 'andre') && shown.some((p) => p.kind === 'best'));
  assert.deepEqual(boundsOf([{ lat: 1, lng: 4 }, { lat: 3, lng: 2 }]), [[2, 1], [4, 3]]);
});

test('initialer', () => {
  assert.equal(initials('Anna Eksempel Testesen'), 'AT');
  assert.equal(initials('  bo '), 'B');
  assert.equal(initials(''), '?');
});

test('der er kun ét kort i appen, og sikkerhedsreglerne lader det hente', () => {
  const files = readdirSync(join(root, 'src'), { recursive: true }).filter((f) => /\.(jsx?|tsx?|css)$/.test(f));
  const engine = files.filter((f) => /from 'maplibre-gl|import\('maplibre-gl/.test(read(`src/${f}`)));
  assert.deepEqual(engine, ['lib/mapLibrary.js']);
  assert.deepEqual(files.filter((f) => /leaflet/i.test(read(`src/${f}`))), []);
  for (const f of ['src/components/MakkerMap.jsx', 'src/components/BanerVenueMap.jsx', 'src/components/CourtsMap.jsx', 'src/components/kampe/VenueHeroMap.jsx']) {
    assert.match(read(f), /<PmMap/, f);
    assert.match(read(f), /onFail=/, f);
  }
  const csp = JSON.parse(read('vercel.json')).headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy').value;
  assert.match(csp, /connect-src [^;]*https:\/\/tiles\.openfreemap\.org/);
  assert.match(csp, /worker-src 'self'/);
  assert.match(JSON.stringify(mapStyle('light')), /https:\/\/tiles\.openfreemap\.org/);
});

test('kilden til kortet står på alle kort', () => {
  const map = read('src/components/PmMap.jsx');
  assert.match(map, /openstreetmap\.org\/copyright/);
  assert.match(map, /openmaptiles\.org/);
});

test('et træk på kortet flytter kortet og går ikke tilbage', () => {
  assert.match(read('src/lib/swipeBack.js'), /TAKEN = '[^']*(?:'[^']*')*[^;]*\.maplibregl-interactive/);
});
