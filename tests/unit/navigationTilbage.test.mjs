import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), 'utf8');
const files = (dir) => readdirSync(join(root, dir)).flatMap((name) => {
  const p = `${dir}/${name}`;
  return statSync(join(root, p)).isDirectory() ? files(p) : /\.(jsx|tsx)$/.test(name) ? [p] : [];
});

test('de fælles vinduer lukker på telefonens tilbage', () => {
  assert.match(read('src/components/AppModal.jsx'), /useCloseOnBack\(open && closeOnBack, closeOnEscape \? onClose : undefined\)/);
  assert.match(read('src/components/BottomSheet.jsx'), /useCloseOnBack\(open, onClose\)/);
  assert.match(read('src/components/ConfirmDialog.jsx'), /useCloseOnBack\(true, notice \? onConfirm : onCancel\)/);
});

test('hvert hjemmelavet vindue kender telefonens tilbage', () => {
  // GuidedTour og WelcomeScreen vises én gang og har deres egne knapper; cookie-linjen er ikke et vindue.
  const own = files('src').filter((p) => {
    const s = read(p);
    return (/role="(alert)?dialog"/.test(s) && /aria-modal/.test(s)) || (/position: 'fixed'/.test(s) && /inset: 0/.test(s));
  });
  // De to detaljeark er sider i appen (presentation="page"); arket bruges kun på udviklersiden.
  const skip = ['KampeMatchDetailSheet', 'AmericanoDetailSheet', 'GuidedTourOverlay', 'WelcomeScreen', 'CookieNoticeBar', 'MobileChatOverlay', 'DashboardPage'];
  const missing = own.filter((p) => !skip.some((n) => p.includes(n)) && !/useCloseOnBack\(/.test(read(p)));
  assert.deepEqual(missing, []);
});

test('vinduer, man skal svare på, kan ikke lukkes med tilbage', () => {
  for (const f of ['BanNoticeModal', 'CityRequiredModal', 'PendingResultConfirmModal']) {
    assert.match(read(`src/components/${f}.jsx`), /closeOnBack=\{false\}/, f);
  }
});

test('alle tilbage-pile i toppen er den samme knap (pil + træk med fingeren)', () => {
  const back = read('src/components/BackButton.jsx');
  assert.match(back, /useSwipeBack\(ref, press\)/);
  const own = files('src').filter((p) => !p.endsWith('BackButton.jsx') && /pm-subpage-head-back/.test(read(p)) && !/BackButton/.test(read(p)));
  assert.deepEqual(own, []);
});

test('"vil du gå tilbage?" må ikke lytte i capture: så forsvandt det første bogstav', () => {
  assert.doesNotMatch(read('src/lib/useCloseOnBack.js'), /onInputCapture|onClickCapture/);
});

test('trinnene i en formular er skridt, tilbage kan gå igennem', () => {
  for (const f of ['src/pages/OnboardingPage.jsx', 'src/components/opret/OpretTrin.jsx']) {
    assert.match(read(f), /useStepsOnBack\(/, f);
  }
  for (const f of ['src/components/kampe/CreateMatchForm.jsx', 'src/features/americano/CreateAmericanoTournamentForm.tsx', 'src/dashboard/CreateLeagueForm.jsx']) {
    assert.match(read(f), /useOpretTrin\(/, f);
  }
});

test('kun den installerede app får sider lagt bag en direkte åbnet side', () => {
  assert.match(read('src/main.jsx'), /if \(isInStandalone\(\)\) seedBackStack\(window\)/);
});

test('brugere ser ikke tekniske beskeder, når en turnering ikke kan oprettes', () => {
  assert.doesNotMatch(read('src/features/americano/CreateAmericanoTournamentForm.tsx'), /americano_schema|Supabase\?/);
});
