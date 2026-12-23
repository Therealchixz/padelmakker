/**
 * Datoerne i "Opret liga". leagues.end_date må ikke være tom (ejeren 25. sep. 2026), og sidste
 * tilmelding, start og slut skal altid passe sammen (ejeren 27. sep. 2026).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { daysBetween, firstLeagueDay, moveLeagueDate, newLeagueDates, seasonLengthLabel } from '../../src/lib/ligaCreateDefaults.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const TODAY = '2026-12-23';
const DATES = { deadline: '2027-01-06', start: '2027-01-13', end: '2027-02-24' };

test('formularen åbner med datoer, der kan bruges, som de er', () => {
  assert.deepEqual(newLeagueDates(TODAY), DATES);
  assert.equal(seasonLengthLabel(DATES.start, DATES.end), '6 uger');
});

test('flyttes starten, varer ligaen lige så længe som før', () => {
  assert.deepEqual(moveLeagueDate(DATES, 'start', '2027-02-01'), { deadline: '2027-01-06', start: '2027-02-01', end: '2027-03-15' });
});

test('en start før sidste tilmelding rykker tilmeldingen med', () => {
  assert.deepEqual(moveLeagueDate(DATES, 'start', '2027-01-04'), { deadline: '2027-01-04', start: '2027-01-04', end: '2027-02-15' });
});

test('en tilmelding efter starten skubber starten en uge', () => {
  assert.deepEqual(moveLeagueDate(DATES, 'deadline', '2027-01-10'), { ...DATES, deadline: '2027-01-10' });
  assert.deepEqual(moveLeagueDate(DATES, 'deadline', '2027-01-20'), { deadline: '2027-01-20', start: '2027-01-27', end: '2027-03-10' });
});

test('slutdatoen kan vælges frit, men aldrig før dagen efter start', () => {
  assert.deepEqual(moveLeagueDate(DATES, 'end', '2027-01-23'), { ...DATES, end: '2027-01-23' });
  assert.equal(firstLeagueDay(DATES, 'end', TODAY), '2027-01-14');
  assert.equal(firstLeagueDay(DATES, 'start', TODAY), TODAY);
});

test('ligaens længde i ord, også hen over sommertid', () => {
  assert.equal(seasonLengthLabel('2026-10-08', '2026-11-19'), '6 uger');
  assert.equal(seasonLengthLabel('2026-10-08', '2026-10-15'), '1 uge');
  assert.equal(seasonLengthLabel('2026-10-08', '2026-10-09'), '1 dag');
  assert.equal(seasonLengthLabel('2026-10-08', '2026-10-18'), '10 dage');
  assert.equal(daysBetween('2027-03-20', '2027-04-03'), 14);
});

test('formularen gemmer altid alle tre datoer og et loft over antal hold', () => {
  const src = readFileSync(join(root, 'src/dashboard/CreateLeagueForm.jsx'), 'utf8');
  assert.match(src, /registration_deadline: form\.dates\.deadline,/);
  assert.match(src, /start_date: form\.dates\.start,/);
  assert.match(src, /end_date: form\.dates\.end,/);
  assert.match(src, /max_teams: form\.maxTeams,/);
  assert.match(src, /'Ingen grænse'/);
  assert.match(readFileSync(join(root, 'src/dashboard/LigaTab.jsx'), 'utf8'), /<CreateLeagueForm/);
});
