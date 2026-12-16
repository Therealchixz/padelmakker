import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('Hjem: "Ranglisten i <landsdel>" med tre rækker omkring dig', async () => {
  const s = await src('src/dashboard/HomeTab.jsx');
  assert.match(s, /async function fetchHomeRegionRanking\(\{ userId, area, myElo, ranked \}\)/);
  // Din plads = antal i landsdelen med højere ELO + 1 (samme regel som Ranglisten).
  assert.match(s, /\.eq\('area', area\)\s*\.gt\('games_played', 0\)\s*\.gt\('elo_rating', myElo\)/);
  assert.match(s, /const myRank = \(countRes\.count \?\? 0\) \+ 1;/);
  assert.match(s, /me\.note = `\$\{gap\} point fra nr\. \$\{above\.rank\}`;/);
  assert.match(s, /Ranglisten i \{homeRegionLabel\}/);
  // "Hele listen" åbner ranglisten for samme landsdel.
  assert.match(s, /\{ search: `region=\$\{encodeURIComponent\(homeArea\)\}` \}/);
});

test('Ranglisten: åbner med landsdelen fra linket og henter den fra databasen', async () => {
  const s = await src('src/dashboard/RankingTab.jsx');
  assert.match(s, /new URLSearchParams\(window\.location\.search\)\.get\('region'\)/);
  assert.match(s, /return fromUrl && REGIONS\.includes\(fromUrl\) \? fromUrl : 'all';/);
  // Begge sider (spillede og ikke-spillede) filtreres på landsdelen i databasen.
  assert.equal(s.split("if (filterArea !== 'all') q = q.eq('area', filterArea);").length - 1, 2);
  assert.match(s, /if \(filterArea !== 'all'\) rankQuery = rankQuery\.eq\('area', filterArea\);/);
  // "Indlæs flere" findes nu også, når en landsdel er valgt (Alle tider).
  assert.match(s, /hasMore && sorted\.length > 0 && \(filterArea === 'all' \|\| period === 'all'\) && \(/);
});
