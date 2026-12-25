import {
  CalendarPlus,
  CalendarX,
  Check,
  ChevronRight,
  Clock,
  RotateCcw,
  MessageCircle,
  Share2,
  UserMinus,
} from 'lucide-react';

/**
 * Kortet nederst på en 2v2-kamp, en Americano/Mexicano, en liga og et ligahold: chat, "Du er
 * tilmeldt" med del og kalender, og afmeld. Det samme kort alle steder (ejeren 22. dec. 2026).
 *
 * @param {{
 *   canUseMatchChat?: boolean, chatOpen?: boolean, onToggleChat?: () => void,
 *   unreadChatCount?: number, totalChatCount?: number, chatPanel?: import('react').ReactNode,
 *   chatLabel?: string, joined?: boolean, joinedLabel?: string, joinedPending?: boolean, status?: string | null,
 *   showShare?: boolean, shareLabel?: string, onShare?: (() => void) | null, onAddToCalendar?: (() => void) | null,
 *   showLeave?: boolean, onLeave?: (() => void) | null, leaveLabel?: string, leaveBusy?: boolean,
 *   onNotPlayed?: (() => void) | null, onUndoStart?: (() => void) | null, extraAction?: import('react').ReactNode,
 * }} props
 */
export function MatchDetailActionCard({
  canUseMatchChat = false,
  chatOpen = false,
  onToggleChat,
  unreadChatCount = 0,
  totalChatCount = 0,
  chatPanel = null,
  chatLabel = 'Kamp-chat',
  joined = false,
  joinedLabel = 'Du er tilmeldt',
  joinedPending = false,
  status = null,
  showShare = false,
  shareLabel = 'Del kamp',
  onShare,
  onAddToCalendar,
  showLeave = false,
  onLeave,
  leaveLabel = 'Afmeld mig',
  leaveBusy = false,
  onNotPlayed = null,
  onUndoStart = null,
  extraAction = null,
}) {
  const showJoinedBlock = joined && status !== 'completed';
  const showCalendar = showJoinedBlock && typeof onAddToCalendar === 'function';
  const showShareBtn = showJoinedBlock && showShare && typeof onShare === 'function';
  const hasCard =
    canUseMatchChat || showJoinedBlock || showLeave || onNotPlayed || onUndoStart || extraAction;

  if (!hasCard) return null;

  return (
    <div className="pm-kd-action-card">
      {canUseMatchChat ? (
        <>
          <button
            type="button"
            className="pm-kd-action-chat"
            onClick={() => onToggleChat?.()}
            aria-expanded={chatOpen}
            aria-label={chatLabel}
          >
            <span className="pm-kd-action-chat-ic" aria-hidden>
              <MessageCircle size={18} />
            </span>
            <span className="pm-kd-action-chat-copy">
              <b>{chatLabel}{totalChatCount > 0 ? ` (${totalChatCount})` : ''}</b>
            </span>
            {unreadChatCount > 0 ? (
              <span className="pm-kd-action-unread" aria-label={`${unreadChatCount} ulæste beskeder`} />
            ) : null}
            <ChevronRight size={18} className="pm-kd-action-chevron" aria-hidden />
          </button>
          {chatOpen && chatPanel ? (
            <div className="pm-kd-action-chat-panel">{chatPanel}</div>
          ) : null}
        </>
      ) : null}

      {showJoinedBlock ? (
        <div className="pm-kd-action-joined">
          <div className={`pm-kd-action-joined-status${joinedPending ? ' pm-kd-action-joined-status--pending' : ''}`}>
            {joinedPending ? <Clock size={16} aria-hidden /> : <Check size={16} aria-hidden />}
            {joinedLabel}
          </div>
          {showShareBtn || showCalendar ? (
            <div className="pm-kd-action-joined-btns">
              {showShareBtn ? (
                <button type="button" className="pm-kd-action-btn" onClick={onShare}>
                  <Share2 size={15} aria-hidden />
                  {shareLabel}
                </button>
              ) : null}
              {showCalendar ? (
                <button type="button" className="pm-kd-action-btn" onClick={onAddToCalendar}>
                  <CalendarPlus size={15} aria-hidden />
                  Tilføj kalender
                </button>
              ) : null}
            </div>
          ) : null}
          {extraAction}
        </div>
      ) : extraAction ? (
        <div className="pm-kd-action-joined">{extraAction}</div>
      ) : null}

      {showLeave ? (
        <button
          type="button"
          className="pm-kd-action-leave"
          onClick={onLeave}
          disabled={leaveBusy}
        >
          <UserMinus size={16} aria-hidden />
          {leaveLabel}
        </button>
      ) : null}

      {onUndoStart ? (
        <button type="button" className="pm-kd-action-leave pm-kd-action-leave--quiet" onClick={onUndoStart} disabled={leaveBusy}>
          <RotateCcw size={16} aria-hidden />
          Fortryd start
        </button>
      ) : null}

      {onNotPlayed ? (
        <button
          type="button"
          className="pm-kd-action-leave"
          onClick={onNotPlayed}
          disabled={leaveBusy}
        >
          <CalendarX size={16} aria-hidden />
          Luk kampen uden resultat
        </button>
      ) : null}
    </div>
  );
}
