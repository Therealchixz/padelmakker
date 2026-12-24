import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeAuthReturnPath,
  authReturnSignupUrl,
  mapAuthReturnToDashboardPath,
  loggedOutTarget,
  readAuthReturnFromSearch,
  peekAuthReturnPath,
} from '../../src/lib/authReturnPath.js';

const MATCH_ID = '11111111-1111-1111-1111-111111111111';
const TOURNAMENT_ID = '22222222-2222-2222-2222-222222222222';

test('readAuthReturnFromSearch ignores empty search without recursing', () => {
  assert.doesNotThrow(() => readAuthReturnFromSearch(''));
  assert.doesNotThrow(() => readAuthReturnFromSearch('?'));
});

test('readAuthReturnFromSearch persists next from query string', () => {
  const storage = new Map();
  const original = globalThis.sessionStorage;
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      setItem: (k, v) => storage.set(k, v),
      getItem: (k) => storage.get(k) ?? null,
      removeItem: (k) => storage.delete(k),
    },
  });
  try {
    readAuthReturnFromSearch(`?next=${encodeURIComponent(`/kamp/${MATCH_ID}`)}`);
    assert.equal(peekAuthReturnPath(), `/kamp/${MATCH_ID}`);
  } finally {
    if (original === undefined) delete globalThis.sessionStorage;
    else Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: original });
  }
});

test('sanitizeAuthReturnPath accepts public share and dashboard kampe paths', () => {
  assert.equal(sanitizeAuthReturnPath(`/kamp/${MATCH_ID}`), `/kamp/${MATCH_ID}`);
  assert.equal(sanitizeAuthReturnPath(`/turnering/${TOURNAMENT_ID}`), `/turnering/${TOURNAMENT_ID}`);
  assert.equal(sanitizeAuthReturnPath(`/dashboard/kampe/2v2/${MATCH_ID}`), `/dashboard/kampe/2v2/${MATCH_ID}`);
  assert.equal(sanitizeAuthReturnPath('https://evil.test/kamp/x'), null);
  assert.equal(sanitizeAuthReturnPath('/admin'), null);
});

test('authReturnSignupUrl encodes safe next param', () => {
  assert.equal(authReturnSignupUrl(`/kamp/${MATCH_ID}`), `/opret?next=${encodeURIComponent(`/kamp/${MATCH_ID}`)}`);
  assert.equal(authReturnSignupUrl('/evil'), '/opret');
});

test('mapAuthReturnToDashboardPath maps public paths to dashboard detail routes', () => {
  assert.equal(mapAuthReturnToDashboardPath(`/kamp/${MATCH_ID}`), `/dashboard/kampe/2v2/${MATCH_ID}`);
  assert.equal(mapAuthReturnToDashboardPath(`/turnering/${TOURNAMENT_ID}`), `/dashboard/kampe/americano/${TOURNAMENT_ID}`);
  assert.equal(mapAuthReturnToDashboardPath('/unknown'), '/dashboard/hjem');
});

test('et link fra en mail huskes, når man først skal logge ind', () => {
  const kamp = `/dashboard/kampe/2v2/${MATCH_ID}`;
  assert.equal(loggedOutTarget(kamp), `/login?next=${encodeURIComponent(kamp)}`);
  const besked = `/dashboard/beskeder?med=${MATCH_ID}&kilde=mail`;
  assert.equal(loggedOutTarget('/dashboard/beskeder', `?med=${MATCH_ID}&kilde=mail`), `/login?next=${encodeURIComponent(besked)}`);
  assert.equal(mapAuthReturnToDashboardPath(besked), besked);
  // Åbner man bare appen, vises forsiden.
  assert.equal(loggedOutTarget('/dashboard'), '/');
  assert.equal(loggedOutTarget('/dashboard/hjem'), '/');
  assert.equal(loggedOutTarget('/dashboard/hjem', '?forslag=open'), `/login?next=${encodeURIComponent('/dashboard/hjem?forslag=open')}`);
  // Mærkelige tegn i linket: siden uden dem, aldrig ud af appen.
  assert.equal(loggedOutTarget('/dashboard/kampe', '?x=<script>'), `/login?next=${encodeURIComponent('/dashboard/kampe')}`);
  assert.equal(sanitizeAuthReturnPath('/dashboard/../login'), null);
  assert.equal(sanitizeAuthReturnPath('/dashboard//evil.test/\\x'), null);
});
