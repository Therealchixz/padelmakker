import { CalendarClock, MapPin, Swords } from 'lucide-react';
import { safeHttpUrl } from '../../lib/safeUrl';
import { inviteView, isPastSlot } from '../../lib/inviteMatchState';

/** `match` er kampen, som den er lige nu: `{ live, joined }` (se useInviteMatches). */
export function ChatInviteCard({ invite, mine, match, onJoin, joining = false, onOpenMatch }) {
  if (!invite) return null;
  const view = inviteView({ invite, live: match?.live, joined: match?.joined });
  const isClosed = view.action === 'request';

  return (
    <div className="pm-chat-v2-rich-card">
      <div className="pm-chat-v2-rich-kicker">
        <Swords size={14} aria-hidden />
        Kamp-invitation
      </div>
      <div className="pm-chat-v2-rich-title">{invite.title}</div>
      <div className="pm-chat-v2-rich-sub">{match?.live?.court_name || invite.venue}</div>
      {view.label ? (
        <div className={`pm-chat-v2-rich-state${view.tone === 'open' ? ' is-open' : ''}`}>{view.label}</div>
      ) : null}
      <div className="pm-chat-v2-rich-actions">
        {!mine && view.action ? (
          <button
            type="button"
            className="pm-chat-v2-rich-btn is-primary"
            onClick={() => onJoin?.(invite)}
            disabled={joining}
          >
            {joining
              ? (isClosed ? 'Sender…' : 'Tilmelder…')
              : (isClosed ? 'Anmod om plads' : 'Tilmeld')}
          </button>
        ) : null}
        {onOpenMatch && invite.match_id && view.canOpen ? (
          <button type="button" className="pm-chat-v2-rich-btn" onClick={() => onOpenMatch(invite)}>
            Se kamp
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function ChatVenueCard({ payload }) {
  if (!payload) return null;
  const bookingUrl = safeHttpUrl(payload.url);
  return (
    <div className="pm-chat-v2-rich-card">
      <div className="pm-chat-v2-rich-kicker">
        <MapPin size={14} aria-hidden />
        Bane
      </div>
      <div className="pm-chat-v2-rich-title">{payload.venue}</div>
      {payload.city ? <div className="pm-chat-v2-rich-sub">{payload.city}</div> : null}
      {bookingUrl ? (
        <div className="pm-chat-v2-rich-actions">
          <a href={bookingUrl} target="_blank" rel="noreferrer" className="pm-chat-v2-rich-btn">
            Se booking
          </a>
        </div>
      ) : null}
    </div>
  );
}

export function ChatTimeCard({ payload, mine = false, onAccept, accepted = false }) {
  if (!payload) return null;
  const past = isPastSlot(payload.date, payload.time);
  return (
    <div className="pm-chat-v2-rich-card">
      <div className="pm-chat-v2-rich-kicker">
        <CalendarClock size={14} aria-hidden />
        Tidsforslag
      </div>
      <div className="pm-chat-v2-rich-title">{payload.label || `${payload.date} · ${payload.time}`}</div>
      {past ? (
        <div className="pm-chat-v2-rich-state">Tidspunktet er passeret</div>
      ) : accepted && !mine ? (
        <div className="pm-chat-v2-rich-state is-open">Du har svaret, at det passer</div>
      ) : null}
      {!past && !mine && !accepted && onAccept ? (
        <div className="pm-chat-v2-rich-actions">
          <button type="button" className="pm-chat-v2-rich-btn is-primary" onClick={onAccept}>
            Passer mig
          </button>
        </div>
      ) : null}
    </div>
  );
}
