/**
 * Gamle vinduer og sider bygget om til design H (ejeren 23. dec. 2026: "gennemgå appen for gamle
 * ting som vi evt. har glemt").
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setsFromMatchResult, setsFromSubmitted } from '../../src/lib/matchResultScore.js';
import { teamFirstNames } from '../../src/lib/matchTeams.js';

const src = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');

test('alle vinduer bruger det fælles udseende', async () => {
  for (const f of [
    'src/components/ConfirmDialog.jsx', 'src/components/BanNoticeModal.jsx', 'src/components/DeleteAccountDialog.jsx',
    'src/components/CityRequiredModal.jsx', 'src/components/ActiveSeekingOnboardingPrompt.jsx', 'src/components/ReasonDialog.jsx',
    'src/dashboard/InviteToMatchModal.jsx', 'src/dashboard/TeamSelectModal.jsx', 'src/dashboard/ConfirmResultModal.jsx',
    'src/components/PendingResultConfirmModal.jsx', 'src/components/kampe/AddGuestModal.jsx', 'src/components/kampe/EditMatchModal.jsx',
    'src/features/americano/EditAmericanoModal.jsx',
    // De sidste gamle vinduer (23. dec. 2026): resultat, mærker og admin. Området er nu et ark (filterArk.test.mjs).
    'src/dashboard/LigaSelectedDetail.jsx', 'src/features/americano/AmericanoScoreParts.tsx',
    'src/components/ProfileBadgeGallery.jsx',
    'src/components/AdminPinGate.jsx', 'src/components/AdminAmericanoResultEditor.jsx', 'src/components/AdminLeagueResultEditor.jsx',
    'src/components/AdminReportDmViewer.jsx', 'src/dashboard/AdminUserEditModal.jsx', 'src/dashboard/AdminTab.jsx',
  ]) {
    const s = await src(f);
    assert.match(s, /pm-vindue|<ResultatSvar/, f);
    assert.doesNotMatch(s, /pm-modal-body/, f);
  }
  // Anmeld og indberet fejl er samme vindue. Chatten ligger øverst, så anmeldelsen skal ligge over den.
  assert.match(await src('src/components/ReportResultErrorButton.jsx'), /<ReasonDialog/);
  assert.match(await src('src/components/BeskedChatActions.jsx'), /<ReasonDialog[\s\S]*zIndex=\{2147483600\}/);
});

test('bylisten fylder i vinduet, så "Gem" ikke bliver dækket', async () => {
  assert.match(await src('src/components/CityRequiredModal.jsx'), /<CityPlaceSearchField[\s\S]*?\binline\b/);
});

test('Seneste aktivitet åbner den rigtige side og ikke et gammelt vindue', async () => {
  const s = await src('src/dashboard/HomeTab.jsx');
  assert.match(s, /run: \(\) => openMatchInKampe\(row\.match_id\)/);
  assert.match(s, /run: \(\) => openMatchInKampe\(row\.matchId\)/);
  assert.equal(s.split('run: () => openAmericanoInKampe(row.tournamentId)').length - 1, 2);
  assert.equal(s.split('run: () => openLigaInKampe(row.leagueId)').length - 1, 2);
  assert.doesNotMatch(s, /<AppModal/);
});

test('ELO-tallet ved en vundet turnering vises kun, når det findes', async () => {
  assert.match(await src('src/dashboard/HomeTab.jsx'), /row\.winnerEloChange != null && Number\.isFinite/);
});

test('delte kampe og turneringer har samme top og bund som resten af siden', async () => {
  const side = await src('src/components/DeltSide.jsx');
  assert.match(side, /<PublicSiteHeader \/>/);
  assert.match(side, /<PublicSiteFooter \/>/);
  for (const f of ['src/pages/PublicMatchPage.jsx', 'src/pages/PublicTournamentPage.jsx']) {
    const s = await src(f);
    assert.match(s, /<DeltKort/, f);
    assert.match(s, /pm-knap--lime/, f);
    // Man skal lande på kampen igen efter oprettelse eller log ind.
    assert.match(s, /authReturnSignupUrl\(returnPath\)/, f);
    assert.match(s, /\/login\?next=/, f);
  }
});

test('siderne omkring log ind har samme ramme', async () => {
  for (const f of ['ResetPasswordPage', 'CompleteProfilePage', 'SignupEmailSentPage', 'EmailUnsubscribePage']) {
    assert.match(await src(`src/pages/${f}.jsx`), /<AuthShell/, f);
  }
  // SMS-koden er det sidste skridt i oprettelsen og har samme mørke top (ejeren 25. dec. 2026).
  assert.match(await src('src/pages/PhoneVerificationPage.jsx'), /<TrinTop/);
});

test('sæt til resultattavlen, både fra databasen og fra det man lige har tastet', () => {
  const pairs = (sets) => sets.map((s) => [s.team1, s.team2]);
  assert.deepEqual(
    pairs(setsFromMatchResult({ set1_team1: 6, set1_team2: 4, set2_team1: 3, set2_team2: 6, set3_team1: 7, set3_team2: 5 })),
    [[6, 4], [3, 6], [7, 5]],
  );
  // Et sæt, der ikke er spillet, må ikke stå som 0-0.
  assert.deepEqual(pairs(setsFromMatchResult({ set1_team1: 6, set1_team2: 4, set2_team1: 6, set2_team2: 2, set3_team1: null, set3_team2: null })), [[6, 4], [6, 2]]);
  assert.deepEqual(
    pairs(setsFromSubmitted([{ gamesTeam1: 7, gamesTeam2: 6, tiebreakTeam1: 7, tiebreakTeam2: 4 }, { gamesTeam1: 6, gamesTeam2: 1 }])),
    [[7, 6], [6, 1]],
  );
  assert.deepEqual(setsFromMatchResult(null), []);
  assert.deepEqual(setsFromSubmitted(undefined), []);
});

test('holdnavne til resultatet: fornavne, ellers "Hold 1"', () => {
  assert.equal(teamFirstNames([{ user_name: 'Anna Berg' }, { user_name: ' Bo  Dahl ' }]), 'Anna & Bo');
  assert.equal(teamFirstNames([{ user_name: '' }], 'Hold 1'), 'Hold 1');
  assert.equal(teamFirstNames([], 'Hold 2'), 'Hold 2');
});

test('admin henter sit eget stilark, så almindelige spillere ikke gør det', async () => {
  assert.match(await src('src/dashboard/AdminTab.jsx'), /import '\.\.\/styles\/admin\.css'/);
  assert.doesNotMatch(await src('src/responsive.css'), /\.pm-admin-/);
});

test('to navne i resultat-vinduet bliver ikke skåret af', async () => {
  const css = await src('src/styles/score-h.css');
  const rule = css.slice(css.indexOf('.pm-score-team {'), css.indexOf('}', css.indexOf('.pm-score-team {')));
  assert.match(rule, /-webkit-line-clamp: 2/);
  assert.doesNotMatch(rule, /nowrap/);
});
