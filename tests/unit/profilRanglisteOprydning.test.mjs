import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { myRankRegion, rankLabel } from '../../src/lib/rankingPages.js';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('Profil: ingen dobbelte genveje (Beskeder, Liga, Americano, Se forsiden, Rangliste, Baner, Events)', async () => {
  const s = await src('src/dashboard/MereTab.jsx');
  // Rangliste har sin egen linje under tallene, Baner ligger på Kampe, Events var den offentlige side,
  // og "Rediger profil" er knappen øverst (ejeren 16. dec. 2026).
  for (const label of ['Beskeder', 'Liga', 'Americano', 'Se forsiden', 'Rangliste', 'Baner', 'Events', 'Rediger profil', 'Notifikationer']) {
    assert.doesNotMatch(s, new RegExp(`<MereRow[^>]*label="${label}"`), `${label} står stadig på Profil`);
  }
  assert.doesNotMatch(s, /aria-label="Genveje"/);
  // Første 200 kun mens kampagnen kører; Installér appen kun når appen ikke er installeret.
  assert.match(s, /\{campaignRunning \? <MereRow icon=\{<Gift size=\{18\} \/>\} label="Første 200: regler"/);
  assert.match(s, /setCampaignRunning\(Boolean\(c\?\.found && !c\.draw_completed && c\.status !== 'drawn'\)\)/);
  assert.match(s, /\{appInstalled \? null : <MereRow icon=\{<Smartphone size=\{18\} \/>\} label="Installér appen"/);
  assert.match(s, /const appInstalled = useMemo\(\(\) => isInStandalone\(\), \[\]\);/);
  const dash = await src('src/dashboard/DashboardPage.jsx');
  assert.doesNotMatch(dash, /onShowLanding=/);
  // Ulæste beskeder står på besked-knappen i toplinjen, ikke på Profil.
  assert.match(dash, /const mereBadge = isAdmin && adminAttentionCount > 0 \? adminAttentionCount : 0;/);
});

// Ejeren 28. dec. 2026: ranglisten var gemt væk i det mørke kort.
test('Profil: Rangliste står over "Al statistik og mærker" i samme kort, med min plads', async () => {
  const s = await src('src/dashboard/MereTab.jsx');
  const card = s.slice(s.indexOf('<ul className="pm-prof-more">'), s.indexOf('</ul>', s.indexOf('<ul className="pm-prof-more">')));
  assert.deepEqual([...card.matchAll(/<MoreRow label="([^"]+)"/g)].map((m) => m[1]), ['Rangliste', 'Al statistik og mærker', 'Fortæl om dig som spiller']);
  // Listen åbner i den region, pladsen er talt i, og den står kun ét sted på siden.
  assert.match(card, /value=\{rankLabel\(myRank, rankRegion\)\}[^\n]*region=\$\{encodeURIComponent\(rankRegion\)\}/);
  assert.equal(s.split("setTab('ranking'").length - 1, 1);
  assert.match(s, /fetchMyRank\(\{ score: elo, region: rankRegion \}\)/);
});

test('pladsen på Profil: region, hele landet eller ingenting', () => {
  assert.equal(rankLabel(8, myRankRegion('Region Nordjylland')), 'Nr. 8 i Nordjylland');
  assert.equal(rankLabel(8, myRankRegion('Nordjylland')), 'Nr. 8 i Nordjylland');
  assert.equal(rankLabel(8, myRankRegion('')), 'Nr. 8 i hele landet');
  assert.equal(rankLabel(8, myRankRegion('Skåne')), 'Nr. 8 i hele landet');
  assert.equal(rankLabel(0, 'Nordjylland'), '');
});

test('Ranglisten: "Dig"-kortet kun når du ikke står i listen', async () => {
  const s = await src('src/dashboard/RankingTab.jsx');
  assert.match(s, /const meInList = displaySorted\.some\(\(p\) => String\(p\.id\) === myId\);/);
  assert.match(s, /hasPodium && userRank > 0 && !myBundleLoading && userEntry && !meInList && \(/);
  assert.match(s, /me && !unranked && rankChange !== 0 \? renderRankChange\(\) : null/);
});

test('Valgte knapper er den faste blå, ikke mørkeblå eller lyseblå', async () => {
  // Profilens knapper er de samme som ved oprettelsen (ejeren 24. dec. 2026).
  assert.match(await src('src/components/WhenSheet.jsx'), /<ChipGroup label="Tider"/);
  const chips = await src('src/components/ChipGroup.jsx');
  assert.match(chips, /style=\{chipStyle\(active,/);
  assert.match(chips, /aria-pressed=\{active\}/);
  const onboarding = await src('src/lib/onboardingStyles.js');
  assert.match(onboarding, /background: active \? theme\.accentSolid : theme\.surface,/);
  // Filtrene har ikke længere egne knapper til tider og dage: de bruger profilens svar
  // (ejeren 16. dec. 2026).
  for (const f of ['src/dashboard/MatchSearchFilterPage.jsx', 'src/dashboard/MakkerSearchFilterPage.jsx']) {
    const s = await src(f);
    assert.doesNotMatch(s, /DAYS_OF_WEEK\.map/, f);
  }
  const invite = await src('src/dashboard/InviteToMatchModal.jsx');
  assert.doesNotMatch(invite, /var\(--pm-navy\)/);
});
