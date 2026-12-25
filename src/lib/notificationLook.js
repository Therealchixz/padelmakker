import { isExpiredActionNotification, formatNotificationAge } from './notificationAge.js';

/*
 * Hvordan en notifikation ser ud i listen (ejeren 25. dec. 2026: "tjek også notifikations-designet").
 * Klokken og siden Notifikationer bruger det samme, så de altid ligner hinanden.
 */

/** Ikonet siger, hvad det handler om, før man har læst noget. */
const KIND_BY_TYPE = Object.freeze({
  match_invite: 'invite',
  americano_invite: 'invite',
  team_invite: 'invite',
  match_join: 'join',
  match_full: 'full',
  americano_full: 'full',
  league_full: 'full',
  team_invite_accepted: 'full',
  match_proposal: 'full',
  match_proposal_reminder: 'full',
  match_proposal_confirmed: 'full',
  match_chat: 'chat',
  match_cancelled: 'cancelled',
  americano_cancelled: 'cancelled',
  league_cancelled: 'cancelled',
  match_proposal_declined: 'cancelled',
  team_invite_declined: 'cancelled',
  match_updated: 'changed',
  match_reminder: 'time',
  tournament_reminder: 'time',
  result_submitted: 'result',
  result_confirmed: 'result',
  result_nudge: 'result',
  americano_started: 'play',
  league_started: 'play',
  americano_completed: 'trophy',
  league_completed: 'trophy',
  growth_campaign_winner: 'trophy',
  match_watch_match: 'find',
  seeking_player: 'find',
  americano_spot_open: 'find',
  open_matches_weekly: 'find',
  makker_suggestion: 'player',
  elo_change: 'elo',
  result_error_report: 'admin',
  user_report: 'admin',
  system_flag: 'admin',
});

export const notificationKind = (type) => KIND_BY_TYPE[String(type || '')] || 'other';

/** Kun det, der venter på et svar, har en knap. Resten åbner man bare ved at trykke på linjen. */
const ANSWER_LABEL = Object.freeze({
  match_invite: 'Se kampen',
  americano_invite: 'Svar',
  team_invite: 'Svar',
  match_proposal: 'Bekræft',
  match_proposal_reminder: 'Bekræft',
  result_submitted: 'Bekræft',
});

/** Teksten på knappen, eller tom. Er den åbnet, har man set den, og så er knappen væk. */
export function notificationAnswer(n, now = Date.now()) {
  if (!n || n.read || isExpiredActionNotification(n, now)) return '';
  return ANSWER_LABEL[n.type] || '';
}

/** På telefonen fortæller symbolet bagest i titlen, hvad det handler om. I listen gør ikonet det. */
export const notificationTitle = (title) => String(title || '')
  .replace(/(?:\s|\p{Extended_Pictographic}|\u200d|\ufe0f)+$/u, '')
  .trim();

/**
 * Beskeder i den samme kamps chat er én linje.
 * @param {Array<{ id: string, type?: string, match_id?: string | null, created_at?: string, read?: boolean }>} notifs
 */
export function groupNotifications(notifs) {
  const rows = [];
  const chats = new Map();
  for (const n of notifs || []) {
    if (n?.type !== 'match_chat' || n.match_id == null) {
      rows.push(n);
      continue;
    }
    const key = String(n.match_id);
    let chat = chats.get(key);
    if (!chat) {
      chat = { id: `match_chat:${key}`, type: 'match_chat', isChat: true, match_id: key, created_at: n.created_at, notifIds: [], unreadCount: 0, read: true };
      chats.set(key, chat);
      rows.push(chat);
    }
    chat.notifIds.push(n.id);
    if (!n.read) {
      chat.unreadCount += 1;
      chat.read = false;
    }
  }
  return rows;
}

/** De rigtige id'er bag en linje. */
export const notificationIds = (n) => (Array.isArray(n?.notifIds) ? n.notifIds : [n?.id]).filter((id) => typeof id === 'string');

const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Copenhagen' });
const clockFormat = new Intl.DateTimeFormat('da-DK', { timeZone: 'Europe/Copenhagen', hour: '2-digit', minute: '2-digit' });
/** Hele dage siden, efter kalenderen i Danmark. */
function daysAgo(date, now) {
  const day = (d) => Date.parse(`${dayFormat.format(new Date(d))}T00:00:00Z`);
  return Math.round((day(now) - day(date)) / 86400000);
}

/** Klokkeslættet i går, ellers alderen: under overskriften "I går" siger "I går" ingenting. */
export function notificationTime(date, now = Date.now()) {
  if (!Number.isFinite(new Date(date).getTime())) return '';
  const days = daysAgo(date, now);
  if (days === 1) return clockFormat.format(new Date(date)).replace('.', ':');
  if (days > 1 && days < 7) return `${days} dage`;
  return formatNotificationAge(date, now);
}

/**
 * Listen delt op efter, hvor gammelt det er. De nyeste står først.
 * @returns {Array<{ title: string, rows: any[] }>}
 */
export function notificationSections(rows, now = Date.now()) {
  const sections = [];
  for (const n of rows) {
    const days = daysAgo(n.created_at, now);
    const title = days <= 0 ? 'I dag' : days === 1 ? 'I går' : days < 7 ? 'De seneste 7 dage' : 'Tidligere';
    const last = sections[sections.length - 1];
    if (last?.title === title) last.rows.push(n);
    else sections.push({ title, rows: [n] });
  }
  return sections;
}
