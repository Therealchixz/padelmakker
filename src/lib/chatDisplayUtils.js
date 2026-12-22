import { clockDa } from './clockDa.js';

const AVATAR_COLORS = ['#16377E', '#04704C', '#6D28D9', '#9A4A00', '#B4181E', '#075E78'];

export function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h) + str.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h);
}

export function initialsFromName(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

export function colorFromId(id = '') {
  return AVATAR_COLORS[hashString(String(id)) % AVATAR_COLORS.length];
}

export function formatInboxTime(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  if (isToday) {
    return clockDa(d);
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'i går';
  const dayDiff = Math.floor((now - d) / 86400000);
  if (dayDiff < 7) {
    return d.toLocaleDateString('da-DK', { weekday: 'short' }).replace('.', '');
  }
  return shortDate(d, now);
}

/** "29. jul.", og med årstal, når det er et andet år. */
function shortDate(d, now) {
  const year = d.getFullYear() === now.getFullYear() ? undefined : 'numeric';
  return d.toLocaleDateString('da-DK', { day: 'numeric', month: 'short', year });
}

export function formatBubbleTime(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  return clockDa(d);
}

export function formatDateDivider(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (isToday) return 'I dag';
  if (d.toDateString() === yesterday.toDateString()) return 'I går';
  return shortDate(d, now);
}

export function sameCalendarDay(a, b) {
  if (!a || !b) return false;
  const da = new Date(a);
  const db = new Date(b);
  return da.toDateString() === db.toDateString();
}

/** Insert { type: 'date', label } markers between messages sorted by createdAt. */
export function withDateDividers(messages, getCreatedAt = (m) => m.createdAt) {
  const out = [];
  let prevDay = null;
  for (const msg of messages) {
    const createdAt = getCreatedAt(msg);
    const dayKey = createdAt ? new Date(createdAt).toDateString() : null;
    if (dayKey && dayKey !== prevDay) {
      out.push({ type: 'date', id: `date-${dayKey}`, label: formatDateDivider(createdAt) });
      prevDay = dayKey;
    }
    out.push(msg);
  }
  return out;
}

/** Beskeder skrevet lige efter hinanden står som én blok med ét klokkeslæt. */
const GROUP_WINDOW_MS = 5 * 60 * 1000;

export function isSentTogether(a, b) {
  if (!isSameSender(a, b)) return false;
  const gap = Math.abs(new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return !(gap > GROUP_WINDOW_MS);
}

export function isSameSender(a, b) {
  if (!a || !b) return false;
  // I hold-chatten er "them" flere forskellige personer.
  return String(a.from) === String(b.from) && String(a.senderId ?? '') === String(b.senderId ?? '');
}
