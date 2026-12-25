import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('AvatarCircle: forbogstaver i stedet for ketsjeren, når der er et navn', async () => {
  const s = await src('src/components/AvatarCircle.jsx');
  assert.match(s, /export function AvatarCircle\(\{ avatar, name = '',/);
  // Også når billedet ikke kan hentes (fejljagten 25. dec. 2026): før stod der et ødelagt billede.
  assert.match(s, /onError=\{onError\}/);
  assert.match(s, /nameInitials\(name\)/);
  // Billede vinder, så forbogstaver, så ketsjer (uden navn), så emoji.
  const order = ['<img src={url}', 'className="pm-avatar-initials"', '<PadelRacketIcon', '{avatar}</span>'].map((x) => s.indexOf(x));
  for (const at of order) assert.ok(at > 0);
  for (let i = 1; i < order.length; i += 1) assert.ok(order[i] > order[i - 1]);
});

test('chat-avataren viser forbogstaver for standard-ketsjeren', async () => {
  const s = await src('src/components/chat/ChatInitialsAvatar.jsx');
  assert.match(s, /<AvatarCircle avatar=\{avatar\} name=\{name\}/);
});

test('alle steder med spillere giver navnet med, så forbogstaverne kan vises', async () => {
  const files = [
    'src/dashboard/RankingTab.jsx', 'src/dashboard/MakkereTab.jsx', 'src/dashboard/HomeTab.jsx',
    'src/dashboard/LigaParts.jsx', 'src/dashboard/LigaTeamProfileSheet.jsx', 'src/dashboard/KampeTab.jsx',
    'src/components/kampe/KampeCard.jsx', 'src/components/kampe/MatchCourtView.jsx',
    'src/components/kampe/MatchCompletedDetail.jsx', 'src/features/americano/AmericanoScoreParts.tsx',
    'src/features/americano/AmericanoFinalResults.tsx',
    'src/dashboard/PlayerProfileModal.jsx', 'src/dashboard/MereTab.jsx', 'src/dashboard/InviteToMatchModal.jsx',
  ];
  for (const f of files) {
    const s = await src(f);
    const uses = s.match(/<AvatarCircle\b[\s\S]*?\/>/g) || [];
    assert.ok(uses.length > 0, f);
    for (const u of uses) assert.match(u, /\bname=\{/, `${f}: ${u.slice(0, 80)}`);
  }
});

test('tallet efter to ens navne tæller ikke med i forbogstaverne', async () => {
  const { nameInitials } = await import('../../src/lib/nameInitials.js');
  assert.equal(nameInitials('Sofie Krogh 2'), 'SK');
  assert.equal(nameInitials('Morten 2'), 'M2');
  assert.equal(nameInitials('Sofie Krogh'), 'SK');
});
