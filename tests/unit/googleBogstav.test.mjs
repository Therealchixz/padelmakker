import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { looksLikeLetterPicture } from '../../src/lib/googleLetterPicture.js';

// Ejeren 25. dec. 2026: "Hvorfor er der nogle der har 1 bogstav i deres billede og en har 2?"
const N = 48;
const picture = (at) => {
  const d = [];
  for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) d.push(...at(x, y), 255);
  return d;
};
const blend = (bg, t) => bg.map((v) => Math.round(v + t * (255 - v)));
/** Et "I": en hvid streg med bløde kanter midt på en flad farve. */
const letter = (bg) => picture((x, y) => (y < 14 || y > 33 ? bg : x === 23 || x === 24 ? [255, 255, 255] : x === 22 || x === 25 ? blend(bg, 0.5) : bg));

test('et hvidt bogstav på en flad farve er Googles eget billede', () => {
  for (const bg of [[0, 151, 167], [123, 31, 162], [0, 77, 64], [69, 90, 100], [244, 81, 30], [120, 144, 156]]) {
    assert.equal(looksLikeLetterPicture(letter(bg)), true, String(bg));
  }
  // Nogle browsere ændrer farverne en lille smule, når man læser dem.
  assert.equal(looksLikeLetterPicture(letter([0, 151, 167]).map((v, i) => (i % 4 === 3 ? v : Math.max(0, Math.min(255, v + (i % 3) - 1))))), true);
});

test('et rigtigt billede bliver altid stående', () => {
  const bg = [0, 151, 167];
  assert.equal(looksLikeLetterPicture(picture((x, y) => [x * 5, y * 5, (x + y) * 2])), false, 'foto');
  assert.equal(looksLikeLetterPicture(picture(() => bg)), false, 'kun en farve');
  assert.equal(looksLikeLetterPicture(picture(() => [255, 255, 255])), false, 'helt hvidt');
  assert.equal(looksLikeLetterPicture(picture((x) => (x < 16 ? [255, 255, 255] : bg))), false, 'stort hvidt felt');
  assert.equal(looksLikeLetterPicture(picture((x, y) => (Math.hypot(x - 24, y - 24) < 8 ? [230, 180, 150] : bg))), false, 'et ansigt på ensfarvet bund');
  assert.equal(looksLikeLetterPicture([]), false);
});

test('oprettelsen spørger først, om det er et rigtigt billede', async () => {
  const s = await readFile(new URL('../../src/pages/OnboardingPage.jsx', import.meta.url), 'utf8');
  assert.match(s, /googlePhotoOrNull\(oauthAvatarUrl\(user\)\)/);
  assert.equal(s.split('oauthAvatarUrl(').length - 1, 1);
  // Uden et rigtigt billede gemmes det, man selv har valgt, og ellers vises forbogstaverne.
  assert.match(s, /keepsGooglePic \? googlePic : form\.avatar/);
});
