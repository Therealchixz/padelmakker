/**
 * Ejeren 22. dec. 2026: "Er der flere ting i appen som skal gøres universelt eller mangler
 * ligesom det jeg lige fandt?" (Americano sagde ikke "ingen åbne kampe"). Testene her vogter,
 * at skærmene bruger de samme dele, og at de siger noget, når der ikke er noget at vise.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { tournamentNextStepNote } from '../../src/lib/tournamentCopy.js';
import { calendarResultText } from '../../src/lib/calendarExport.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

const LIST_SCREENS = [
  'src/dashboard/KampeTab.jsx',
  'src/features/americano/AmericanoTab.tsx',
  'src/dashboard/LigaTab.jsx',
  'src/components/kampe/MineKampe.jsx',
  'src/dashboard/MakkereTab.jsx',
  'src/dashboard/RankingTab.jsx',
  'src/pages/NotifikationerPage.jsx',
  'src/components/chat/ChatInbox.jsx',
  'src/dashboard/HomeTab.jsx',
];

test('kan en skærm ikke hente, bruger den den fælles fejlboks med "Prøv igen"', () => {
  for (const f of LIST_SCREENS) {
    const s = read(f);
    const boxes = [...s.matchAll(/<ErrorState\b.*?\/>/gs)].map((m) => m[0]);
    assert.ok(boxes.length > 0, `${f} mangler ErrorState`);
    for (const box of boxes) assert.match(box, /onRetry=/, `${f}: ${box}`);
  }
  assert.match(read('src/components/ScreenState.jsx'), /role="alert"[\s\S]*Prøv igen/);
});

test('en tom liste siger, hvad man kan gøre, med den fælles boks', () => {
  for (const f of [
    'src/dashboard/KampeTab.jsx', 'src/features/americano/AmericanoTab.tsx', 'src/dashboard/LigaOverview.jsx',
    'src/components/kampe/MineKampe.jsx', 'src/dashboard/MakkereTab.jsx', 'src/dashboard/RankingTab.jsx',
    'src/pages/NotifikationerPage.jsx', 'src/dashboard/BeskedTab.jsx', 'src/dashboard/BanerTab.jsx',
  ]) assert.match(read(f), /<EmptyState\b/, f);
  // De gamle, forskellige bokse er væk.
  const css = read('src/responsive.css');
  for (const gone of ['.pm-help-box', '.pm-state-spinner', '.pm-baner-search-empty', '.pm-match-chat-']) {
    assert.ok(!css.includes(gone), `${gone} er der stadig`);
  }
});

test('en fejl må aldrig ligne "der er ingen kampe"', () => {
  const home = read('src/dashboard/HomeTab.jsx');
  assert.match(home, /const homeOpenMatchesSection = feedFailed \?/);
  const mine = read('src/components/kampe/MineKampe.jsx');
  assert.ok(mine.indexOf('failed && nothing') > 0);
  assert.ok(mine.indexOf('failed && nothing') < mine.indexOf('Du har ingen kommende kampe'));
});

test('ingen skærm åbner på et gammelt valg fra sidst', () => {
  const ranking = read('src/dashboard/RankingTab.jsx');
  assert.doesNotMatch(ranking, /pm-rank-mode|localStorage\.(get|set)Item\(['"]pm-rank-period/);
  const files = readdirSync(new URL('../../src/lib/', import.meta.url));
  assert.ok(!files.includes('ligaSessionPrefs.js'));
  for (const f of ['src/dashboard/LigaTab.jsx', 'src/features/americano/AmericanoTab.tsx', 'src/dashboard/KampeTab.jsx']) {
    assert.doesNotMatch(read(f), /sessionStorage|localStorage/, f);
  }
});

test('chatten er den samme på 2v2, turnering og ligahold', () => {
  const event = read('src/components/chat/EventChat.jsx');
  assert.match(event, /<ChatMessageList\b/);
  assert.match(event, /<ChatInputBar\b/);
  assert.match(event, /Prøv igen/);
  assert.match(read('src/dashboard/LigaTeamChatPanel.jsx'), /<EventChat\b/);
  assert.match(read('src/dashboard/KampeTab.jsx'), /<EventChat\b/);
  assert.match(read('src/features/americano/AmericanoChatPanel.tsx'), /<EventChat\b/);
});

test('en besked, der ikke blev sendt, kommer tilbage i feltet', () => {
  assert.match(read('src/dashboard/KampeTab.jsx'), /\[matchId\]: prev\[matchId\] \|\| raw/);
  assert.match(read('src/features/americano/AmericanoChatPanel.tsx'), /setDraft\(\(now\) => now \|\| content\)/);
});

test('"Du er tilmeldt" er det samme kort på 2v2 og turneringer', () => {
  assert.match(read('src/dashboard/KampeTab.jsx'), /<MatchDetailActionCard\b/);
  assert.match(read('src/features/americano/AmericanoChatPanel.tsx'), /<MatchDetailActionCard\b/);
  const tab = read('src/features/americano/AmericanoTab.tsx');
  assert.match(tab, /onLeave=\{joined && !asked && !isCreator && t\.status === 'registration'/);
  assert.match(tab, /onAddToCalendar=\{\(\) => addToCalendar\(t\)\}/);
  assert.match(tab, /Del turneringen/);
});

test('teksten over knappen på en turnering siger, hvad der sker nu', () => {
  const base = { status: 'registration', slots: 8 };
  // Hvor mange der mangler, står over spillerne og på mærket øverst, ikke en gang til (ejeren 29. dec. 2026).
  assert.equal(tournamentNextStepNote({ ...base, joined: true, left: 4 }), '');
  assert.equal(tournamentNextStepNote({ ...base, joined: true, left: 1 }), '');
  assert.equal(tournamentNextStepNote({ ...base, joined: false, left: 4 }), '');
  assert.equal(tournamentNextStepNote({ ...base, joined: false, left: 0 }), 'Alle pladser er taget.');
  assert.equal(tournamentNextStepNote({ ...base, joined: true, canStart: true, left: 0 }), 'I er 8. Start turneringen, når I er klar.');
  assert.match(tournamentNextStepNote({ ...base, joined: true, left: 0 }), /^I er 8\. Den, der har oprettet/);
  assert.equal(tournamentNextStepNote({ status: 'playing', joined: true, left: 0, slots: 8 }), '');
});

test('spillere, som opretteren har sat på, skal selv svare, før turneringen kan starte', () => {
  const base = { status: 'registration', slots: 8, left: 0, joined: true };
  assert.equal(tournamentNextStepNote({ ...base, asked: true, waiting: ['Emma'] }), 'Du er sat på turneringen. Er du med?');
  assert.equal(
    tournamentNextStepNote({ ...base, canStart: true, waiting: ['Emma', 'Bo'] }),
    'Emma og Bo har ikke svaret endnu. Du kan starte, når alle har sagt ja.',
  );
  assert.match(tournamentNextStepNote({ ...base, waiting: ['Emma'] }), /^Emma har ikke svaret endnu\. Turneringen kan starte/);
  assert.equal(tournamentNextStepNote({ ...base, joined: false, waiting: ['Emma'] }), 'Alle pladser er taget.');
  // Begge svar følger med ned på skærmen.
  assert.match(read('src/styles/kampdetalje.css'), /\.pm-kampe-v2-detail-page \.pm-kd-answer \{\s*position: sticky;/);
});

test('kalenderen svarer med det rigtige ord', () => {
  assert.match(calendarResultText('download', 'turneringen'), /tilføje turneringen/);
  assert.match(calendarResultText('opened-ios'), /gemme kampen/);
  assert.match(calendarResultText(false), /Kunne ikke/);
});

test('toplinjen med tilbage-pil er den samme på undersiderne', () => {
  for (const f of ['src/components/kampe/KampeRedesignToolbar.jsx', 'src/components/ScreenSkeleton.jsx']) {
    assert.match(read(f), /pm-subpage-head/, f);
  }
  const css = read('src/responsive.css');
  assert.ok(!css.includes('.pm-kampe-v2-circle-btn'));
  assert.ok(!css.includes('.pm-notifikationer-head'));
});
