import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

// Ejeren 16. dec. 2026: "På computer er appen bare telefonudgaven gjort bredere. Den kunne
// få to kolonner." Fra 1024 px får Hjem, Kampe, Find makker og Profil to kolonner.

test('grænsen for to kolonner er 1024 px, og kun oversigterne bliver brede', async () => {
  const mq = await src('src/lib/useMediaQuery.js');
  assert.match(mq, /export const DESKTOP_TWO_COLUMN_QUERY = '\(min-width: 1024px\)';/);
  const dash = await src('src/dashboard/DashboardPage.jsx');
  assert.match(dash, /\["hjem", "makkere", "mere"\]\.includes\(tab\)/);
  assert.match(dash, /tab === "kampe" && !isKampeDetailRoute\(location\.pathname\) && !kampeCreatePanelOpen/);
  assert.match(dash, /\$\{wideLayout \? " pm-dash-main--wide" : ""\}/);
});

test('Hjem: de samme ti dele i begge udgaver, kun i en anden rækkefølge', async () => {
  const s = await src('src/dashboard/HomeTab.jsx');
  assert.match(s, /const homeTwoColumns = useMediaQuery\(DESKTOP_TWO_COLUMN_QUERY\);/);
  const start = s.indexOf('{homeTwoColumns ? (');
  const end = s.indexOf('{/* Modals */}', start);
  assert.ok(start > 0 && end > start);
  const block = s.slice(start, end);
  const parts = [
    'homeUpcoming', 'homeNearby', 'homeStats', 'homeRanking', 'homePlayIntent', 'homeEloHint',
    'homeOpenMatchesSection', 'homeTiles', 'homeFilterBanner', 'homeFeed',
  ];
  for (const p of parts) {
    const n = block.split(`{${p}}`).length - 1;
    assert.equal(n, 2, `${p} står ${n} gange (skal stå én gang i hver udgave)`);
    assert.match(s, new RegExp(`const ${p} = `), `${p} er ikke defineret`);
  }
  // Telefonudgaven (ejeren 16. dec. 2026): næste kamp, åbne kampe, dine tal, "Jeg vil
  // spille", og banekortet længere nede.
  const phone = block.slice(block.indexOf(') : ('));
  const expected = ['homeUpcoming', 'homeOpenMatchesSection', 'homeStats', 'homeRanking', 'homePlayIntent', 'homeEloHint', 'homeNearby', 'homeTiles', 'homeFilterBanner', 'homeFeed']
    .map((p) => phone.indexOf(`{${p}}`));
  for (const at of expected) assert.ok(at > 0);
  for (let i = 1; i < expected.length; i += 1) assert.ok(expected[i] > expected[i - 1], 'telefonens rækkefølge er ændret');
});

test('Profil, Kampe og Find makker har kolonner, som kun findes på computer', async () => {
  const mere = await src('src/dashboard/MereTab.jsx');
  assert.match(mere, /className="pm-mere-cols"/);
  assert.match(mere, /className="pm-mere-col pm-mere-col--main"/);
  assert.match(mere, /className="pm-mere-col pm-mere-col--side"/);
  const kampe = await src('src/dashboard/KampeTab.jsx');
  assert.match(kampe, /className=\{isMine \? undefined : 'pm-kampe-split'\}/);
  const makkere = await src('src/dashboard/MakkereTab.jsx');
  assert.match(makkere, /className="pm-makker-split"/);
  assert.match(makkere, /className="pm-makker-cardlist pm-makker-cardlist--tight"/);

  const css = await src('src/styles/app-v4.css');
  // Telefon: kolonnerne er usynlige, så Profil er som før.
  assert.match(css, /\.pm-mere-cols,\n\.pm-mere-col \{ display: contents; \}/);
  const at = css.indexOf('@media (min-width: 1024px) {\n  .pm-dash-main.pm-dash-main--wide { max-width: 1180px; }');
  assert.ok(at > 0, 'mangler computer-blokken');
  const desk = css.slice(at);
  for (const sel of [
    '.pm-home-cols {',
    '.pm-mere-cols {',
    '.pm-dash-main--wide .pm-kampe-v2-list {',
    '.pm-kampe-split:has(> .pm-kort-over),',
    '.pm-makker-split:has(> .pm-makker-map) {',
    '.pm-dash-main--wide .pm-makker-cardlist {',
  ]) {
    assert.ok(desk.includes(sel), `mangler ${sel}`);
  }
});
