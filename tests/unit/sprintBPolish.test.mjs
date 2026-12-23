import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dir = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(join(dir, rel), 'utf8');

test('Baner åbnes fra Kampe og hører til Kampe i bundmenuen; Beskeder i toplinjen', () => {
  const dash = read('../../src/dashboard/DashboardPage.jsx');
  const mere = read('../../src/dashboard/MereTab.jsx');
  assert.match(dash, /moreTabIds = \["mere", "ranking", "profil", "admin"\]/);
  assert.match(dash, /id === "kampe" \? \(tab === "kampe" \|\| tab === "baner"\)/);
  assert.doesNotMatch(mere, /label="Baner"/);
  assert.doesNotMatch(mere, /label="Beskeder"/);
  assert.match(read('../../src/dashboard/BanerTab.jsx'), /<ScreenHeader title="Baner" back="mobile" backTo="\/dashboard\/kampe" \/>/);
  assert.match(read('../../src/dashboard/KampeTab.jsx'), /onCourts=\{\(\) => navigate\("\/dashboard\/baner"\)\}/);
});

test('Sprint B: Americano create labels are aligned', () => {
  assert.match(read('../../src/features/americano/CreateAmericanoTournamentForm.tsx'), /name="Opret Americano\/Mexicano"/);
  assert.doesNotMatch(read('../../src/dashboard/KampeTab.jsx'), /Opret turnering/);
});

test('Sprint B: chat header has no disabled More button', () => {
  const header = read('../../src/components/chat/ChatThreadHeader.jsx');
  assert.doesNotMatch(header, /Flere valg/);
  assert.doesNotMatch(header, /MoreVertical/);
  assert.match(header, /actionsSlot \|\| null/);
});

test('Sprint B: BanerTab uses abort + cache TTL', () => {
  const schedule = read('../../src/components/VenueSchedule.jsx');
  assert.match(schedule, /AbortController/);
  assert.match(schedule, /force: true/);
  assert.match(read('../../src/lib/venueSlots.js'), /CACHE_TTL_MS = 60_000/);
});

test('Sprint B: signup copy is honest about funnel', () => {
  const onboarding = read('../../src/pages/OnboardingPage.jsx');
  // Efter profilen kommer en SMS-kode, og så er man inde (e-mail bekræftes senere) — det skal stå på første skærm.
  assert.match(onboarding, /Fire korte trin og en SMS-kode/);
  assert.doesNotMatch(onboarding, /under 2 minutter/);
  // Antallet i teksten skal passe med trin-stregerne (QA 14. okt. 2026: der stod "Tre trin" over fire streger).
  const stepCount = onboarding.match(/const stepTitles = \[([^\]]*)\]/)[1].split(',').length;
  assert.equal(stepCount, 4);
  assert.match(onboarding, /Fire korte trin/);
  assert.doesNotMatch(onboarding, /Tre trin/);
});
