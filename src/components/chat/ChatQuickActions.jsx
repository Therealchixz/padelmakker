import { Calendar, MapPin, Swords } from 'lucide-react';

export function ChatQuickActions({ onInviteMatch, onShareVenue, onSuggestTime }) {
  return (
    <div className="pm-chat-v2-quick-actions">
      <button type="button" className="pm-chat-v2-quick-action" onClick={onInviteMatch}>
        <Swords size={16} aria-hidden />
        Invitér til kamp
      </button>
      <button type="button" className="pm-chat-v2-quick-action" onClick={onShareVenue}>
        <MapPin size={16} aria-hidden />
        Del bane
      </button>
      <button type="button" className="pm-chat-v2-quick-action" onClick={onSuggestTime}>
        <Calendar size={16} aria-hidden />
        Foreslå tid
      </button>
    </div>
  );
}
