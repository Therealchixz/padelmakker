/**
 * Det, der står om en gruppesamtale i Beskeder. Samtalen kendes på sin `ref`: "hold:<id>",
 * "kamp:<id>" eller "turnering:<id>". Samme ord står i adressen (?hold=, ?kamp=, ?turnering=).
 */
import { messagePreview } from './chatMessageUtils.js';
import { fmtClock, relativeDayLabelDa } from './matchDisplayUtils.js';
import { buildKampe2v2DetailPath, buildKampeAmericanoDetailPath } from './kampeDetailRoutes.js';
import { isMexicanoFormat } from './mexicanoSchedule.js';

export const GROUP_KINDS = ['hold', 'kamp', 'turnering'];

export const groupRef = (kind, id) => `${kind}:${id}`;

export function parseGroupRef(ref) {
  const [, kind, id] = /^(hold|kamp|turnering):(.+)$/.exec(String(ref || '')) || [];
  return kind ? { kind, id } : null;
}

export function groupChatPath(ref) {
  const group = parseGroupRef(ref);
  return group ? `/dashboard/beskeder?${group.kind}=${encodeURIComponent(group.id)}` : '/dashboard/beskeder';
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const joined = (...parts) => parts.filter(Boolean).join(' · ');

/**
 * `title` er navnet, `sub` står under det øverst i samtalen, og `to` åbner kampen eller turneringen.
 */
export function describeGroup(group, todayYmd) {
  const { kind, id } = parseGroupRef(group?.ref) || {};
  const time = fmtClock(group?.startTime);
  if (kind === 'kamp') {
    const known = Boolean(group.day);
    return {
      tag: 'Kamp',
      title: known ? joined(capital(relativeDayLabelDa(group.day, todayYmd)), time) : 'Kamp',
      sub: group.courtName || (known ? 'Bane ikke valgt' : ''),
      to: buildKampe2v2DetailPath(id),
      toLabel: 'Se kampen',
      placeholder: 'Skriv til de andre…',
      empty: 'Skriv den første besked til de andre i kampen.',
      gone: 'Kampen er slettet.',
    };
  }
  if (kind === 'turnering') {
    const label = isMexicanoFormat(group.format) ? 'Mexicano' : 'Americano';
    return {
      tag: label,
      title: group.name || label,
      sub: group.day ? joined(capital(relativeDayLabelDa(group.day, todayYmd)), time, group.courtName) : '',
      to: buildKampeAmericanoDetailPath(id),
      toLabel: 'Se turneringen',
      placeholder: 'Skriv til de andre…',
      empty: 'Skriv den første besked til de andre i turneringen.',
      gone: 'Turneringen er slettet, eller du er ikke med i den længere.',
    };
  }
  const title = group?.name || 'Hold';
  return {
    tag: 'Hold',
    title,
    sub: group?.leagueName ? `Liga · ${group.leagueName}` : 'Liga-hold',
    to: null,
    toLabel: '',
    placeholder: 'Skriv til holdet…',
    empty: `Skriv den første besked til ${title}.`,
    gone: 'Holdet er ikke med i ligaen længere.',
  };
}

/** "Anna: Jeg tager bolde med" · "Dig: Super" · "Ikke sendt: Super" */
export function groupPreview(message, userId) {
  if (!message) return '';
  const text = messagePreview(message);
  if (message.sendState === 'failed') return `Ikke sendt: ${text}`;
  if (String(message.sender_id) === String(userId)) return `Dig: ${text}`;
  const first = String(message.sender_name || '').trim().split(/\s+/)[0] || 'Spiller';
  return `${first}: ${text}`;
}

/** Ulæste liga-beskeder kommer fra databasen som en række med holdet og antallet. */
export function mergeGroupChats(rows, teamChats) {
  const unreadByRef = new Map((rows || []).map((r) => [groupRef(r.kind, r.id), Number(r.unread) || 0]));
  const events = (rows || [])
    .filter((r) => r.kind !== 'hold')
    .map((r) => ({
      ref: groupRef(r.kind, r.id),
      name: r.name || '',
      format: r.format || null,
      day: r.day,
      startTime: r.start_time,
      courtName: r.court_name || '',
      lastMessage: r.last_message,
      unread: Number(r.unread) || 0,
    }));
  const teams = (teamChats || []).map((t) => ({ ...t, unread: unreadByRef.get(t.ref) || 0 }));
  return [...events, ...teams];
}
