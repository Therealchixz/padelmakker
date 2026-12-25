import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  sortEloHistoryChronological,
  statsFromEloHistoryRows,
} from '../../src/lib/eloHistoryMath.js';
import { birthDateProblem } from '../../src/lib/birthDate.js';
import {
  adminMatchStatusBucket,
  adminMatchStatusLabel,
  computeAdminConsoleStats,
  parseAdminEloInput,
} from '../../src/lib/adminConsoleUtils.js';

const src = (path) => readFile(new URL(`../../${path}`, import.meta.url), 'utf8');

// --- ELO -----------------------------------------------------------------

const sammeDag = [
  { id: 'b', match_id: '00', date: '2026-05-01', created_at: '2026-05-01T20:00:00Z', old_rating: 1034, new_rating: 1005, change: -29, result: 'loss' },
  { id: 'a', match_id: 'ff', date: '2026-05-01', created_at: '2026-05-01T18:00:00Z', old_rating: 1000, new_rating: 1034, change: 34, result: 'win' },
];

test('to kampe samme dag sorteres efter, hvornår de blev spillet', () => {
  assert.deepEqual(sortEloHistoryChronological(sammeDag).map((r) => r.id), ['a', 'b']);
  // Før blev kamp nr. 2 læst som den første, og spilleren stod med 1039.
  assert.equal(statsFromEloHistoryRows(sammeDag).elo, 1005);
});

test('profilens ELO gælder, når den er med, også efter en admin-justering', () => {
  const stats = statsFromEloHistoryRows(sammeDag, { elo_rating: 1200 });
  assert.equal(stats.elo, 1200);
  assert.equal(stats.games, 2);
  assert.equal(stats.wins, 1);
  assert.equal(statsFromEloHistoryRows(sammeDag, { elo_rating: null }).elo, 1005);
});

