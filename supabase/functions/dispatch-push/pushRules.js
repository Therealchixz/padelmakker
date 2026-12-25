/**
 * Reglerne for beskeder på telefonen. Ét sted, og uden netværk eller database, så testene i
 * tests/unit/pushRules.test.mjs kan køre dem direkte.
 *
 * dispatch-push/index.ts henter rækkerne fra køen (claim_push_outbox) og spørger her:
 *   1. skal den sendes nu, senere eller slet ikke?   -> decidePush
 *   2. hvad står der, og hvor fører et tryk hen?      -> buildPush
 *   3. hvor længe skal den vente på en slukket telefon? -> pushTtlSeconds
 *
 * level   critical = modtageren skal gøre noget, eller en aftale er ændret ("Kun det vigtige" tager dem med)
 * silent  true = vises uden lyd
 * quietSeconds  kommer der én til om det samme inden da, bytter den plads med den gamle uden lyd
 */
const DEFAULT_POLICY = Object.freeze({
  channel: 'system', level: 'normal', sendPush: true, silent: true, urgency: 'normal', quietSeconds: 60,
});

const important = (channel, more = {}) => ({ channel, level: 'critical', silent: false, urgency: 'high', quietSeconds: 20, ...more });
const audible = (channel, more = {}) => ({ channel, silent: false, ...more });
const quiet = (channel, more = {}) => ({ channel, silent: true, ...more });

export const PUSH_POLICIES = Object.freeze({
  // Beskeder fra andre spillere
  direct_message: audible('chat', { urgency: 'high', quietSeconds: 60 }),
  match_chat: audible('chat', { urgency: 'high', quietSeconds: 600 }),

  // Noget, man skal svare på
  match_invite: important('invitation'),
  americano_invite: important('invitation'),
  match_proposal: important('invitation'),
  match_proposal_reminder: important('invitation'),
  team_invite: important('liga'),
  result_submitted: important('resultat'),

  // En aftale er ændret
  match_cancelled: important('kampe'),
  match_updated: important('kampe'),
  match_proposal_confirmed: important('kampe'),
  americano_cancelled: important('kampe'),
  league_cancelled: important('liga'),
  match_proposal_declined: audible('kampe'),
  match_join: audible('kampe', { quietSeconds: 600 }),
  match_full: audible('kampe'),
  americano_full: audible('kampe'),
  americano_started: audible('kampe', { urgency: 'high' }),
  americano_completed: audible('kampe'),
  americano_spot_open: quiet('kampe'),
  league_full: audible('liga'),
  league_started: audible('liga'),
  league_completed: audible('liga'),
  team_invite_accepted: audible('liga'),
  team_invite_declined: audible('liga'),

  // Påmindelser
  match_reminder: audible('kampe', { urgency: 'high' }),
  tournament_reminder: audible('kampe', { urgency: 'high' }),
  result_nudge: quiet('resultat'),
  result_confirmed: quiet('resultat'),

  // Tilbud
  match_watch_match: audible('opdagelse', { urgency: 'high', quietSeconds: 7200 }),
  makker_suggestion: audible('opdagelse', { quietSeconds: 7200 }),
  seeking_player: quiet('opdagelse', { urgency: 'low', quietSeconds: 7200 }),
  open_matches_weekly: quiet('opdagelse', { urgency: 'low' }),

  // Kun i appen
  elo_change: { channel: 'elo', sendPush: false },
  welcome: { channel: 'system', sendPush: false },

  // Drift
  push_test: important('system', { quietSeconds: 0 }),
  growth_campaign_winner: important('system'),
  system_flag: important('admin'),
  result_error_report: important('admin'),
  user_report: important('admin'),
});

/** Tæller med under "Kun det vigtige" sammen med alle critical. */
const ALSO_IMPORTANT = new Set(['match_reminder', 'tournament_reminder', 'result_nudge', 'result_confirmed']);

/** Handler om noget, der endnu ikke er sket. Er det begyndt eller aflyst, er beskeden uden værdi. */
const ONLY_BEFORE_START = new Set([
  'match_invite', 'americano_invite', 'match_proposal', 'match_proposal_reminder', 'match_join', 'match_full',
  'match_updated', 'match_reminder', 'tournament_reminder', 'americano_full', 'americano_spot_open',
  'match_watch_match', 'seeking_player',
]);
/** Tilbud om en plads: er kampen fuld, er der ikke noget at tilbyde. */
const NEEDS_FREE_SEAT = new Set(['match_watch_match', 'seeking_player']);
const CANCELLED = new Set(['match_cancelled', 'americano_cancelled', 'league_cancelled']);
const REMINDERS = new Set(['match_reminder', 'tournament_reminder']);

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function pushPolicy(type) {
  const key = String(type || '').trim().toLowerCase();
  return { ...DEFAULT_POLICY, ...(PUSH_POLICIES[key] || {}), type: key || 'unknown' };
}

