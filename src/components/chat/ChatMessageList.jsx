import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { ChatBubble } from './ChatBubble';
import { ChatTypingBubble } from './ChatTypingBubble';
import { isSentTogether, withDateDividers } from '../../lib/chatDisplayUtils';
import { enrichChatMessageSender, normalizeChatMessage, timeAcceptText } from '../../lib/chatMessageUtils';
import { useInviteMatches } from '../../lib/useInviteMatches';

/** Så tæt på bunden regnes man for at "stå ved den nyeste besked". */
const NEAR_BOTTOM_PX = 96;

/**
 * Listen med beskeder. Den står altid ved den nyeste besked, når den åbner, og bliver der, når
 * tastaturet kommer frem, skrivefeltet vokser, eller iPhone ændrer skærmens højde. Er man rullet
 * op for at læse, flytter den sig ikke; så kommer der en pil ned til det nyeste.
 *
 * Giv listen en `key` pr. samtale, så den starter forfra i bunden.
 */
export function ChatMessageList({
  messages = [],
  userId,
  loading = false,
  error = '',
  emptyText = 'Ingen beskeder endnu.',
  groupMode = false,
  showSenderNames = false,
  loadOlderSlot = null,
  className = '',
  typingVisible = false,
  /** Profil-lookup for DM (messages-tabellen har ikke sender_name/avatar). */
  profilesById = null,
  selfProfile = null,
  onReact,
  onRetry,
  onDiscard,
  onJoinInvite,
  joiningInviteId = null,
  onOpenInviteMatch,
  onAcceptTime,
}) {
  const listRef = useRef(null);
  const stackRef = useRef(null);
  const stickRef = useRef(true);
  const seenRef = useRef({ firstId: null, lastId: null, height: 0, clientHeight: 0 });
  const [away, setAway] = useState(false);
  const [unseen, setUnseen] = useState(false);
  const inviteMatch = useInviteMatches(messages, userId, joiningInviteId);

  const withDates = useMemo(
    () => withDateDividers(
      messages
        .map((msg) =>
          enrichChatMessageSender(normalizeChatMessage(msg, userId), {
            profilesById,
            selfProfile,
            userId,
          }),
        )
        .filter(Boolean),
      (m) => m.createdAt,
    ),
    [messages, profilesById, selfProfile, userId],
  );

  // Tidsforslag, jeg allerede har svaret "passer mig" på.
  const acceptedTimes = useMemo(() => {
    const mine = new Set(messages.filter((m) => String(m.sender_id) === String(userId)).map((m) => m.content));
    return (payload) => mine.has(timeAcceptText(payload)) || mine.has(`✅ ${timeAcceptText(payload)}`);
  }, [messages, userId]);

  let lastMineIndex = -1;
  withDates.forEach((item, i) => {
    if (item.type !== 'date' && item.from === 'me') lastMineIndex = i;
  });

  const toBottom = useCallback((behavior = 'auto') => {
    const el = listRef.current;
    if (!el) return;
    stickRef.current = true;
    if (behavior === 'smooth' && typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior });
    else el.scrollTop = el.scrollHeight;
  }, []);

  const first = messages[0];
  const last = messages[messages.length - 1];
  const firstId = first ? first.clientKey || first.id : null;
  const lastId = last ? last.clientKey || last.id : null;
  const lastIsMine = Boolean(last) && String(last.sender_id) === String(userId);

  // Før skærmen tegnes, så man aldrig ser listen stå et forkert sted først.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const seen = seenRef.current;
    const isNew = lastId !== seen.lastId;
    if (!isNew && firstId !== seen.firstId && seen.firstId) {
      // Ældre beskeder er sat ind foroven: bliv ved den besked, man læste.
      el.scrollTop += el.scrollHeight - seen.height;
    } else if (stickRef.current || (isNew && lastIsMine)) {
      toBottom();
    } else if (isNew) {
      setUnseen(true);
    }
    seenRef.current = { firstId, lastId, height: el.scrollHeight, clientHeight: el.clientHeight };
  }, [firstId, lastId, lastIsMine, messages.length, typingVisible, loading, toBottom]);

  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      seenRef.current.clientHeight = el.clientHeight;
      seenRef.current.height = el.scrollHeight;
      if (stickRef.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    if (stackRef.current) observer.observe(stackRef.current);
    return () => observer.disconnect();
  }, []);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    // Det var skærmen, der skiftede højde (tastaturet), ikke brugeren, der rullede.
    if (el.clientHeight !== seenRef.current.clientHeight) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickRef.current = distance < NEAR_BOTTOM_PX;
    setAway(distance > el.clientHeight * 0.6);
    if (stickRef.current) setUnseen(false);
  };

  return (
    <div className={`pm-chat-v2-message-area${className ? ` ${className}` : ''}`}>
      <div ref={listRef} className="pm-chat-v2-message-list" onScroll={handleScroll}>
        <div ref={stackRef} className="pm-chat-v2-message-stack">
          {loading && messages.length === 0 && (
            <div className="pm-chat-v2-message-loading" role="status">
              <span className="pm-sr-only">Henter beskeder…</span>
              {['them', 'them is-short', 'mine', 'them'].map((kind, i) => (
                <span key={i} className={`pm-chat-v2-message-ghost is-${kind}`} aria-hidden />
              ))}
            </div>
          )}
          {!loading && error && messages.length === 0 && <div className="pm-chat-v2-message-status">{error}</div>}
          {!loading && !error && messages.length === 0 && !typingVisible && (
            <div className="pm-chat-v2-message-empty">{emptyText}</div>
          )}
          {loadOlderSlot}
          {withDates.map((item, i) => {
            if (item.type === 'date') {
              return (
                <div key={item.id} className="pm-chat-v2-date-divider">
                  <span>{item.label}</span>
                </div>
              );
            }

            const prev = withDates[i - 1];
            const next = withDates[i + 1];
            const prevMsg = prev && prev.type !== 'date' ? prev : null;
            const nextMsg = next && next.type !== 'date' ? next : null;
            const together = (a, b) =>
              isSentTogether(a, b)
              && (a.messageType || 'text') === (b.messageType || 'text')
              && a.sendState !== 'failed' && b.sendState !== 'failed';
            const groupedWithPrev = prevMsg && together(prevMsg, item) && groupMode;
            const groupedWithNext = nextMsg && together(item, nextMsg) && groupMode;
            const showAvatar = groupMode && item.from === 'them' && !groupedWithNext;

            return (
              <div
                key={item.clientKey || item.id}
                className={`pm-chat-v2-message-item${groupedWithPrev ? ' pm-chat-v2-message-item--grouped' : ''}`}
              >
                <ChatBubble
                  message={item}
                  groupedWithNext={groupedWithNext}
                  showAvatar={showAvatar}
                  showReadReceipt={i === lastMineIndex}
                  showSenderName={showSenderNames && item.from === 'them' && !groupedWithPrev}
                  avatarId={item.senderId}
                  avatarName={item.senderName}
                  avatarUrl={item.senderAvatar}
                  onReact={item.sendState ? undefined : onReact}
                  onRetry={onRetry}
                  onDiscard={onDiscard}
                  inviteMatch={inviteMatch}
                  onJoinInvite={onJoinInvite}
                  joiningInviteId={joiningInviteId}
                  onOpenInviteMatch={onOpenInviteMatch}
                  onAcceptTime={onAcceptTime}
                  acceptedTimes={acceptedTimes}
                />
              </div>
            );
          })}
          {typingVisible ? (
            <div className="pm-chat-v2-message-item pm-chat-v2-message-item--typing">
              <ChatTypingBubble />
            </div>
          ) : null}
        </div>
      </div>
      {away || unseen ? (
        <button
          type="button"
          className="pm-chat-v2-to-bottom"
          onClick={() => {
            setUnseen(false);
            toBottom('smooth');
          }}
          aria-label={unseen ? 'Ny besked. Gå til den nyeste' : 'Gå til den nyeste besked'}
        >
          <ArrowDown size={20} aria-hidden />
          {unseen ? <span className="pm-chat-v2-to-bottom-dot" aria-hidden /> : null}
        </button>
      ) : null}
    </div>
  );
}
