import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const unitDir = dirname(fileURLToPath(import.meta.url));

test('E2E auth helper documents captcha bypass via refresh token', async () => {
  const src = await readFile(
    join(unitDir, '../e2e/helpers/supabaseAuth.ts'),
    'utf8',
  );
  assert.match(src, /PLAYWRIGHT_TEST_REFRESH_TOKEN/);
  assert.match(src, /PLAYWRIGHT_TEST_SERVICE_ROLE_KEY/);
  assert.match(src, /isStaleRefreshTokenError/);
  assert.match(src, /seedFromServiceRoleMagicLink/);
  assert.match(src, /grant_type=refresh_token/);
  assert.match(src, /captcha/i);
});

test('testene sætter ikke "sidst aktiv" eller "Aktiv nu" hos den spiller, de logger ind som', async () => {
  const src = await readFile(join(unitDir, '../e2e/helpers/supabaseAuth.ts'), 'utf8');
  assert.match(src, /last_active_at: _hidden/);
  assert.match(src, /routeWebSocket\([\s\S]*"track"/);
  // Skal ske før login, så det gælder fra første side.
  assert.match(src, /export async function seedPlaywrightAuth\([^{]*\{\s*await hidePlaywrightActivity\(page\)/);
  // Navnene i appen, som testhjælperen kender. Ændres de her, skal hjælperen følge med.
  assert.match(await readFile(join(unitDir, '../../src/lib/AuthContext.jsx'), 'utf8'), /\.from\('profiles'\)\s*\.update\(\{ last_active_at:/);
  assert.match(await readFile(join(unitDir, '../../src/lib/presence.js'), 'utf8'), /channel\.track\(/);
});