export function isImportantPush(type) {
  const policy = pushPolicy(type);
  return policy.level === 'critical' || ALSO_IMPORTANT.has(policy.type);
}

/** Det, brugeren har valgt under Notifikationer. Giver null, hvis den må sendes. */
export function blockedByPrefs(prefs, type) {
  if (type === 'push_test') return null;
  const level = typeof prefs?.pushLevel === 'string' ? prefs.pushLevel : 'all';
  if (level === 'off' || (level === 'important' && !isImportantPush(type))) return 'push_level';
  // "Åbne kampe, når du har været væk" har sit eget valg.
  if (type === 'open_matches_weekly' && prefs?.reactivationOpenMatches === 'off') return 'user_prefs';
  const { channel } = pushPolicy(type);
  const switches = prefs?.push && typeof prefs.push === 'object' ? prefs.push : {};
  return switches[channel === 'admin' ? 'system' : channel] === false ? 'user_prefs' : null;
}

const COPENHAGEN = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Copenhagen', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function copenhagenClock(now) {
  const part = {};
  for (const p of COPENHAGEN.formatToParts(new Date(now))) part[p.type] = Number(p.value);
  return { hour: part.hour, minute: part.minute, second: part.second };
}

/** Er det nat hos brugeren (standard kl. 22-7)? Så giver den tidspunktet, natten er slut. Ellers null. */
export function quietUntil(prefs, now) {
  const q = prefs?.quietHours && typeof prefs.quietHours === 'object' ? prefs.quietHours : {};
  if (q.enabled === false) return null;
  const hourOr = (v, fallback) => (Number.isInteger(v) && v >= 0 && v <= 23 ? v : fallback);
  const start = hourOr(q.start, 22);
  const end = hourOr(q.end, 7);
  const { hour, minute, second } = copenhagenClock(now);
  const within = start === end ? false : start > end ? hour >= start || hour < end : hour >= start && hour < end;
  if (!within) return null;
  // Kører der sommertid ind over natten, er vi en time forkert på den. Så spørger køen bare igen.
  return now + (((end - hour + 24) % 24) * 3600 - minute * 60 - second) * 1000;
}

/** Må den ringe om natten? Kun når det gælder noget, der begynder, før man når at se det om morgenen. */
export function ringsAtNight(row, morning, now) {
  const { type, level } = pushPolicy(row.type);
  if (type === 'push_test') return true;
  if (level !== 'critical' && !REMINDERS.has(type)) return false;
  if (row.starts_at) {
    const start = Date.parse(row.starts_at);
    return start > now && start < morning + 3 * HOUR;
  }
  // Kampen er slettet, så vi kender ikke tiden. Hellere én gang for meget end en tur forgæves.
  return CANCELLED.has(type);
}

/**
 * Skal beskeden sendes?
 * @returns {{ action: 'send' | 'skip' | 'wait', reason?: string, until?: number }}
 */
export function decidePush(row, now = Date.now()) {
  const policy = pushPolicy(row.type);
  if (row.gone) return { action: 'skip', reason: 'deleted' };
  if (row.is_read) return { action: 'skip', reason: 'read' };
  if (!policy.sendPush) return { action: 'skip', reason: 'in_app_only' };
  const blocked = blockedByPrefs(row.prefs, policy.type);
  if (blocked) return { action: 'skip', reason: blocked };

  if (ONLY_BEFORE_START.has(policy.type)) {
    if (row.still_open === false) return { action: 'skip', reason: 'closed' };
    if (row.starts_at && Date.parse(row.starts_at) <= now) return { action: 'skip', reason: 'started' };
    if (NEEDS_FREE_SEAT.has(policy.type) && row.is_full) return { action: 'skip', reason: 'full' };
  }
  if (policy.type === 'result_nudge' && row.has_result) return { action: 'skip', reason: 'has_result' };

  const morning = quietUntil(row.prefs, now);
  if (morning && !ringsAtNight(row, morning, now)) return { action: 'wait', reason: 'quiet_hours', until: morning };
  return { action: 'send' };
}

