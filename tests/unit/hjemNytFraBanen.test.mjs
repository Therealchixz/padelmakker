import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { nytLine, nytWhen, NYT_MAX_DAYS, NYT_MIN, pickNyt } from '../../src/lib/homeNyt.js';
import { pickHomeMakkere, seekerLine, SOEGER_CARDS } from '../../src/lib/homeMakkere.js';
import { levelRangeText } from '../../src/lib/padelLevelUtils.js';

// Ejeren 25. dec. 2026, forslag "B": "Søger makker" som små kort, "Nyt på PadelMakker" som ét hvidt kort.
const src = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-25T12:00:00Z');
const ago = (days) => new Date(NOW - days * 86400000).toISOString();
const plain = (s) => s.replace(/\u00a0/g, ' ');
const line = (row) => { const l = nytLine(row, NOW); return { ...l, all: plain(`${l.who} ${l.text} | ${l.sub}`) }; };

test('tidspunktet følger dansk dato: i dag, i går, for 3 dage siden, 2. dec.', () => {
  assert.equal(nytWhen(ago(0), NOW), 'i dag');
  // Kl. 23.30 dansk tid i går er "i går", også når der kun er gået få timer.
  assert.equal(nytWhen('2026-12-24T22:30:00Z', Date.parse('2026-12-25T01:00:00Z')), 'i går');
  assert.equal(nytWhen(ago(3), NOW), 'for 3 dage siden');
  assert.equal(nytWhen('2026-12-02T12:00:00Z', NOW), '2. dec.');
  assert.equal(nytWhen(null, NOW), '');
});

test('åben kamp: hvem der mangler spillere, hvornår og hvor', () => {
  const row = { type: 'open_match', matchId: 7, creatorName: 'Noah Friis', creatorAvatar: null, playerCount: 3, date: '2027-02-20', time: '19:30:00', place: 'Skansen Padel', eloMin: 947, eloMax: 967 };
  const l = line(row);
  assert.match(l.all, /^Noah Friis mangler 1 spiller \| Lør\. 20\. feb\. kl\. 19:30 · Skansen Padel · Niveau 3,2–3,5$/);
  assert.deepEqual(l.target, { kind: 'match', id: '7' });
  assert.match(line({ ...row, playerCount: 1 }).all, /mangler 3 spillere/);
  // Linjen må kun knække ved prikkerne.
  assert.ok(l.sub.includes('Niveau\u00a03,2–3,5'));
  assert.equal(levelRangeText(3, 3), 'Niveau 3,0');
});

test('resultat: vinderne slog taberne, og tomme felter skrives ikke', () => {
  const p = (name, win) => ({ id: name, name, avatar: null, win, change: win ? 10 : -10 });
  const row = { type: 'match_group', match_id: 'm1', score: '6-4, 7-5', court: 'Skansen Padel', created_at: ago(1), players: [p('Mads Holm', true), p('Noah Friis', false), p('Freja Lind', true), p('Slettet spiller', false)] };
  assert.equal(line(row).all, 'Mads og Freja slog Noah og Slettet spiller | 6-4, 7-5 · Skansen Padel · i går');
  assert.equal(line(row).faces.length, 2);
  assert.equal(line({ ...row, score: '—', court: 'Bane' }).all, 'Mads og Freja slog Noah og Slettet spiller | i går');
  assert.equal(line({ ...row, players: [p('Mads Holm', true)] }).all.split(' | ')[0], 'Mads vandt');
});