test('ELO for mange spillere læses fra profilerne, ikke fra hele kamphistorikken', async () => {
  const utils = await src('src/lib/eloHistoryUtils.js');
  assert.match(utils, /fetchRowsInChunks\(supabase, 'profiles', 'id', ids/);
  assert.match(utils, /if \(hist\.error\) throw hist\.error/);
});

test('databasen regner altid ELO fra 1000, uanset kampenes rækkefølge', async () => {
  const name = 'elo_fast_startvaerdi_og_dansk_dato';
  const sql = await src(`supabase/migrations/20261222205236_${name}.sql`);
  assert.equal(sql, await src(`supabase/sql/${name}.sql`));
  const recalc = sql.slice(sql.indexOf('recalc_profile_stats_from_elo_history'), sql.indexOf('ALTER TABLE'));
  assert.match(recalc, /ROUND\(1000 \+ v_delta\)/);
  assert.doesNotMatch(recalc, /ORDER BY/, 'startværdien må ikke afhænge af, hvilken kamp der kom først');
  assert.match(sql, /p_new_elo IS NULL OR p_new_elo < 100/);
  assert.match(sql, /_admin_audit_log\(\s*'adjust_elo'/);
  assert.match(sql, /now\(\) AT TIME ZONE 'Europe\/Copenhagen'/);
});

// --- Favoritter ----------------------------------------------------------

test('favorit-stjernen siger selv til eller fra, og skyen bestemmer bagefter', async () => {
  const makkere = await src('src/dashboard/MakkereTab.jsx');
  assert.match(makkere, /const makeFavorite = !favorites\.has\(id\)/);
  assert.match(makkere, /setFavoriteForUser\(user\.id, id, makeFavorite\)/);
  const fav = await src('src/lib/userFavorites.js');
  const save = fav.slice(fav.indexOf('export async function setFavoriteForUser'));
  assert.doesNotMatch(save, /readLocalFavoritesSet/, 'gemning må ikke gætte ud fra den lokale liste');
  assert.match(fav, /if \(readFavoritesMigrated\(userId\)\) \{\s*writeLocalFavoritesSet\(userId, cloud\);\s*return cloud;/);
});

// --- Rangliste -----------------------------------------------------------

test('ranglisten bruger kun svaret på det seneste valg', async () => {
  const tab = await src('src/dashboard/RankingTab.jsx');
  assert.match(tab, /if \(gen !== profileFetchGenRef\.current\) return;\s*setPlayers/);
  assert.match(tab, /if \(gen !== profileFetchGenRef\.current\) return;\s*setEloHistory\(history\.elo\)/);
  assert.match(tab, /historyPeriod !== period\) return \[\]/);
  assert.doesNotMatch(tab, /allTimeFromHistory/, '"Alle tider" må ikke tælle ugens kampe');
});

test('pladser op/ned gemmes først, når tallene hører til den valgte visning', async () => {
  const tab = await src('src/dashboard/RankingTab.jsx');
  assert.match(tab, /myRankInfo\?\.scope === rankScope/);
  assert.match(tab, /const rankReady = period === 'all' \? myGlobalRank != null : historyPeriod === period/);
});

// --- Fødselsdato ---------------------------------------------------------

const today = new Date(2026, 11, 22);
const problem = (year, month, day, opts) => birthDateProblem({ year, month, day }, { today, ...opts });

test('fødselsdato: rigtige datoer går igennem', () => {
  assert.equal(problem('1990', '2', '28'), '');
  assert.equal(problem('1992', '2', '29'), '');
  assert.equal(problem('2010', '12', '22'), '', '16 år i dag');
  assert.equal(problem('1990', '', '', { requireDayAndMonth: false }), '');
});

test('fødselsdato: umulige, forkerte og for unge datoer får en klar besked', () => {
  assert.match(problem('1990', '2', '31'), /findes ikke/);
  assert.match(problem('1991', '2', '29'), /findes ikke/);
  assert.match(problem('1890', '1', '1'), /fire tal/);
  assert.match(problem('3000', '1', '1'), /fire tal/);
  assert.match(problem('199', '1', '1'), /fire tal/);
  assert.match(problem('2010', '12', '23'), /mindst 16 år/);
  assert.match(problem('2015', '', '', { requireDayAndMonth: false }), /mindst 16 år/);
  assert.match(problem('', '1', '1'), /Udfyld/);
  assert.match(problem('1990', '', '1'), /Udfyld/);
});

// --- Oprettelse ----------------------------------------------------------

test('valgt ikon vinder over Google-billedet, og et fravalgt billede glemmes', async () => {
  const onb = await src('src/pages/OnboardingPage.jsx');
  assert.match(onb, /keepsGooglePic \? googlePic : form\.avatar/);
  assert.match(onb, /!form\.avatarChosen && !avatarPreviewUrl/);
  assert.equal(onb.split('clearPendingAvatar();').length - 1, 3, 'ved ikon, ved annuller og ved "Log ind i stedet"');
});

test('annuller logger ud, så man ikke sendes tilbage til oprettelsen', async () => {
  const onb = await src('src/pages/OnboardingPage.jsx');
  const cancel = onb.slice(onb.indexOf('const cancelOnboarding'), onb.indexOf('const finish = async'));
  assert.match(cancel, /if \(oauthSession\) \{[\s\S]*await signOut\(\)[\s\S]*navigate\("\/"\)/);
});

test('accepten af vilkår gemmes, før profilen og telefonen gemmes', async () => {
  const onb = await src('src/pages/OnboardingPage.jsx');
  const consent = onb.indexOf('updateUser({ data: consentMeta })');
  assert.ok(consent > 0);
  assert.ok(consent < onb.indexOf('await updateProfile(profilePayload)'));
  const phone = onb.indexOf('phone: normalizedPhone,\n            data:');
  assert.ok(consent < phone);
  // Er nummeret optaget, skal profilen ikke være gemt endnu: så bliver man på siden og ser hvorfor.
  assert.ok(phone < onb.lastIndexOf('await updateProfile(profilePayload)'));
});

test('store billeder gøres mindre, før de sendes', async () => {
  const up = await src('src/lib/avatarUpload.js');
  assert.match(up, /const file = await shrinkAvatarFile\(originalFile\);\s*if \(file\.size > MAX_BYTES\)/);
  const picker = await src('src/components/AvatarPicker.jsx');
  assert.doesNotMatch(picker, /Maks 2 MB/);
});

// --- Admin ---------------------------------------------------------------

test('aflyste kampe står som aflyst og ikke under åbne', () => {
  assert.equal(adminMatchStatusLabel('cancelled'), 'Aflyst');
  assert.equal(adminMatchStatusLabel('open'), 'Åben');
  assert.equal(adminMatchStatusBucket('cancelled', '2v2'), 'cancelled');
  assert.equal(adminMatchStatusBucket('full', '2v2'), 'open');
  assert.equal(adminMatchStatusBucket('playing', 'americano'), 'in_progress');
  assert.equal(adminMatchStatusBucket('registration', 'americano'), 'open');
  assert.equal(adminMatchStatusBucket('active', 'liga'), 'in_progress');
});

test('turneringer med åben tilmelding tælles som åbne', () => {
  const stats = computeAdminConsoleStats({
    americanoRows: [{ status: 'registration' }, { status: 'registration' }, { status: 'playing' }],
  });
  assert.equal(stats.americanoOpen, 2);
  assert.equal(stats.americanoActive, 1);
});

test('et tomt eller forkert ELO-felt bliver aldrig til et tal', () => {
  assert.equal(parseAdminEloInput('1005'), 1005);
  assert.equal(parseAdminEloInput(980), 980);
  for (const bad of ['', null, '99', '-5', '10.5', 'abc', '1e3']) assert.equal(parseAdminEloInput(bad), null);
});

test('admin gemmer kun ELO og telefon-undtagelse, når de er ændret', async () => {
  const tab = await src('src/dashboard/AdminTab.jsx');
  assert.match(tab, /if \(eloChanged\) \{[\s\S]{0,160}admin_adjust_elo/);
  assert.match(tab, /if \(americanoEloChanged\) \{[\s\S]{0,160}admin_adjust_americano_elo/);
  assert.match(tab, /if \(exemptChanged\) \{[\s\S]{0,160}admin_set_phone_verification_exempt/);
});

test('resultat-editorerne viser en fejl i stedet for en tom liste', async () => {
  for (const file of ['AdminAmericanoResultEditor', 'AdminLeagueResultEditor']) {
    const code = await src(`src/components/${file}.jsx`);
    assert.match(code, /if \(mRes\.error\) throw mRes\.error/);
    assert.match(code, /loadError \? \(/);
  }
  assert.match(await src('src/components/AdminAmericanoResultEditor.jsx'), /if \(loadError \|\| matches\.length === 0\) return;/);
});
