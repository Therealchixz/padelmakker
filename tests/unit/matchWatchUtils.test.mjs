import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { pushPolicy } from '../../supabase/functions/dispatch-push/pushRules.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

test('match watch RPC and client helper exist', () => {
  const sql = readFileSync(join(root, 'supabase/migrations_archive/20260522120000_match_watch_discovery.sql'), 'utf8');
  assert.match(sql, /match_watch_enabled/);
  assert.match(sql, /notify_match_watchers/);
  assert.match(sql, /discovery_notifications_today_count/);
  assert.match(readFileSync(join(root, 'supabase/sql/discovery_notification_limits.sql'), 'utf8'), /p_types text\[\]/);

  const client = readFileSync(join(root, 'src/lib/matchWatchUtils.js'), 'utf8');
  assert.match(client, /notify_match_watchers/);
  assert.match(client, /match_watch_match/);
});

test('nye kampe hører til kontakten "Nye kampe & makkere"', () => {
  assert.equal(pushPolicy('match_watch_match').channel, 'opdagelse');
  const prefs = readFileSync(join(root, 'src/lib/notificationPreferences.js'), 'utf8');
  assert.match(prefs, /opdagelse/);
});
