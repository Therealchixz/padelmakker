import { matchInviteJoinKind } from './chatMessageUtils.js';

/** Klokken nu i København som "YYYY-MM-DDTHH:MM", så den kan sammenlignes med dato + tid. */
export function copenhagenNowStamp(now = new Date()) {
  return now.toLocaleString('sv-SE', { timeZone: 'Europe/Copenhagen' }).slice(0, 16).replace(' ', 'T');
}

export function isPastSlot(date, time, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return false;
  const clock = /^\d{2}:\d{2}/.test(String(time || '')) ? String(time).slice(0, 5) : '23:59';
  return `${date}T${clock}` < copenhagenNowStamp(now);
}

/**
 * Hvad skal kortet med en kamp-invitation vise lige nu? Kortet gemmer kun, hvordan kampen så ud,
 * da den blev delt. Før stod der derfor "Åben 1/4" og "Tilmeld" på kampe, der var spillet for
 * længst (ejeren 22. dec. 2026).
 *
 * `live` er kampen fra databasen: undefined = ikke hentet endnu, null = findes ikke mere.
 */
export function inviteView({ invite, live, joined = false, now = new Date() }) {
  if (live === null) return { label: 'Kampen findes ikke mere', tone: 'off', action: null, canOpen: false };
  if (!live) {
    if (isPastSlot(invite?.date, invite?.time, now)) return { label: 'Kampen er forbi', tone: 'off', action: null, canOpen: true };
    // Ældre invitationer har ingen dato gemt: vis først knappen, når vi ved, kampen er åben.
    const kind = matchInviteJoinKind(invite);
    const action = invite?.date && kind !== 'full' ? kind : null;
    return { label: invite?.date ? stateLabel(kind, invite?.players) : '', tone: kind === 'join' ? 'open' : 'off', action, canOpen: true };
  }
  const status = String(live.status || 'open').toLowerCase();
  if (status === 'cancelled') return { label: 'Aflyst', tone: 'off', action: null, canOpen: true };
  if (status === 'completed') return { label: 'Kampen er spillet', tone: 'off', action: null, canOpen: true };
  if (['in_progress', 'active'].includes(status)) return { label: 'I gang', tone: 'off', action: null, canOpen: true };
  if (isPastSlot(live.date, live.time, now)) return { label: 'Kampen er forbi', tone: 'off', action: null, canOpen: true };
  const max = Number(live.max_players) || 4;
  const current = Number(live.current_players) || 0;
  const players = `${current}/${max}`;
  if (joined) return { label: `Du er med · ${players}`, tone: 'open', action: null, canOpen: true };
  const kind = matchInviteJoinKind({
    status: status === 'full' || current >= max ? 'full' : 'open',
    match_type: live.match_type,
  });
  return { label: stateLabel(kind, players), tone: kind === 'join' ? 'open' : 'off', action: kind === 'full' ? null : kind, canOpen: true };
}

function stateLabel(kind, players) {
  const word = { full: 'Fuldt', request: 'Lukket', join: 'Åben' }[kind];
  return players ? `${word} · ${players}` : word;
}
