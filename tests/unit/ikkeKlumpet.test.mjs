/**
 * Ejeren 29. dec. 2026: "tjek at tingene ikke bliver for klumpet sammen. Så der ikke er
 * informations overload til en bruger." Det samme må ikke stå flere steder på en side.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitQuestion } from '../../src/lib/confirmText.js';
import { inferToastType } from '../../src/lib/toastUtils.js';
import { bumpRelation, lossPercent, relationListsFrom } from '../../src/lib/partnerOpponentRanking.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('bekræft-vinduet: spørgsmålet bliver overskrift, og resten står som tekst', () => {
  assert.deepEqual(splitQuestion('Slet turneringen? Det kan ikke fortrydes.'), {
    title: 'Slet turneringen?', description: 'Det kan ikke fortrydes.',
  });
  // Uden et spørgsmål først beholder vinduet sin tekst, som den er.
  // Står spørgsmålet til sidst, er det stadig overskriften, og "Sofie K. Holm" deles ikke.
  assert.equal(splitQuestion('Sofie K. Holm vandt 6-4. Er det rigtigt?').title, 'Er det rigtigt?');
  assert.equal(splitQuestion('Vil du fjerne Sofie K. Holm?').title, 'Vil du fjerne Sofie K. Holm?');
  assert.equal(splitQuestion('Det kan ikke fortrydes.'), null);
  assert.equal(splitQuestion(''), null);
});

test('listerne på Min statistik: en uafgjort kamp er ikke et nederlag, og ingen står begge steder', () => {
  const stats = {};
  const spil = (id, outcome) => bumpRelation(stats, id, { name: id }, 'partner', outcome);
  spil('sofie', 'win'); spil('sofie', 'win'); spil('sofie', 'loss');
  spil('emil', 'loss'); spil('emil', 'loss');
  spil('ida', 'tie'); spil('ida', 'tie');
  const lists = relationListsFrom(stats);
  const ids = (list) => list.map((r) => r.userId);
  assert.deepEqual(ids(lists.bestPartners), ['sofie']);
  // Ida har kun uafgjorte kampe, så navnet hører ikke til under "Taber mest med".
  assert.deepEqual(ids(lists.toughestPartners), ['emil']);
  assert.equal(lossPercent(stats.sofie.asPartner), 33);
  assert.equal(lossPercent(stats.ida.asPartner), 0);
});

test('Americano: runder, spilletid og baner står kun, før turneringen er startet', () => {
  const sheet = read('src/features/americano/AmericanoDetailSheet.tsx');
  assert.match(sheet, /\{!isPlaying && !isCompleted \? \(\s+<div className="pm-americano-v2-detail-stats">/);
  // Starttallet siger intet om en ny spiller. Profilen er ét tryk væk.
  assert.doesNotMatch(sheet, />ELO \{/);
});

test('Americano i gang: det, der sjældent er brug for, står til sidst', () => {
  const panel = read('src/features/americano/AmericanoResultsPanel.tsx');
  assert.ok(panel.indexOf('<AmericanoHostTools') > panel.indexOf('title="Kampe"'));
});

test('Liga i gang og spillet gentager ikke runden og datoen i tre bokse', () => {
  assert.match(read('src/dashboard/LigaDetailSheet.jsx'), /if \(league\.status === 'active' \|\| league\.status === 'completed'\) return \[\];/);
});

test('Rapportér fejl: ét felt, og serverens tekniske svar vises aldrig', () => {
  const src = read('src/dashboard/DashboardPage.jsx');
  assert.doesNotMatch(src, /feedback-(topic|category|priority)/);
  assert.match(src, /const FEEDBACK_FAILED = "Din besked blev ikke sendt\./);
  assert.doesNotMatch(src, /throw new Error\((detail|text|body)/);
});

test('Ranglisten: ingen boks i boksen, og ingen linje, der gentager valgene', () => {
  const src = read('src/dashboard/RankingTab.jsx');
  assert.doesNotMatch(src, /TabbedFilterCard|Nulstilles/);
  assert.match(src, /className="pm-rank-slags"/);
});

test('Makkere: afstanden står under navnet, og resten af listen kommer frem med ét tryk', () => {
  const src = read('src/dashboard/MakkereTab.jsx');
  assert.doesNotMatch(src, /pm-makker-row-km|Forrige/);
  assert.match(src, /Vis flere spillere/);
});

test('Americano: "Afmeld mig" spørger først', () => {
  const src = read('src/features/americano/AmericanoTab.tsx');
  assert.match(src, /title: 'Afmeld dig turneringen\?'/);
  assert.match(src, /if \(ok\) await answerSeat\(t, false\)/);
});

test('"allerede afmeldt" er ikke en succes og får intet grønt flueben', () => {
  assert.equal(inferToastType('Holdet er allerede afmeldt, eller ligaen er lige gået i gang.'), 'info');
  assert.equal(inferToastType('Holdet er afmeldt.'), 'success');
});

test('Opret: feltet, man skriver i, rulles frem over den faste knap, når tastaturet kommer op', () => {
  const trin = read('src/components/opret/OpretTrin.jsx');
  assert.match(trin, /addEventListener\('resize', showField\)/);
  assert.match(trin, /removeEventListener\('resize', showField\)/);
  assert.match(trin, /field\.getBoundingClientRect\(\)\.bottom > foot\.getBoundingClientRect\(\)\.top\) field\.scrollIntoView/);
});
