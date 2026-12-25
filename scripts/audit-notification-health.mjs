#!/usr/bin/env node
/**
 * Statisk sundhedstjek for notifikationer / RPC / push.
 * Kør: node scripts/audit-notification-health.mjs
 * Exit 1 ved fund (egnet til CI).
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUSH_POLICIES } from '../supabase/functions/dispatch-push/pushRules.js';
import { KAMPE_NOTIFICATION_TYPES } from '../src/lib/kampeNotificationTypes.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const issues = [];

function read(rel) {
  return readFileSync(join(root, rel), 'utf8');
}

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, acc);
    else if (name.endsWith('.sql')) acc.push(p);
  }
  return acc;
}

function extractCreateFunctions(sql, file) {
  const re = /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.(\w+)\s*\(([^)]*)\)/gi;
  const out = [];
  let m;
  while ((m = re.exec(sql)) !== null) {
    const args = m[2]
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
    out.push({ name: m[1], args, file });
  }
  return out;
}

// 1) Duplicate RPC signatures in migrations (deployed path — not archived supabase/sql/)
const byName = new Map();
for (const file of walk(join(root, 'supabase/migrations'))) {
  const rel = file.slice(root.length + 1);
  for (const fn of extractCreateFunctions(read(rel), rel)) {
    const key = fn.name;
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(fn);
  }
}

function isLegacyNotificationSig(args) {
  return !args.includes('p_entity_type') && !args.includes('p_entity_id');
}

function migrationVersion(file) {
  const m = /(\d{14})_/.exec(file.replace(/\\/g, '/').split('/').pop() || '');
  return m ? m[1] : '';
}

/**
 * Find en historisk migration paa navn. Efter sammenlaegningen (20. sep. 2026)
 * ligger de 150 gamle filer i supabase/migrations_archive/, mens
 * supabase/migrations/ kun rummer baseline. Begge steder er "historikken".
 */
function findMigration(fragment) {
  for (const dir of ['supabase/migrations', 'supabase/migrations_archive']) {
    const abs = join(root, dir);
    if (!existsSync(abs)) continue;
    const hit = readdirSync(abs).find((name) => name.includes(fragment));
    if (hit) return join(dir, hit);
  }
  return null;
}

// Legacy definitions are harmless when a LATER migration drops that overload
// (migrations run in timestamp order and are never re-run).
const dropOverloadPath = findMigration('drop_duplicate_notification_rpc_overloads');
const dropOverloadVersion = dropOverloadPath ? migrationVersion(dropOverloadPath) : '';
const dropOverloadSql = dropOverloadPath
  ? read(dropOverloadPath)
  : '';

for (const [name, defs] of byName) {
  if (!name.startsWith('create_notification')) continue;
  const droppedLater = dropOverloadSql.includes(`DROP FUNCTION IF EXISTS public.${name}`);
  const legacy = defs.filter(
    (d) =>
      isLegacyNotificationSig(d.args) &&
      !(droppedLater && migrationVersion(d.file) < dropOverloadVersion),
  );
  const modern = defs.filter((d) => !isLegacyNotificationSig(d.args));
  if (legacy.length > 0 && modern.length > 0) {
    issues.push({
      severity: 'high',
      code: 'RPC_OVERLOAD',
      message: `${name}: legacy 5-param SQL coexists with 7-param migrations (risk if old scripts re-run)`,
      detail: [
        'Legacy:',
        ...legacy.map((d) => `  - ${d.file}`),
        'Modern:',
        ...modern.slice(0, 4).map((d) => `  - ${d.file}`),
        modern.length > 4 ? `  - … +${modern.length - 4} more` : '',
      ].join('\n'),
    });
  }
}

// 2) DROP migration present (timestamp prefix may differ between local/remote sync)
const dropMigrationPath = findMigration('drop_duplicate_notification_rpc_overloads');
const dropMigration = dropMigrationPath ? read(dropMigrationPath) : '';
if (
  !dropMigration.includes('DROP FUNCTION IF EXISTS public.create_notification_for_user')
) {
  issues.push({
    severity: 'high',
    code: 'MISSING_DROP_MIGRATION',
    message: 'Migration to drop duplicate notification RPC overloads is missing or incomplete',
  });
}

// 3) Client always sends entity RPC args
const notifJs = read('src/lib/notifications.js');
if (notifJs.includes('if (!entityType || !entityId) return {}')) {
  issues.push({
    severity: 'high',
    code: 'ENTITY_ARGS_OMITTED',
    message: 'notifications.js may omit p_entity_type/p_entity_id (Postgres overload ambiguity)',
  });
}
if (!notifJs.includes('p_entity_type: entityType')) {
  issues.push({
    severity: 'high',
    code: 'ENTITY_ARGS_MISSING',
    message: 'notifications.js does not always pass p_entity_type',
  });
}

