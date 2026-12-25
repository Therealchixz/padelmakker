import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  filterReturnFromState,
  FILTER_RETURN_HJEM,
  FILTER_RETURN_MAKKERE,
  FILTER_RETURN_KAMPE,
  FILTER_RETURN_PROFIL,
  FILTER_RETURN_BESKEDER,
} from '../../src/lib/filterReturnNavigation.js';

test('filterReturnFromState accepterer kendte faner', () => {
  assert.equal(filterReturnFromState({ filterReturnTo: FILTER_RETURN_MAKKERE }), FILTER_RETURN_MAKKERE);
  assert.equal(filterReturnFromState({ filterReturnTo: FILTER_RETURN_KAMPE }), FILTER_RETURN_KAMPE);
  assert.equal(filterReturnFromState({ filterReturnTo: FILTER_RETURN_PROFIL }), FILTER_RETURN_PROFIL);
  assert.equal(filterReturnFromState({ filterReturnTo: FILTER_RETURN_HJEM }), FILTER_RETURN_HJEM);
  assert.equal(filterReturnFromState({ filterReturnTo: '/evil' }), FILTER_RETURN_PROFIL);
  assert.equal(filterReturnFromState(null), FILTER_RETURN_PROFIL);
});

test('Kampfilter kan vende tilbage til Indstillinger for notifikationer', () => {
  assert.equal(FILTER_RETURN_BESKEDER, '/dashboard/notifikationer/indstillinger');
  assert.equal(filterReturnFromState({ filterReturnTo: FILTER_RETURN_BESKEDER }), FILTER_RETURN_BESKEDER);
  const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../src/pages/NotifikationerPage.jsx'), 'utf8');
  // Adressen fra før 25. dec. 2026 står i gamle mails og gemte faner.
  assert.match(page, /get\('indstillinger'\) === '1'\) return <Navigate to=\{SETTINGS_PATH\} replace \/>/);
});

test('adminSub deep link values', () => {
  const dash = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../src/dashboard/DashboardPage.jsx'), 'utf8');
  assert.match(dash, /raw === "result_errors" \|\| raw === "reports"/);
  assert.match(dash, /setAdminInitialSubTab\(raw\)/);
});

test('"Besked om nye makkere" åbnes fra "Synlig som makker" og fra indstillingerne, og går tilbage dertil', () => {
  const makkere = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../../src/dashboard/MakkereTab.jsx'),
    'utf8',
  );
  assert.match(makkere, /<ActiveSeekingPanel[\s\S]*?filterReturnTo=\{FILTER_RETURN_MAKKERE\}/);
  assert.doesNotMatch(makkere, /navigate\('\/dashboard\/makker-filter'/);
  const settings = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../../src/pages/NotificationSettingsPage.jsx'),
    'utf8',
  );
  assert.match(settings, /navigate\(page, \{ state: \{ filterReturnTo: FILTER_RETURN_BESKEDER \} \}\)/);
  assert.match(settings, /goTo\('\/dashboard\/makker-filter'\)/);
});

test('AmericanoResultsPanel undgår DB-migration i bruger-toast', () => {
  const panel = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../../src/features/americano/AmericanoResultsPanel.tsx'),
    'utf8',
  );
  assert.doesNotMatch(panel, /DB-migration/);
});