test('turneringer og ligaer: navnet siges én gang, og ELO vises kun, når det findes', () => {
  const vandt = { type: 'americano_winner', format: 'americano', name: 'Ida Juhl', tournamentName: 'Fredags-Americano', tournamentId: 't1', winnerEloChange: 18, created_at: ago(2) };
  assert.equal(line(vandt).all, 'Ida Juhl vandt Fredags-Americano | +18 ELO · for 2 dage siden');
  assert.equal(line({ ...vandt, winnerEloChange: null }).all, 'Ida Juhl vandt Fredags-Americano | for 2 dage siden');
  assert.equal(line({ ...vandt, tournamentName: '', shared: true, winnerEloChange: undefined }).all, 'Ida Juhl delte sejren i en Americano | for 2 dage siden');
  assert.equal(line({ type: 'americano_registration', format: 'mexicano', name: 'Nytårscup', tournamentId: 't2', date: '2027-02-20', time: '14:00', location: 'Skansen Padel', slots: 8, participants: 3, created_at: ago(9) }).all,
    'Nytårscup er åben for tilmelding | Mexicano · Lør. 20. feb. kl. 14:00 · Skansen Padel · 3 af 8 er med');
  assert.equal(line({ type: 'liga_completed', leagueId: 'l1', leagueName: 'Vinterligaen', created_at: ago(1), champion: { name: 'De To', player1_name: 'Ida Juhl', player2_name: 'Emil Bach' } }).all, 'De To vandt Vinterligaen | Liga · i går');
  assert.equal(line({ type: 'league_new', leagueId: 'l1', leagueName: 'Vinterligaen', status: 'registration', teamCount: 0 }).all, 'Vinterligaen er åben for tilmelding | Liga');
  assert.deepEqual(line({ type: 'elo_milestone', userId: 'u1', name: 'Mads Holm', milestone: 1100, created_at: ago(1) }).target, { kind: 'player', id: 'u1' });
});

test('dine egne kampe, fulde kampe og dem, der allerede vises på Hjem, er ikke med', () => {
  const kamp = { type: 'open_match', matchId: 7, creatorId: 'anden', playerCount: 2, players: [{ userId: 'anden' }], created_at: ago(40) };
  const med = (row, opts = {}) => pickNyt([row], { userId: 'mig', now: NOW, ...opts }).length === 1;
  assert.equal(med(kamp), true);
  assert.equal(med({ ...kamp, creatorId: 'mig' }), false);
  assert.equal(med({ ...kamp, players: [{ userId: 'mig' }] }), false);
  assert.equal(med({ ...kamp, playerCount: 4 }), false);
  assert.equal(med(kamp, { shownMatchIds: new Set(['7']) }), false);
  assert.equal(med({ type: 'new_player', userId: 'mig', created_at: ago(1) }), false);
});

// Ejeren 25. dec. 2026: "bare så det ser lidt mere levende ud på appen? Så mindst de sidste 5-7 ting?"
const nySpiller = (i) => ({ type: 'new_player', userId: `n${i}`, name: `Spiller ${i}`, created_at: ago(i) });
const resultat = (id, days, area) => ({ type: 'match_group', match_id: id, players: [{ win: true, area }, { win: false }], created_at: ago(days) });
const pick = (rows, opts) => pickNyt(rows, { userId: 'mig', now: NOW, ...opts });
const key = (r) => r.match_id || r.userId || r.type;

test('der står altid mindst seks ting: nye spillere fylder op, nyeste først', () => {
  assert.equal(NYT_MIN, 6);
  const nye = [1, 3, 5, 7, 9, 11, 13].map(nySpiller);
  assert.deepEqual(pick([...nye, resultat('ny', 2), resultat('gammel', 222)]).map(key), ['n1', 'ny', 'n3', 'n5', 'n7', 'n9']);
  // Kun nye spillere: stadig seks.
  assert.equal(pick(nye).length, 6);
});

test('ældre ting kommer kun med, når der ellers ville stå for lidt', () => {
  const rows = [nySpiller(2), nySpiller(NYT_MAX_DAYS + 10), resultat('graense', NYT_MAX_DAYS), resultat('gammel', NYT_MAX_DAYS + 1), resultat('aeldst', 222)];
  assert.deepEqual(pick(rows).map(key), ['n2', 'graense', 'gammel', 'n40', 'aeldst']);
  const fyldt = [...rows, ...[3, 4, 5, 6].map(nySpiller)];
  assert.ok(!pick(fyldt).some((r) => ['gammel', 'aeldst', 'n40'].includes(key(r))));
  assert.deepEqual(pick([]), []);
});

