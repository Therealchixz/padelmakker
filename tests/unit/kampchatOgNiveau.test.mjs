/**
 * Ejeren 24. dec. 2026: "Kun notifikationer, og byg alle tre forslag" — advarsel ved en kamp langt
 * fra ens niveau, kampenes chat under Beskeder, og ingen mail om afbud, ledig plads og "du er fjernet".
 * (Americano med 8 spillere på 7 runder: americanoRoundRobinSchedule.test.mjs.)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAR_FROM_LEVEL, levelWarning, matchLevelWarning } from '../../src/lib/matchLevelWarning.js';
import { eloRangeToLevelRange, formatPlaytomicLevel } from '../../src/lib/padelLevelUtils.js';
import {
  describeGroup, groupChatPath, groupPreview, groupRef, mergeGroupChats, parseGroupRef,
} from '../../src/lib/groupChatText.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

test('man bliver spurgt, når kampen er langt fra ens niveau, og kun da', () => {
  const range = { min: 3, max: 4 };
  assert.equal(FAR_FROM_LEVEL, 0.5);
  for (const fine of [3, 3.5, 4, 2.6, 4.4]) assert.equal(levelWarning(range, fine), null, String(fine));
  const over = levelWarning(range, 2.5);
  assert.equal(over.title, 'Kampen er over dit niveau');
  assert.match(over.description, /^Den er lavet til niveau 3,0–4,0, og du er niveau 2,5\./);
  assert.equal(levelWarning(range, 4.5).title, 'Kampen er under dit niveau');
  assert.equal(levelWarning(range, 5.4, { what: 'Turneringen' }).title, 'Turneringen er under dit niveau');
  assert.equal(levelWarning(range, 5.4, { confirmLabel: 'Bed om plads' }).confirmLabel, 'Bed om plads');
});

test('uden et kendt niveau spørger vi ikke', () => {
  assert.equal(levelWarning({ min: null, max: null }, 5), null);
  assert.equal(levelWarning({ min: 3, max: 4 }, null), null);
  assert.equal(matchLevelWarning({ level_range: null }, 5), null);
  assert.equal(matchLevelWarning({ level_range: 'booked:yes' }, 5), null);
  assert.equal(matchLevelWarning(null, 5), null);
});

test('en 2v2-kamps gemte niveau bliver til samme tal, som står på kortet', () => {
  const match = { level_range: 'elo:1000-1067|booked:yes' };
  const low = eloRangeToLevelRange(1000, 1067).min;
  assert.equal(matchLevelWarning(match, low, 'Tilmeld mig'), null);
  const warning = matchLevelWarning(match, low - 1, 'Tilmeld mig');
  assert.ok(warning.description.includes(`niveau ${formatPlaytomicLevel(low)}`), warning.description);
});

test('alle veje ind i en kamp spørger om niveauet', () => {
  const kampe = read('src/dashboard/KampeTab.jsx');
  assert.match(kampe, /const startJoin = /);
  assert.equal((kampe.match(/setTeamSelectMatch\((?!null)/g) || []).length, 1, 'kun startJoin åbner "Vælg hold"');
  const beskeder = read('src/dashboard/BeskedTab.jsx');
  assert.match(beskeder, /confirmLevel/);
  assert.match(read('src/features/americano/AmericanoTab.tsx'), /what: 'Turneringen'/);
});

test('en gruppesamtale har samme navn i adressen og i koden', () => {
  assert.deepEqual(parseGroupRef('kamp:abc'), { kind: 'kamp', id: 'abc' });
  assert.equal(parseGroupRef('andet:abc'), null);
  assert.equal(groupChatPath(groupRef('turnering', 'a b')), '/dashboard/beskeder?turnering=a%20b');
  assert.equal(groupChatPath(null), '/dashboard/beskeder');
});

test('kampens chat viser dag, tid og bane og kan åbne kampen', () => {
  const kamp = describeGroup({ ref: 'kamp:m1', day: '2026-12-24', startTime: '19:00:00', courtName: 'Skansen Padel' }, '2026-12-24');
  assert.deepEqual([kamp.tag, kamp.title, kamp.sub], ['Kamp', 'I dag · 19:00', 'Skansen Padel']);
  assert.deepEqual([kamp.to, kamp.toLabel], ['/dashboard/kampe/2v2/m1', 'Se kampen']);
  assert.equal(describeGroup({ ref: 'kamp:m1' }, '2026-12-24').title, 'Kamp', 'før kampen er hentet');
  const turnering = describeGroup({ ref: 'turnering:t1', name: 'Nytårs-Americano', format: 'americano', day: '2026-12-25', startTime: '18:00' }, '2026-12-24');
  assert.deepEqual([turnering.tag, turnering.title, turnering.sub], ['Americano', 'Nytårs-Americano', 'I morgen · 18:00']);
  assert.equal(turnering.to, '/dashboard/kampe/americano/t1');
  assert.equal(describeGroup({ ref: 'hold:h1', name: 'Vamos', leagueName: 'Vinterliga' }, '2026-12-24').sub, 'Liga · Vinterliga');
});

test('listen siger, hvem der skrev sidst', () => {
  const besked = { sender_id: 'u2', sender_name: 'Mads Holm', content: 'Jeg tager bolde med' };
  assert.equal(groupPreview(besked, 'u1'), 'Mads: Jeg tager bolde med');
  assert.equal(groupPreview(besked, 'u2'), 'Dig: Jeg tager bolde med');
  assert.equal(groupPreview({ ...besked, sendState: 'failed' }, 'u2'), 'Ikke sendt: Jeg tager bolde med');
  assert.equal(groupPreview(null, 'u1'), '');
});

test('ulæste fra databasen lander på den rigtige samtale', () => {
  const groups = mergeGroupChats(
    [
      { kind: 'kamp', id: 'm1', day: '2026-12-24', start_time: '19:00', court_name: 'Skansen Padel', last_message: { id: 1 }, unread: '2' },
      { kind: 'hold', id: 'h1', unread: 3 },
    ],
    [{ ref: 'hold:h1', name: 'Vamos' }, { ref: 'hold:h2', name: 'Bandeja' }],
  );
  assert.deepEqual(groups.map((g) => [g.ref, g.unread]), [['kamp:m1', 2], ['hold:h1', 3], ['hold:h2', 0]]);
  assert.deepEqual(mergeGroupChats(null, null), []);
});

test('databasen: afbud, ledig plads og "fjernet" er kun notifikationer', () => {
  const sql = read('supabase/sql/kampchat_i_beskeder_og_faerre_mails.sql');
  const inserts = sql.match(/INSERT INTO public\.notifications[\s\S]*?;/g) || [];
  assert.equal(inserts.length, 2);
  for (const insert of inserts) {
    assert.match(insert, /\(user_id, type, title, body, match_id, read, emailed_at\)/);
    assert.match(insert, /false, now\(\)\)/, 'emailed_at udfyldt = ingen mail');
  }
});

test('databasen: man får kun sine egne samtaler', () => {
  const sql = read('supabase/sql/kampchat_i_beskeder_og_faerre_mails.sql');
  const fn = sql.slice(sql.indexOf('FUNCTION public.my_group_chats'));
  assert.doesNotMatch(fn, /SECURITY DEFINER/, 'rækkereglerne på beskederne gælder stadig');
  assert.match(fn, /auth\.uid\(\)/);
  assert.match(fn, /REVOKE [\s\S]*my_group_chats\(\)[\s\S]*anon/i);
});

test('tallet på Beskeder tæller gruppesamtalerne med, og en åben chat er læst', () => {
  const badge = read('src/lib/chatUtils.js');
  assert.match(badge, /return count \+ groupCount;/);
  assert.match(badge, /addEventListener\(NOTIFICATIONS_SYNC_EVENT, scheduleGroups\)/);
  assert.match(read('src/dashboard/KampeTab.jsx'), /openChatHasUnread/);
  assert.match(read('src/features/americano/AmericanoChatPanel.tsx'), /markChatNoticesRead\(userId, \{ entityType: 'americano'/);
});

test('fornyes loginnet ved opstart, venter appen på profilen, så et link til en kamp ikke ender på Hjem', () => {
  const auth = read('src/lib/AuthContext.jsx');
  assert.match(auth, /const quiet = \(opts\.quiet === true \|\| opts\.dedupe === true\) && profileIdRef\.current === uid/);
});
