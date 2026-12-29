import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('Find makker: "Alle spillere" er korte rækker med stjerne, ikke store kort', async () => {
  const s = await src('src/dashboard/MakkereTab.jsx');
  assert.match(s, /<ul className="pm-makker-lrows">/);
  assert.match(s, /<li key=\{p\.id\} className="pm-makker-lrow">/);
  assert.match(s, /className=\{'pm-makker-row-fav' \+ \(fav \? ' is-on' : ''\)\}/);
  assert.match(s, /aria-pressed=\{fav\}/);
  // Rækkerne har deres stil, også når kortet ikke er hentet (fx uden by i profilen).
  assert.match(s, /import '\.\.\/styles\/makker-map\.css';/);
});

test('"Stærkt match" er væk; kortene siger i stedet, hvorfor I passer', async () => {
  const s = await src('src/dashboard/MakkereTab.jsx');
  assert.doesNotMatch(s, /makkerMatchBadge/);
  assert.doesNotMatch(s, /quality\.label/);
  // Rækkerne viser grunden (fx "Favorit · Samme spilledage"), eller at spilleren søger nu.
  assert.match(s, /<RowReason breakdown=\{\{ \.\.\.item\.breakdown, favoriteBoost: 0 \}\} player=\{p\} km=/);
  assert.match(s, /matchReason\(breakdown, player\) \|\| player\.city/);
});

test('rækkerne har stil til stjerne og "søger nu"', async () => {
  const css = await src('src/styles/makker-map.css');
  assert.match(css, /\.pm-makker-lrows \{/);
  assert.match(css, /\.pm-makker-row-fav \{[\s\S]*?width: 44px;[\s\S]*?height: 44px;/);
  assert.match(css, /\.pm-makker-row-info--nu \{/);
});