test('sker der meget på banerne, er alt det med, og ingen nye spillere', () => {
  const rows = [...Array.from({ length: 9 }, (_, i) => resultat(`m${i}`, i)), nySpiller(1), { type: 'league_new', status: 'registration', created_at: ago(60) }, { type: 'league_new', status: 'active', created_at: ago(60) }];
  const out = pick(rows);
  assert.equal(out.length, 10);
  assert.ok(!out.some((r) => r.type === 'new_player' || r.status === 'active'));
});

// Ejeren 25. dec. 2026: ja til egen region først, ingen "tabte en kamp" og ingen dobbeltvisning.
test('ens egen region står først, så resten af landet og til sidst det ældre', () => {
  const nord = (i) => ({ ...nySpiller(i), area: 'Nordjylland' });
  const oest = (i) => ({ ...nySpiller(i), area: 'Østjylland' });
  const rows = [oest(0), oest(1), nord(20), resultat('nord', 25, 'Nordjylland'), resultat('uden', 3), resultat('gammelnord', 200, 'Nordjylland'), { type: 'open_match', matchId: 1, creatorId: 'x', playerCount: 1, area: 'Fyn', created_at: ago(2) }];
  const area = 'Region Nordjylland';
  assert.deepEqual(pick(rows, { area }).map(key), ['n20', 'nord', 'n0', 'n1', 'open_match', 'uden']);
  // En ny spiller i ens egen region får pladsen før en nyere langt væk.
  const kunSpillere = [0, 1, 2, 3, 4, 5].map(oest).concat(nord(28));
  assert.deepEqual(pick(kunSpillere, { area }).map(key), ['n28', 'n0', 'n1', 'n2', 'n3', 'n4']);
  // Uden region i profilen: nyeste først.
  assert.deepEqual(pick(kunSpillere).map(key), ['n0', 'n1', 'n2', 'n3', 'n4', 'n5']);
});

test('ingen vises alene med et nederlag', () => {
  const tabt = { type: 'match_group', match_id: 't', players: [{ win: false }, { win: false }], created_at: ago(1) };
  assert.deepEqual(pick([tabt, { type: 'elo', result: 'loss', user_id: 'u', created_at: ago(1) }]), []);
  assert.equal(pick([{ type: 'elo', result: 'win', user_id: 'u', created_at: ago(1) }]).length, 1);
});

test('den, der står på et kort ovenover, står ikke også her, og en anden får pladsen', () => {
  const nye = [1, 2, 3, 4, 5, 6, 7].map(nySpiller);
  assert.deepEqual(pick(nye, { shownPlayerIds: new Set(['n1', 'n3']) }).map(key), ['n2', 'n4', 'n5', 'n6', 'n7']);
});

test('ny spiller: niveau, by og hvornår', () => {
  const row = { type: 'new_player', userId: 'u1', name: 'Sofie Krogh', level: 3, city: 'Aalborg', area: 'Region Nordjylland', created_at: ago(1) };
  assert.equal(line(row).all, 'Sofie Krogh er ny spiller | Niveau 3,0 · Aalborg · i går');
  assert.equal(line({ ...row, city: '', level: null }).all, 'Sofie Krogh er ny spiller | Nordjylland · i går');
  assert.equal(line({ ...row, city: null, area: null, level: '' }).all, 'Sofie Krogh er ny spiller | i går');
  assert.deepEqual(line(row).target, { kind: 'player', id: 'u1' });
});

