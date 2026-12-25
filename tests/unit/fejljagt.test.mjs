/**
 * Fejljagten 25. dec. 2026 ("kan du tjekke hele appen igennem for alle tænkte fejl?"): steder, hvor
 * appen sagde nej til noget, der er helt normalt på en padelbane.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nameFieldError } from '../../src/lib/personNameCheck.js';
import { toPersonNameCase } from '../../src/lib/personNameCase.js';
import { missingInStep, nameErrorsIn } from '../../src/lib/signupSteps.js';
import { finishedSet, padelSetError, padelSetWinner, superTiebreakSet } from '../../src/lib/padelSetRules.js';
import { validateSubmittedPadelResult } from '../../src/lib/padelResultGuards.js';
import { buildMatchResultInsertPayload } from '../../src/lib/matchResultPayload.js';
import { formatMatchResultScore, scoreSeenFrom, setsFromMatchResult, setsFromSubmitted } from '../../src/lib/matchResultScore.js';
import { leagueMatchToPadelResult, leagueScoreFrom, leagueScoreText, parseGameDiff } from '../../src/lib/ligaStandings.js';
import { winnerFirstScore } from '../../src/lib/ligaRun.js';
import { shortNamesIn, teamFirstNames, teamMoveErrorMessage } from '../../src/lib/matchTeams.js';
import { guestDisplayName, shownPlayerName } from '../../src/lib/matchGuests.js';
import { playerPlaceLine } from '../../src/lib/nearbyPlayers.js';
import { mapUserFacingError } from '../../src/lib/userFacingErrors.js';
import { mapAuthErrorMessage } from '../../src/lib/authErrorMessages.js';
import { courtSideErrorMessage } from '../../src/lib/matchPlayerCourtSide.js';
import { FIRST_DAYS, homeFromYmd, homeMatchStep } from '../../src/lib/homeUpcoming.js';
import { copenhagenTodayYmd, dayAndTimeDa } from '../../src/lib/matchDisplayUtils.js';

const nameOk = (first, last) => !nameFieldError(first, 'fornavn') && !nameFieldError(last, 'efternavn');

test('almindelige og sjældne navne kan oprette sig', () => {
  for (const [first, last] of [
    ['Mads P.', 'Holm'], ['Mads P', 'Holm'], ['Lars', 'B. Jensen'], ['Jens Jr.', 'Holm'], ['Sean', 'O’Brien'],
    ['D’Angelo', 'Holm'], ['Jean‑Paul', 'Holm'], ['Vlk', 'Smrž'], ['Jan', 'Smrt'], ['Kristjánsdóttir', 'Björk'],
    ['Krzysztof', 'Wrzeszcz'], ['Mark', 'Schwarzschmidt'], ['Karl Johan Per Otto Emil', 'Holm'],
    ['Rasmus', 'von der Holm'], ['Ib', 'Ø'], ['Per', 'Å'], ['Kim', 'Ng'], ['Ида', 'Юль'], ['王', '小明'],
  ]) assert.ok(nameOk(first, last), `${first} ${last}`);
});

test('et navn, der ikke kan bruges, siger hvorfor', () => {
  assert.equal(nameFieldError('H.', 'efternavn'), 'Skriv hele dit efternavn.');
  assert.equal(nameFieldError('Mads1', 'fornavn'), 'Brug kun bogstaver.');
  assert.equal(nameFieldError('asdfghjkl', 'fornavn'), 'Skriv dit rigtige navn.');
  assert.equal(nameFieldError('Aaaaa', 'fornavn'), 'Skriv dit rigtige navn.');
  const form = { first_name: 'Mads', last_name: 'H', birth_year: '1990', birth_month: '1', birth_day: '1' };
  assert.deepEqual(missingInStep('navn', form), ['fornavn og efternavn']);
  assert.deepEqual(nameErrorsIn(form), { first: '', last: 'Skriv hele dit efternavn.' });
  // Et tomt felt har ingen fejl under sig. Det bliver nævnt over knappen.
  assert.deepEqual(nameErrorsIn({ ...form, last_name: '' }), { first: '', last: '' });
});

test('store bogstaver inde i et navn bliver stående', () => {
  assert.equal(toPersonNameCase('Ronald McDonald'), 'Ronald McDonald');
  assert.equal(toPersonNameCase('Mia de la Cruz'), 'Mia de la Cruz');
  assert.equal(toPersonNameCase('rasmus von der holm'), 'Rasmus von der Holm');
  assert.equal(toPersonNameCase('von der holm', { lastName: true }), 'von der Holm');
  assert.equal(toPersonNameCase('sean o’brien'), "Sean O'Brien");
  assert.equal(toPersonNameCase('mads p. HOLM'), 'Mads P. Holm');
  assert.equal(toPersonNameCase('JP Holm'), 'JP Holm');
  assert.equal(toPersonNameCase('BO HOLM'), 'Bo Holm');
});

const set = (a, b, t1, t2) => ({ gamesTeam1: a, gamesTeam2: b, ...(t1 == null ? {} : { tiebreakTeam1: t1, tiebreakTeam2: t2 }) });

test('7-6 kan gemmes uden point i tiebreak', () => {
  assert.equal(padelSetError(set(7, 6)), null);
  assert.equal(padelSetWinner(set(6, 7)), 'team2');
  assert.equal(validateSubmittedPadelResult({ winner: 'team1', completed: true, sets: [set(7, 6), set(6, 3)] }).ok, true);
  assert.match(padelSetError(set(6, 6)), /Skriv 7-6/);
  assert.match(padelSetError(set(7, 6, 3, 7)), /passer ikke/);
  assert.match(padelSetError(set(7, 6, 7, 6)), /2 points forspring/);
  assert.match(padelSetError(set(6, 5)), /7-5 eller 7-6/);
});

test('en super tiebreak til 10 kan afgøre kampen og vises som 10-8', () => {
  const sets = [set(6, 4), set(3, 6), superTiebreakSet(8, 10)];
  assert.equal(validateSubmittedPadelResult({ winner: 'team2', completed: true, sets }).ok, true);
  const row = buildMatchResultInsertPayload({ matchId: 'm', players: [], submittedBy: 'a', result: { winner: 'team2', sets } });
  // Den tæller som ét parti i ELO.
  assert.deepEqual([row.set3_team1, row.set3_team2, row.set3_tb1, row.set3_tb2], [6, 7, 8, 10]);
  assert.equal(row.sets_won_team2, 2);
  assert.equal(row.score_display, '6-4, 3-6, 8-10');
  assert.equal(formatMatchResultScore(row), '6-4, 3-6, 8-10');
  assert.equal(scoreSeenFrom(formatMatchResultScore(row), 2), '4-6, 6-3, 10-8');
  assert.deepEqual(setsFromMatchResult(row)[2], { team1: 8, team2: 10, tb1: null, tb2: null });
  assert.deepEqual(setsFromSubmitted(sets)[2], { team1: 8, team2: 10, tb1: null, tb2: null });
});

test('en lang tiebreak i et rigtigt tredje sæt ligner ikke en super tiebreak', () => {
  assert.deepEqual(finishedSet({ setNumber: 3, ...set(6, 6, 12, 10) }), { setNumber: 3, gamesTeam1: 7, gamesTeam2: 6 });
  assert.deepEqual(finishedSet({ setNumber: 3, ...set(6, 6, 5, 7) }), { setNumber: 3, gamesTeam1: 6, gamesTeam2: 7, tiebreakTeam1: 5, tiebreakTeam2: 7 });
  assert.deepEqual(finishedSet({ setNumber: 1, ...set(6, 6, 12, 10) }), { setNumber: 1, gamesTeam1: 7, gamesTeam2: 6, tiebreakTeam1: 12, tiebreakTeam2: 10 });
});

test('ligaen gemmer en super tiebreak, som databasen forstår den, og viser 10-8', () => {
  const stored = winnerFirstScore({ winner: 'team2', sets: [set(6, 4), set(3, 6), superTiebreakSet(8, 10)] });
  assert.equal(stored, '4-6, 6-3, 7-6 (TB 10-8)');
  assert.equal(leagueScoreText(stored, true), '4-6, 6-3, 10-8');
  assert.equal(leagueScoreText(stored, false), '6-4, 3-6, 8-10');
  assert.deepEqual(leagueScoreFrom(stored, false), { sets: [[6, 4], [3, 6], [8, 10]], won: [1, 2] });
  // Pointene må ikke tælle som partier i stillingen.
  assert.equal(parseGameDiff(stored, 'a', 'a'), 2);
  const again = leagueMatchToPadelResult({ score_text: stored, team1_id: 'a', team2_id: 'b', winner_id: 'a' });
  assert.deepEqual([again.sets[2].tiebreakTeam1, again.sets[2].tiebreakTeam2], [10, 8]);
  assert.equal(leagueScoreText('7-6 (TB 10-8), 6-2', true), '7-6 (TB 10-8), 6-2');
});

test('to med samme fornavn i kampen kan kendes fra hinanden', () => {
  const players = ['Mads Holm', 'Jonas Dam', 'Mads Krogh', 'Ida Juhl'].map((user_name, i) => ({ user_id: String(i), user_name }));
  assert.equal(teamFirstNames(players.slice(0, 2), 'Hold 1', players), 'Mads\u00a0H. & Jonas');
  assert.equal(teamFirstNames(players.slice(2), 'Hold 2', players), 'Mads\u00a0K. & Ida');
  assert.equal(teamFirstNames(players.slice(0, 2), 'Hold 1', players, '1'), 'Mads\u00a0H. & Dig');
  assert.equal(shortNamesIn(players)(players[3]), 'Ida');
  assert.equal(shortNamesIn(players)(undefined), '');
  assert.equal(shortNamesIn([])({ user_name: 'freja lind' }), 'Freja');
});

test('en gæst hedder det, der er skrevet', () => {
  assert.equal(guestDisplayName('Jørgen fra arbejdet'), 'Jørgen fra arbejdet');
  assert.equal(guestDisplayName('min bror'), 'Min bror');
  assert.equal(guestDisplayName('jørgen fra arbejdet'), 'Jørgen fra arbejdet');
  assert.equal(guestDisplayName('ida  juhl'), 'Ida Juhl');
  assert.equal(guestDisplayName(''), '');
  assert.equal(shownPlayerName({ is_guest: true, user_name: 'min bror' }), 'Min bror');
  assert.equal(shownPlayerName({ user_name: 'freja lind' }), 'Freja Lind');
});

test('to med samme navn kendes på niveau og by', () => {
  assert.equal(playerPlaceLine({ level: 3, city: 'Aalborg' }), 'Niveau 3,0 · Aalborg');
  assert.equal(playerPlaceLine({}), '');
});

test('fejl fra serveren vises aldrig på engelsk eller som en kode', () => {
  const other = 'Det blev ikke gemt. Prøv igen.';
  for (const raw of ['some_new_code', 'Could not find the function public.x', 'invalid input syntax for type uuid: "x"',
    'null value in column "x" violates not-null constraint', 'Only confirmation fields can be updated (changed: x)', 'cancelled']) {
    const shown = mapUserFacingError(new Error(raw), other);
    assert.doesNotMatch(shown, /[a-z]_[a-z]|\b(the|not|could|invalid|only|cancelled)\b/i, raw);
    assert.doesNotMatch(shown, /logget ind/, raw);
  }
  assert.equal(mapUserFacingError(new Error('some_new_code'), other), other);
  assert.equal(mapUserFacingError(new Error('The resource already exists')), 'Det findes allerede. Opdater siden og prøv igen.');
  assert.equal(mapUserFacingError(new Error('Bad Gateway')), 'Kunne ikke forbinde. Tjek dit netværk og prøv igen.');
  assert.equal(mapUserFacingError(new Error('Kampen er fuld (4 / 4 spillere)')), 'Kampen er allerede fuld.');
  assert.equal(mapUserFacingError(new Error('Du er ikke tilmeldt denne kamp')), 'Du er ikke tilmeldt denne kamp');
  assert.equal(mapAuthErrorMessage('Database error saving new user', 'signup'), mapAuthErrorMessage('x_y', 'signup'));
  assert.equal(teamMoveErrorMessage({ error: 'noget_nyt' }), 'Spilleren blev ikke flyttet. Prøv igen.');
  assert.equal(courtSideErrorMessage({ error: 'noget_nyt' }), 'Siden blev ikke skiftet. Prøv igen.');
});

// 25. dec. 2026 kl. 23.40 dansk tid.
const LATE = Date.parse('2026-12-25T23:40:00+01:00');
const played = { status: 'in_progress', date: '2026-12-25', time: '19:00', time_end: '20:30', current_players: 4, max_players: 4 };

test('Hjem: en spillet kamp bliver stående, til resultatet er skrevet', () => {
  const missing = { label: 'Tast resultat', kicker: 'Mangler resultat', late: false };
  assert.deepEqual(homeMatchStep(played, LATE - 60 * 60_000 * 3), { label: 'Tast resultat', kicker: 'Spiller I stadig?', late: false });
  assert.deepEqual(homeMatchStep(played, LATE), missing);
  assert.deepEqual(homeMatchStep(played, LATE + 60 * 60_000), missing);
  // Efter to dage står den efter de kampe, der kommer.
  assert.deepEqual(homeMatchStep(played, LATE + 3 * 86_400_000), { ...missing, late: true });
  assert.equal(homeMatchStep({ ...played, match_results: [{ id: 1 }] }, LATE), null);
  assert.equal(homeMatchStep({ ...played, match_results: { id: 1 } }, LATE), null);
  assert.equal(homeFromYmd(undefined, LATE), '2026-12-11');
  assert.equal(homeFromYmd(FIRST_DAYS, LATE), '2026-12-23');
});

test('Hjem: en kamp, der aldrig blev fuld, er ikke "din næste kamp", når tiden er gået', () => {
  const open = { ...played, status: 'open', current_players: 2 };
  assert.equal(homeMatchStep(open, LATE), null);
  assert.deepEqual(homeMatchStep({ ...open, date: '2026-12-26' }, LATE), { label: 'Åben', kicker: 'Din næste kamp', late: false });
  assert.equal(homeMatchStep({ ...open, time: null, time_end: null }, LATE + 60 * 60_000), null);
});

test('Hjem: en kamp hen over midnat er i gang, til den er slut', () => {
  const late = { ...played, time: '23:00', time_end: '00:30' };
  assert.deepEqual(homeMatchStep(late, LATE + 30 * 60_000), { label: 'I gang', kicker: 'Din næste kamp', late: false });
  assert.deepEqual(homeMatchStep(late, LATE + 60 * 60_000), { label: 'Tast resultat', kicker: 'Spiller I stadig?', late: false });
});

test('en kamp i går står som "I går"', () => {
  const [y, m, d] = copenhagenTodayYmd(new Date(Date.now() - 86_400_000)).split('-');
  assert.match(dayAndTimeDa(`${y}-${m}-${d}`, '19:00'), /^I går/);
});

test('en besked om, at noget ikke blev gemt, dækkes ikke af "Kunne ikke hente nyt"', () => {
  const src = readFileSync(new URL('../../src/padelmakker-platform.jsx', import.meta.url), 'utf8');
  assert.match(src, /message === REFRESH_FAILED_TOAST && toastTimerRef.current\) return/);
});

test('klokken og notifikationssiden siger til, når noget ikke blev slettet', () => {
  for (const file of ['components/NotificationBell.jsx', 'pages/NotifikationerPage.jsx']) {
    const src = readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
    assert.match(src, /blev ikke slettet/, file);
  }
});

test('tallene på ELO-grafen er mindst 12 punkter, og grafen strækkes ikke', () => {
  const src = readFileSync(new URL('../../src/components/EloGraph.jsx', import.meta.url), 'utf8');
  const sizes = [...src.matchAll(/fontSize="([\d.]+)"/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length >= 3 && sizes.every((n) => n >= 12), String(sizes));
  assert.match(src, /ResizeObserver/);
});

test('Profil holder plads til grafen og banerne, så listen ikke hopper', () => {
  const src = readFileSync(new URL('../../src/dashboard/MereTab.jsx', import.meta.url), 'utf8');
  assert.equal([...src.matchAll(/<KeepRoom /g)].length, 2);
});
