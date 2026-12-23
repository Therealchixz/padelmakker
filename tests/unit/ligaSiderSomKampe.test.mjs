/**
 * Liga-, hold- og kampplansiden er bygget af de samme dele som 2v2 og Americano
 * (ejeren 23. dec. 2026: "Ja, lav begge dele").
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLeagueShareText } from '../../src/lib/leagueShareText.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const sheet = read('src/dashboard/LigaDetailSheet.jsx');
const detail = read('src/dashboard/LigaSelectedDetail.jsx');
const team = read('src/dashboard/LigaTeamProfileSheet.jsx');
const schedule = read('src/dashboard/LigaScheduleSheet.jsx');
const tab = read('src/dashboard/LigaTab.jsx');

test('siderne bruger de fælles dele', () => {
  assert.match(sheet, /<EventDetailHero\b/);
  assert.match(detail, /<MatchDetailActionCard\b/);
  assert.match(team, /<MatchDetailActionCard\b/);
  assert.match(detail, /<PadelMatchResultInput\b[\s\S]{0,400}allowOneSet=\{false\}/);
  for (const s of [sheet, detail, team, schedule]) assert.doesNotMatch(s, /pm-liga-v2-/);
  // Den gamle styling er væk, så den ikke kan komme tilbage ved et tilfælde.
  assert.doesNotMatch(read('src/responsive.css'), /pm-liga-v2-(detail|schedule|team-(row|page|head|stat)|standings|meta-card)/);
});

test('den, der er spurgt som makker, kan svare på ligaens egen side', () => {
  assert.equal((tab.match(/inviteCard\(invite\)|\.map\(inviteCard\)/g) || []).length, 2);
  assert.match(tab, /invite=\{invite \? inviteCard\(invite\) : null\}/);
  assert.match(detail, /\{invite\}/);
});

test('et liga-resultat bekræftes, før det gemmes, for det kan ikke rettes bagefter', () => {
  assert.match(tab, /Resultatet kan ikke ændres bagefter\. Er det rigtigt\?/);
  assert.match(tab, /'Ja, gem'/);
});

test('teksten, når man deler en liga', () => {
  const text = buildLeagueShareText(
    { name: ' Vinterliga ', max_teams: 8, start_date: '2027-01-04', registration_deadline: '2027-01-01' },
    { teamCount: 5 },
  );
  assert.match(text, /^Spil med i padelligaen "Vinterliga"/);
  assert.match(text, /Plads til 3 hold mere/);
  assert.match(text, /Starter mandag 4\. jan/);
  assert.match(text, /senest fredag 1\. jan/);
  // Uden loft og uden datoer står der ingen tomme linjer.
  const bare = buildLeagueShareText({ name: 'Åben liga', max_teams: null });
  assert.equal(bare.split('\n').length, 2);
  assert.doesNotMatch(bare, /Plads til|undefined|null|senest/);
});

test('hovedknappen bliver nederst på skærmen på alle kampsider', () => {
  // Var rulleboksen omkring knappen sin egen, blev knappen ikke stående (liga og Americano).
  const css = read('src/styles/kampdetalje.css');
  assert.match(css, /\.pm-kampe-v2-detail-sheet > \.pm-kampe-v2-detail-scroll,\n[^{}]*\.pm-kampe-v2-detail-sheet > \.pm-americano-v2-detail-scroll \{ overflow: visible; \}/);
});

test('mærket øverst siger "LIVE · Runde 2/3" på både liga og Americano', () => {
  assert.match(sheet, /`LIVE · Runde \$\{/);
  assert.match(read('src/features/americano/americanoDisplayUtils.ts'), /return `Runde \$\{liveRound\}\/\$\{totalRounds\}`/);
  assert.match(read('src/features/americano/AmericanoDetailSheet.tsx'), /label: `LIVE · \$\{badgeLabel\}`/);
});