const mig = { id: 'mig', level: 3, latitude: 57.05, longitude: 9.92, area: 'Region Nordjylland', elo_rating: 1000 };
const spiller = (id, over = {}) => ({ id, full_name: `Spiller ${id}`, level: 3, latitude: 57.06, longitude: 9.93, area: 'Region Nordjylland', elo_rating: 1000, games_played: 0, ...over });
const soeger = (id, over = {}) => spiller(id, { seeking_match: true, seeking_match_at: '2026-12-20T10:00:00Z', makker_search_prefs: { feedVisible: true, feedVisibleSince: '2026-12-20T10:00:00Z' }, ...over });
const vaek = { latitude: 55.67, longitude: 12.56, area: 'Region Hovedstaden' };

test('kun ét felt med spillere ad gangen: søger makker eller makkere nær dig', () => {
  const tre = [soeger('a'), soeger('b'), soeger('c'), spiller('d')];
  assert.equal(pickHomeMakkere(mig, tre).kind, 'soeger');
  assert.equal(pickHomeMakkere(mig, tre).total, 3);
  // Få i nærheden søger: reserven, når man ingen kamp har. Har man en kamp, vises de få.
  const to = [soeger('a'), soeger('b'), soeger('langt', vaek), spiller('d')];
  assert.equal(pickHomeMakkere(mig, to).kind, 'naer');
  assert.equal(pickHomeMakkere(mig, to, { planned: true }).kind, 'soeger');
  assert.equal(pickHomeMakkere(mig, [spiller('d')], { planned: true }), null);
  assert.equal(pickHomeMakkere(mig, []), null);
  assert.equal(pickHomeMakkere(mig, undefined), null);
});

test('søger makker: aldrig dig selv, nærmeste først, så de nyeste, og højst ti kort', () => {
  const nyLangt = soeger('ny', { ...vaek, seeking_match_at: '2026-12-24T10:00:00Z' });
  const gammelLangt = soeger('gammel', { ...vaek, seeking_match_at: '2026-10-01T10:00:00Z' });
  const r = pickHomeMakkere(mig, [gammelLangt, nyLangt, soeger('mig'), soeger('a'), soeger('b'), soeger('c')]);
  assert.deepEqual(r.players.slice(0, 3).map((p) => p.id).sort(), ['a', 'b', 'c']);
  assert.deepEqual(r.players.slice(3).map((p) => p.id), ['ny', 'gammel']);
  assert.equal(r.total, 5);
  const mange = pickHomeMakkere(mig, Array.from({ length: 29 }, (_, i) => soeger(`s${i}`)));
  assert.equal(mange.players.length, SOEGER_CARDS);
  assert.equal(mange.total, 29);
});

test('linjen på kortet: niveau og afstand, landsdelen langt væk', () => {
  assert.match(plain(seekerLine(mig, spiller('a'))), /^3,0 · \d+ (m|km)$/);
  assert.equal(seekerLine(mig, spiller('b', vaek)), '3,0 · Hovedstaden');
  assert.equal(seekerLine(mig, {}), '');
});

test('Hjem: spillerne står ét sted, og "Se alle" viser dem, der søger', async () => {
  const s = await src('src/dashboard/HomeTab.jsx');
  assert.match(s, /const homeMakkere = nothingPlanned \? homePlayers : null;/);
  assert.match(s, /const homeSoeger = nothingPlanned \? null : homePlayers;/);
  assert.equal(s.split(/\{homeSoeger\}\s*\{homeFeed\}/).length - 1, 2);
  assert.match(s, /search: 'seeking=1'/);
  assert.match(await src('src/dashboard/MakkereTab.jsx'), /seeking/);
  assert.match(await src('src/components/HomeNyt.jsx'), /if \(rows\.length === 0\) return null;/);
  // Listen venter på, hvem der står ovenover, så den ikke skifter for øjnene af én.
  assert.match(s, /onShown=\{setShownPlayerIds\}/);
  assert.match(s, /const homeFeed = feedLoading \|\| !shownPlayerIds \? <HomeGhost/);
  assert.match(await src('src/components/HomeNyt.jsx'), />Nyt på PadelMakker</);
});