// 4) Every type the app writes has a rule for the phone (dispatch-push/pushRules.js)
const ruleTypes = new Set(Object.keys(PUSH_POLICIES));
const critical = [
  'direct_message', 'match_invite', 'americano_invite', 'seeking_player', 'result_error_report', 'user_report', 'system_flag',
];
for (const t of new Set([...critical, ...KAMPE_NOTIFICATION_TYPES])) {
  if (!ruleTypes.has(t)) {
    issues.push({ severity: 'medium', code: 'PUSH_RULE_MISSING', message: `pushRules.js has no rule for type: ${t}` });
  }
}
// The database queues every message itself. An app that sends too would ring twice.
if (/functions\/v1\/send-push/.test(notifJs)) {
  issues.push({ severity: 'high', code: 'CLIENT_PUSH', message: 'notifications.js sends push itself (the database already does)' });
}

// 5) KampeTab known footguns
const kampe = read('src/dashboard/KampeTab.jsx');
const kickBlock = kampe.slice(kampe.indexOf('const kickPlayer'), kampe.indexOf('const startMatch'));
const kickNotifyAt = kickBlock.indexOf('createNotification');
const kickDeleteAt = kickBlock.indexOf('.from("match_players").delete');
if (kickNotifyAt >= 0 && kickDeleteAt >= 0 && kickNotifyAt > kickDeleteAt) {
  issues.push({
    severity: 'high',
    code: 'KICK_NOTIFY_ORDER',
    message: 'kickPlayer notifies after DELETE (RPC may fail)',
  });
}
if (kampe.includes('Anmodning afvist') && kampe.includes("'match_cancelled'")) {
  const rejectBlock = kampe.slice(kampe.indexOf('rejectJoinRequest'));
  if (rejectBlock.slice(0, 800).includes('match_cancelled')) {
    issues.push({
      severity: 'medium',
      code: 'REJECT_WRONG_TYPE',
      message: 'rejectJoinRequest uses match_cancelled for user not in match (RPC may fail)',
    });
  }
}
const unawaited = (kampe.match(/createNotification\(/g) || []).length;
const awaited = (kampe.match(/await createNotification\(/g) || []).length;
if (unawaited > awaited) {
  issues.push({
    severity: 'medium',
    code: 'UNAWAITED_NOTIFY',
    message: `KampeTab has ${unawaited - awaited} createNotification call(s) without await`,
  });
}

const americano = read('src/features/americano/AmericanoTab.tsx');
const deleteBlock = americano.slice(
  americano.indexOf('const deleteTournament'),
  americano.indexOf('if (loading)'),
);
const cancelNotifyAt = deleteBlock.indexOf('notifyAmericanoTournamentCancelled');
const cancelDeleteAt = deleteBlock.indexOf(".from('americano_tournaments').delete");
if (cancelNotifyAt >= 0 && cancelDeleteAt >= 0 && cancelNotifyAt > cancelDeleteAt) {
  issues.push({
    severity: 'high',
    code: 'AMERICANO_CANCEL_NOTIFY_ORDER',
    message: 'deleteTournament notifies after DELETE (RPC/entity auth may fail)',
  });
}

// 6) Deprecated SQL scripts without warning
for (const rel of [
  'supabase/sql/create_notification_rpc.sql',
  'supabase/sql/create_notifications_batch_rpc.sql',
  'supabase/sql/liga_invite_notification_rpc.sql',
]) {
  try {
    const body = read(rel);
    if (!body.includes('DEPRECATED') && !body.includes('DO NOT RUN')) {
      issues.push({
        severity: 'medium',
        code: 'DEPRECATED_SQL',
        message: `${rel} has no DEPRECATED warning (risk of re-creating overloads)`,
      });
    }
  } catch {
    /* ignore */
  }
}

// Report
console.log('# Notification health audit\n');
if (issues.length === 0) {
  console.log('No issues found.\n');
  process.exit(0);
}

const order = { high: 0, medium: 1, low: 2 };
issues.sort((a, b) => order[a.severity] - order[b.severity]);

for (const i of issues) {
  console.log(`## [${i.severity.toUpperCase()}] ${i.code}`);
  console.log(i.message);
  if (i.detail) console.log(i.detail);
  console.log('');
}

console.log(`Total: ${issues.length} issue(s)\n`);
process.exit(issues.some((x) => x.severity === 'high') ? 1 : 0);
