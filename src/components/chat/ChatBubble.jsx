import { useEffect, useRef, useState } from 'react';
import { SmilePlus } from 'lucide-react';
import { ChatInitialsAvatar } from './ChatInitialsAvatar';
import { ChatInviteCard, ChatTimeCard, ChatVenueCard } from './ChatRichCards';
import { ChatTypingBubble } from './ChatTypingBubble';
import { formatBubbleTime } from '../../lib/chatDisplayUtils';
import { CHAT_MESSAGE_TYPES, QUICK_REACTIONS } from '../../lib/chatMessageUtils';

export function ChatBubble({
  message,
  groupedWithNext = false,
  showAvatar = false,
  showReadReceipt = false,
  avatarId,
  avatarName,
  avatarUrl = null,
  showSenderName = false,
  onReact,
  onRetry,
  onDiscard,
  inviteMatch,
  onJoinInvite,
  joiningInviteId = null,
  onOpenInviteMatch,
  onAcceptTime,
  acceptedTimes,
}) {
  const mine = message.from === 'me';
  const messageType = message.messageType || message.message_type || CHAT_MESSAGE_TYPES.TEXT;
  const [showReactions, setShowReactions] = useState(false);
  const pickerRef = useRef(null);
  const failed = message.sendState === 'failed';

  // Et tryk et andet sted lukker vælgeren.
  useEffect(() => {
    if (!showReactions) return undefined;
    const onDown = (e) => {
      if (!pickerRef.current?.contains(e.target)) setShowReactions(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [showReactions]);

  if (messageType === 'typing' || message.type === 'typing') {
    return <ChatTypingBubble />;
  }

  const bubbleRadius = mine
    ? (groupedWithNext ? 'pm-chat-v2-bubble--mine-mid' : 'pm-chat-v2-bubble--mine-last')
    : (groupedWithNext ? 'pm-chat-v2-bubble--them-mid' : 'pm-chat-v2-bubble--them-last');

  const isRich = messageType !== CHAT_MESSAGE_TYPES.TEXT;

  return (
    <div ref={pickerRef} className={`pm-chat-v2-bubble-wrap ${mine ? 'pm-chat-v2-bubble-wrap--mine' : 'pm-chat-v2-bubble-wrap--them'}`}>
      <div className="pm-chat-v2-bubble-row">
        {!mine && (
          <div className="pm-chat-v2-bubble-avatar-slot">
            {showAvatar ? (
              <ChatInitialsAvatar
                id={avatarId || message.senderId}
                name={avatarName || message.senderName}
                avatar={avatarUrl || message.senderAvatar}
                size={28}
              />
            ) : null}
          </div>
        )}
        <div className="pm-chat-v2-bubble-col">
          {showSenderName && !mine && message.senderName ? (
            <div className="pm-chat-v2-bubble-sender">{message.senderName}</div>
          ) : null}
          <div
            className="pm-chat-v2-bubble-shell"
            onContextMenu={(e) => {
              if (!onReact) return;
              e.preventDefault();
              setShowReactions((v) => !v);
            }}
          >
            {messageType === CHAT_MESSAGE_TYPES.MATCH_INVITE ? (
              <ChatInviteCard
                invite={message.payload}
                mine={mine}
                match={inviteMatch?.(message.payload?.match_id)}
                onJoin={onJoinInvite}
                joining={joiningInviteId === message.payload?.match_id}
                onOpenMatch={onOpenInviteMatch}
              />
            ) : messageType === CHAT_MESSAGE_TYPES.VENUE_SHARE ? (
              <ChatVenueCard payload={message.payload} />
            ) : messageType === CHAT_MESSAGE_TYPES.TIME_SUGGESTION ? (
              <ChatTimeCard
                payload={message.payload}
                mine={mine}
                onAccept={onAcceptTime ? () => onAcceptTime(message) : undefined}
                accepted={Boolean(message.payload && acceptedTimes?.(message.payload))}
              />
            ) : (
              <div className={`pm-chat-v2-bubble ${mine ? 'pm-chat-v2-bubble--mine' : 'pm-chat-v2-bubble--them'} ${bubbleRadius}`}>
                {message.text}
              </div>
            )}

            {message.reaction ? (
              <div className={`pm-chat-v2-bubble-reaction ${mine ? 'pm-chat-v2-bubble-reaction--mine' : 'pm-chat-v2-bubble-reaction--them'}`}>
                {message.reaction}
              </div>
            ) : null}

            {showReactions && onReact ? (
              <div className={`pm-chat-v2-reaction-picker ${mine ? 'pm-chat-v2-reaction-picker--mine' : 'pm-chat-v2-reaction-picker--them'}`}>
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      setShowReactions(false);
                      onReact(message, emoji);
                    }}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>
      {failed ? (
        <div className="pm-chat-v2-bubble-meta pm-chat-v2-bubble-meta--mine pm-chat-v2-bubble-failed" role="alert">
          <span>Ikke sendt</span>
          <button type="button" onClick={() => onRetry?.(message)}>Prøv igen</button>
          <button type="button" className="is-quiet" onClick={() => onDiscard?.(message)}>Fjern</button>
        </div>
      ) : !groupedWithNext && (
        <div className={`pm-chat-v2-bubble-meta ${mine ? 'pm-chat-v2-bubble-meta--mine' : 'pm-chat-v2-bubble-meta--them'}${isRich ? ' pm-chat-v2-bubble-meta--rich' : ''}`}>
          <span>{formatBubbleTime(message.createdAt)}</span>
          {/* Vises først, hvis det trækker ud (se responsive.css). */}
          {message.sendState === 'sending' ? <span className="pm-chat-v2-bubble-sending">· Sender…</span> : null}
          {mine && showReadReceipt && message.status === 'read' ? (
            <span className="pm-chat-v2-bubble-read">· Læst</span>
          ) : null}
          {onReact && !mine ? (
            <button type="button" className="pm-chat-v2-bubble-react-btn" aria-label="Reagér på beskeden" aria-expanded={showReactions} onClick={() => setShowReactions((v) => !v)}>
              <SmilePlus size={15} aria-hidden />
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
