import { ChevronLeft } from 'lucide-react';
import { ChatInitialsAvatar } from './ChatInitialsAvatar';
import { tag, theme } from '../../lib/platformTheme';

export function ChatThreadHeader({
  title,
  subtitle = '',
  avatarId,
  avatarName,
  avatarUrl = null,
  online = false,
  onBack,
  actionsSlot = null,
  levelTag = null,
}) {
  return (
    <div className="pm-chat-v2-thread-header">
      <button type="button" className="pm-subpage-head-back pm-chat-v2-thread-back" onClick={onBack} aria-label="Tilbage">
        <ChevronLeft size={20} aria-hidden />
      </button>
      <ChatInitialsAvatar
        id={avatarId}
        name={avatarName || title}
        avatar={avatarUrl}
        size={38}
        online={online}
      />
      <div className="pm-chat-v2-thread-head-main">
        <div className="pm-chat-v2-thread-title">{title}</div>
        {subtitle ? (
          <div className={`pm-chat-v2-thread-sub${online ? ' pm-chat-v2-thread-sub--online' : ''}`}>{subtitle}</div>
        ) : null}
      </div>
      {/* Skjules paa telefonen, saa navnet ikke bliver skaaret af ("Sofie Kr…"). */}
      {levelTag && (
        <span className="pm-chat-v2-thread-level" style={tag(theme.surfaceMuted, theme.text)}>{levelTag}</span>
      )}
      {actionsSlot || null}
    </div>
  );
}
