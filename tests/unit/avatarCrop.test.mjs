/** "Tilpas billedet" (ejeren 24. dec. 2026): appen skar selv noget af profilbilledet. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MAX_ZOOM, clampView, drawBox, edgeColor, shownSize, sliderToZoom, wholeZoom, zoomAt, zoomToSlider,
} from '../../src/lib/avatarCrop.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const RACKET = { width: 556, height: 930 };
const WIDE = { width: 4032, height: 3024 };
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what || ''} ${a} ≠ ${b}`);

test('billedet starter med at fylde cirklen ud', () => {
  assert.equal(shownSize(RACKET, 1).w, 1);
  assert.equal(shownSize(WIDE, 1).h, 1);
});

test('"Vis hele billedet" har også hjørnerne med i cirklen', () => {
  for (const image of [RACKET, WIDE, { width: 512, height: 512 }]) {
    const { w, h } = shownSize(image, wholeZoom(image));
    near(Math.hypot(w, h), 1);
  }
});

test('fylder billedet cirklen, kan man ikke trække en tom kant ind', () => {
  const view = clampView(RACKET, { zoom: 1, x: 5, y: 5 });
  assert.equal(view.x, 0);
  const box = drawBox(RACKET, view, 512);
  near(box.top, 0, 'toppen');
  near(clampView(RACKET, { zoom: 1, x: 0, y: -5 }).y, -(930 / 556 - 1) / 2);
});

test('er billedet zoomet ud, bliver det inde i rammen', () => {
  const zoom = wholeZoom(RACKET);
  const box = drawBox(RACKET, clampView(RACKET, { zoom, x: 9, y: 9 }), 512);
  near(box.left + box.width, 512);
  near(box.top + box.height, 512);
  assert.ok(box.left > 0 && box.top > 0);
});

test('zoom holder fast i det, der er under fingrene, og går ikke ud over grænserne', () => {
  const at = { x: 0.2, y: -0.1 };
  const from = { zoom: 1, x: 0.05, y: 0.1 };
  const to = zoomAt(WIDE, from, 2, at);
  near((at.x - from.x) / from.zoom, (at.x - to.x) / to.zoom);
  near((at.y - from.y) / from.zoom, (at.y - to.y) / to.zoom);
  assert.equal(zoomAt(WIDE, from, 99).zoom, MAX_ZOOM);
  assert.equal(clampView(WIDE, { zoom: 0.01, x: 0, y: 0 }).zoom, wholeZoom(WIDE));
});

test('skyderen passer med zoomet i begge ender', () => {
  assert.equal(zoomToSlider(RACKET, wholeZoom(RACKET)), 0);
  assert.equal(zoomToSlider(RACKET, MAX_ZOOM), 100);
  assert.equal(zoomToSlider(RACKET, sliderToZoom(RACKET, 37)), 37);
});

test('den tomme plads får farven fra billedets kant', () => {
  const size = 4;
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  for (const i of [5, 6, 9, 10]) data.set([0, 0, 0, 255], i * 4); // midten er sort, kanten hvid
  assert.equal(edgeColor(data, size), 'rgb(255, 255, 255)');
});

test('profilen og oprettelsen får kun det tilpassede billede', () => {
  const picker = read('src/components/AvatarPicker.jsx');
  assert.match(picker, /setPicked\(file\);/);
  assert.match(picker, /<AvatarCropper[\s\S]*onDone=\{\(file\) => \{ setPicked\(null\); onFileSelect\?\.\(file\); \}\}/);
  for (const page of ['src/dashboard/ProfileEditPage.jsx', 'src/components/opret/ProfilTrin.jsx']) assert.match(read(page), /<AvatarPicker/);
  const cropper = read('src/components/AvatarCropper.jsx');
  assert.match(cropper, /data-no-sheet-drag/);
  assert.match(cropper, /Vis hele billedet/);
  assert.match(read('src/styles/avatar-cropper.css'), /touch-action: none;/);
});
