import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('Profil: ingen dobbelte genveje (Beskeder, Liga, Americano, Se forsiden, Rangliste, Baner, Events)', async () => {
  const s = await src('src/dashboard/MereTab.jsx');
  // Rangliste står på ELO-kortet, Baner ligger på Kampe, Events var den offentlige side,
  // og "Rediger profil" er knappen øverst (ejeren 16. dec. 2026).
  for (const label of ['Beskeder', 'Liga', 'Americano', 'Se forsiden', 'Rangliste', 'Baner', 'Events', 'Rediger profil', 'Notifikationer']) {
    assert.doesNotMatch(s, new RegExp(`label="${label}"`), `${label} står stadig på Profil`);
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

test('Ranglisten: "Dig"-kortet kun når du ikke står i listen', async () => {
  const s = await src('src/dashboard/RankingTab.jsx');
  assert.match(s, /const meInList = displaySorted\.some\(\(p\) => String\(p\.id\) === myId\);/);
  assert.match(s, /hasPodium && userRank > 0 && !myBundleLoading && userEntry && !meInList && \(/);
  assert.match(s, /me && !unranked && rankChange !== 0 \? renderRankChange\(\) : null/);
});

test('Valgte knapper er den faste blå, ikke mørkeblå eller lyseblå', async () => {
  // Profilens knapper er de samme som ved oprettelsen (ejeren 24. dec. 2026).
  assert.match(await src('src/dashboard/ProfilTab.jsx'), /<ChipGroup\s+label="Hvornår kan du spille\?"/);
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
