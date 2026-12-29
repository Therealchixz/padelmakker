import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leaguePartnerBusy, partnerLine } from '../../src/lib/ligaTilmeld.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

const TEAMS = [
  { id: 't1', player1_id: 'a', player2_id: 'b', status: 'ready' },
  { id: 't2', player1_id: 'c', player2_id: 'd', status: 'pending' },
  { id: 't3', player1_id: 'e', player2_id: 'f', status: 'declined' },
];

test('tilmeld liga: man kan ikke vælge en makker, der allerede er på et hold', () => {
  assert.equal(leaguePartnerBusy(TEAMS, 'a'), 'Er allerede på et hold');
  assert.equal(leaguePartnerBusy(TEAMS, 'b'), 'Er allerede på et hold');
  assert.equal(leaguePartnerBusy(TEAMS, 'c'), 'Er allerede på et hold');
  assert.equal(leaguePartnerBusy(TEAMS, 'd'), 'Er spurgt af et andet hold');
  assert.equal(leaguePartnerBusy(TEAMS, 'f'), '', 'den, der har sagt nej, kan spørges af andre');
  assert.equal(leaguePartnerBusy(TEAMS, 'x'), '');
  assert.equal(leaguePartnerBusy(null, 'x'), '');
});

test('tilmeld liga: linjen under navnet siger, hvor meget I har spillet sammen', () => {
  assert.equal(partnerLine({ level: 3, gamesTogether: 7, city: 'Aalborg' }), 'Niveau 3,0 · 7 kampe sammen');
  assert.equal(partnerLine({ level: 3, gamesTogether: 1 }), 'Niveau 3,0 · 1 kamp sammen');
  assert.equal(partnerLine({ gamesTogether: 2 }), '2 kampe sammen');
  assert.doesNotMatch(String(partnerLine({ level: 3, city: 'Aalborg' })), /sammen/);
});

test('tilmeld liga: holdene i ligaen sendes med, og makkeren skal selv sige ja', () => {
  assert.match(read('src/dashboard/LigaTab.jsx'), /<LigaTilmeldScreen[\s\S]*?teams=\{/);
  const s = read('src/dashboard/LigaTilmeldScreen.jsx');
  assert.match(s, /sige ja, før holdet er tilmeldt/);
  assert.match(s, /<AvatarCircle/);
});

test('ret kamp og ret turnering er det samme vindue', () => {
  for (const f of ['src/components/kampe/EditMatchModal.jsx', 'src/features/americano/EditAmericanoModal.jsx']) {
    assert.match(read(f), /<RetVindue/, f);
  }
});

test('2v2-siden har ingen gul admin-boks, kun en linje', () => {
  const s = read('src/dashboard/KampeTab.jsx');
  assert.doesNotMatch(s, /pm-feedback-panel--warning|Admin-adgang påkrævet/);
  assert.match(s, /Åbn chatten og værktøjerne/);
});

test('admin-koden: kan den ikke hentes, spørger vinduet ikke om en ny kode', () => {
  const s = read('src/components/AdminPinGate.jsx');
  assert.match(s, /failed/);
  assert.match(s, /Prøv igen/);
});

test('anmeld og indberet fejl: ingen årsag er valgt på forhånd', () => {
  const s = read('src/components/ReasonDialog.jsx');
  assert.match(s, /const \[reason, setReason\] = useState\(''\)/);
  assert.match(s, /disabled=\{busy \|\| !reason\}/);
});

test('admin retter en andens niveau og får ikke teksten til spilleren selv', () => {
  assert.match(read('src/dashboard/AdminUserEditModal.jsx'), /<PlaytomicLevelPicker admin/);
  assert.match(read('src/components/PlaytomicLevelPicker.jsx'), /admin \? null : <p>Træk i linjen, til beskrivelsen passer på dig/);
});
