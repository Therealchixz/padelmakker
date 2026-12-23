/**
 * Lytter appen på bare én tabel, der ikke er i databasens `supabase_realtime`, kommer der ingen
 * ændringer fra nogen af tabellerne på samme forbindelse. Det var sket i KampeTab, DashboardPage,
 * AuthContext og AdminTab (fundet 23. dec. 2026, da appen blev spillet igennem).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (
  e.isDirectory() ? files(join(dir, e.name)) : /\.(jsx?|tsx?)$/.test(e.name) ? [join(dir, e.name)] : []
));

function publishedTables() {
  const tables = new Set();
  for (const name of readdirSync('supabase/migrations')) {
    const sql = readFileSync(join('supabase/migrations', name), 'utf8');
    for (const m of sql.matchAll(/ALTER PUBLICATION "?supabase_realtime"? ADD TABLE (?:ONLY )?"?public"?\."?([a-z_]+)"?/gi)) tables.add(m[1]);
  }
  const sql = readFileSync('supabase/sql/afbud_ventelister_og_lukkede_kampe.sql', 'utf8');
  const list = sql.match(/FOREACH t IN ARRAY ARRAY\[([^\]]+)\]/)?.[1] || '';
  for (const m of list.matchAll(/'([a-z_]+)'/g)) tables.add(m[1]);
  return tables;
}

test('alt, appen lytter på, bliver sendt ud af databasen', () => {
  const published = publishedTables();
  assert.ok(published.size >= 15, [...published].join(', '));
  const listened = new Map();
  for (const file of files('src')) {
    const code = readFileSync(file, 'utf8');
    if (!/postgres_changes|useLiveRefetch\(/.test(code)) continue;
    for (const m of code.matchAll(/\btable: ?['"]([a-z_]+)['"]/g)) listened.set(m[1], file);
  }
  assert.ok(listened.size >= 13, [...listened.keys()].join(', '));
  for (const [table, file] of listened) assert.ok(published.has(table), `${file} lytter på ${table}, som ikke sendes ud`);
});

test('turnering og liga følger med, når andre skriver et resultat', () => {
  assert.match(readFileSync('src/features/americano/AmericanoResultsPanel.tsx', 'utf8'), /table: 'americano_matches', filter: `tournament_id=eq\.\$\{tournament\.id\}`/);
  assert.match(readFileSync('src/dashboard/LigaTab.jsx', 'utf8'), /table: 'league_matches', filter: `league_id=eq\.\$\{embedDetailLeagueId\}`/);
});