/** Siden, telefonen åbner. Samme steder som klokken i appen (src/lib/notificationClickTarget.js). */
export function pushPath(row) {
  const { type } = pushPolicy(row.type);
  const entity = String(row.entity_type || '').toLowerCase();
  const id = row.entity_id ? encodeURIComponent(String(row.entity_id)) : '';
  if (type === 'direct_message') return row.sender_id ? `/dashboard/beskeder?med=${encodeURIComponent(String(row.sender_id))}` : '/dashboard/beskeder';
  if (type === 'push_test') return '/dashboard/notifikationer';
  if (type === 'result_error_report') return '/dashboard/admin?adminSub=result_errors';
  if (type === 'user_report') return '/dashboard/admin?adminSub=reports';
  if (type === 'makker_suggestion') return id ? `/dashboard/makkere?profile=${id}` : '/dashboard/makkere';
  // Det, beskeden handler om, er væk, så listen er det rigtige sted.
  if (type === 'match_cancelled') return '/dashboard/kampe';
  if (type === 'americano_cancelled') return '/dashboard/kampe?format=americano';
  if (type === 'league_cancelled') return '/dashboard/kampe?format=liga';
  if (type === 'match_chat' && entity === 'league') return '/dashboard/beskeder';
  if (type === 'match_proposal' || type === 'match_proposal_reminder') return `/dashboard/hjem?forslag=${id || 'open'}`;
  const chat = type === 'match_chat' ? '?chat=1' : '';
  if (entity === 'americano' && id) return `/dashboard/kampe/americano/${id}${chat}`;
  if (entity === 'league' && id) return `/dashboard/kampe/liga/${id}`;
  if (row.match_id) return `/dashboard/kampe/2v2/${encodeURIComponent(String(row.match_id))}${chat}`;
  if (entity === 'match_proposal' || type === 'growth_campaign_winner') return '/dashboard/hjem';
  if (type === 'open_matches_weekly') return entity === 'makkere' ? '/dashboard/makkere' : '/dashboard/kampe';
  return '/dashboard/notifikationer';
}

/**
 * Beskeder med samme mærke bytter plads på telefonen. Chat og tilbud må gerne: den nyeste er nok.
 * En ændret eller aflyst kamp må aldrig blive skubbet væk af noget andet, så den får sit eget.
 */
export function pushTag(row) {
  const { type, level } = pushPolicy(row.type);
  if (type === 'direct_message') return `pm:dm:${row.sender_id || 'x'}`;
  const subject = row.match_id || row.entity_id || 'x';
  return level === 'critical' ? `pm:${type}:${subject}:${row.id}` : `pm:${type}:${subject}`;
}

/** Hvor længe beskeden skal vente på en telefon, der er slukket eller uden net. */
export function pushTtlSeconds(row, now = Date.now()) {
  const { type, level } = pushPolicy(row.type);
  const longest = level === 'critical' ? 3 * DAY : DAY;
  if (!ONLY_BEFORE_START.has(type) || !row.starts_at) return longest / 1000;
  return Math.round(Math.max(10 * MINUTE, Math.min(longest, Date.parse(row.starts_at) - now)) / 1000);
}

const PUSH_TEST_TEXT = { title: 'Beskeder virker 🎾', body: 'Sådan ser en besked fra PadelMakker ud.' };

/**
 * Det, der sendes. `web_push: 8030` er Declarative Web Push: iPhone kan vise beskeden selv, også når
 * appens baggrundsprogram er lukket ned. Resten læser public/sw.js.
 */
export function buildPush(row, { origin, soft = false, now = Date.now() }) {
  const policy = pushPolicy(row.type);
  const text = policy.type === 'push_test' ? PUSH_TEST_TEXT : { title: row.title, body: row.body };
  let title = String(text.title || 'PadelMakker');
  const more = Number(row.same_unread) || 0;
  if (more > 1 && policy.channel === 'chat') title = policy.type === 'direct_message' ? `${title} · ${more} nye beskeder` : `${more} nye beskeder i chatten 💬`;
  const body = String(text.body || '');
  const silent = policy.silent || soft;
  const tag = pushTag(row);
  const path = pushPath(row);
  const unread = Math.max(0, Number(row.unread) || 0);
  return {
    tag,
    options: { TTL: pushTtlSeconds(row, now), urgency: policy.urgency },
    payload: {
      web_push: 8030,
      notification: {
        title, body, lang: 'da-DK', dir: 'ltr', navigate: `${origin}${path}`, silent, renotify: !silent, tag,
        icon: `${origin}/icon-192-v2.png`, ...(unread > 0 ? { app_badge: unread } : {}),
      },
      title, body, path, tag, silent, renotify: !silent, unreadCount: unread,
      type: policy.type, channel: policy.channel, level: policy.level,
      matchId: row.match_id || null, entityType: row.entity_type || null, entityId: row.entity_id || null,
    },
  };
}

/** Prøv igen efter 1, 4, 9 og 16 minutter. Femte gang giver vi op. Null = giv op. */
export function retryAt(attempts, now = Date.now()) {
  return attempts >= 5 ? null : now + attempts * attempts * MINUTE;
}
