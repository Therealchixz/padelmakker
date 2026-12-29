/**
 * Fejlrettelser (ejeren 22. dec. 2026, punkt 7-12).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSameLevel, makkerSheetTitle, sameLevelFirst } from '../../src/lib/makkerLevelSplit.js';
import { matchReason } from '../../src/lib/matchmakingUtils.js';
import { BANER_VENUES } from '../../src/lib/banerVenues.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const s = (id, level) => ({ profile: { id, level } });

test('en begynder får ikke "på dit niveau" om en spiller på 5,0', () => {
  assert.equal(isSameLevel(1, 5), false);
  assert.equal(isSameLevel(3, 4), true);
  assert.equal(isSameLevel(3, 4.1), false);
  assert.equal(isSameLevel(null, 5), true);
  const { ordered, sameCount } = sameLevelFirst([s('a', 5), s('b', 1.5), s('c', 4), s('d', 2)], 1);
  assert.deepEqual(ordered.map((x) => x.profile.id), ['b', 'd', 'a', 'c']);
  assert.equal(sameCount, 2);
  assert.equal(makkerSheetTitle(2), '2 makkere på dit niveau');
  assert.equal(makkerSheetTitle(1), '1 makker på dit niveau');
  assert.equal(makkerSheetTitle(0), 'Makkere i nærheden');
  assert.doesNotMatch(matchReason({ skill: 1 }, { level: 5 }), /niveau/);
  // Niveauet står i forvejen som et mærke på linjen (ejeren 29. dec. 2026).
  assert.equal(matchReason({ skill: 1 }, { level: 3 }), '');
});

test('tekster henviser ikke til en plusknap, der ikke findes', () => {
  assert.doesNotMatch(read('src/lib/tournamentCopy.js'), /\+ øverst til højre/);
  // En tom liste har sin egen knap i stedet for en henvisning til menuen.
  assert.match(read('src/dashboard/LigaOverview.jsx'), /primary=\{\{ label: 'Opret liga', onClick: onCreate \}\}/);
  for (const f of ['src/dashboard/LigaTab.jsx', 'src/dashboard/LigaOverview.jsx', 'src/dashboard/KampeTab.jsx']) {
    assert.doesNotMatch(read(f), /Tryk på Spil i menuen|knappen Opret liga/, f);
  }
  assert.match(read('src/features/americano/AmericanoTab.tsx'), /label: TOURNAMENT_EMPTY\.createButton, onClick: \(\) => void setShowCreate\(true\)/);
});

test('guiden beder kun om push på iPhone, når det kan lade sig gøre', () => {
  const page = read('src/dashboard/DashboardPage.jsx');
  assert.match(page, /shouldExplainIosPushRequiresHomeScreen\(\)/);
  assert.match(page, /IOS_HOME_SCREEN_STEPS/);
  assert.match(read('src/lib/iosInstallPrompt.js'), /IOS_HOME_SCREEN_STEPS = '[^\n]*Føj til hjemmeskærm/);
});

test('forsidens foto hentes kun på forsiden', () => {
  assert.doesNotMatch(read('index.html'), /hero-bg/);
  assert.match(read('public/theme-init.js'), /location\.pathname === '\/'[\s\S]*hero-bg-mobile\.avif/);
});

test('hele banetegningen kan ses på en computer', () => {
  assert.match(read('src/styles/kampdetalje.css'), /\.pm-kd-hero-court \{[^}]*width: min\(100%, 400px\)/);
});

test('felterne i Rediger profil har navne til skærmlæsere', () => {
  const p = read('src/dashboard/ProfileEditPage.jsx');
  assert.match(p, /htmlFor="profil-city"[\s\S]*id="profil-city"/);
  for (const l of ['Fødselsdag', 'Fødselsmåned', 'Fødselsår', 'Link til din spillerside på Rankedin']) assert.match(p, new RegExp(`aria-label="${l}"`));
  assert.match(read('src/components/AboutWindow.jsx'), /<label>\s*<span[^>]*>Med dine egne ord<\/span>\s*<textarea/);
});

test('udendørs centre på MATCHi står ikke som indendørs', () => {
  const v = (id) => BANER_VENUES.find((x) => x.id === id);
  for (const id of ['matchi_givepadel', 'matchi_bogensepadelarena', 'matchi_vedbaekpadelklub']) assert.equal(v(id).indoor, false, id);
  assert.equal(v('matchi_padelnord').indoor, true);
});
