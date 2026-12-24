import { BackButton } from '../BackButton';
import { ChatInitialsAvatar } from './ChatInitialsAvatar';
import { tag, theme } from '../../lib/platformTheme';

export function ChatThreadHeader({
  title,
  subtitle = '',
  avatarName,
  avatarUrl = null,
  /** En kamp har intet billede; der er mere brug for pladsen til navnet. */
  showAvatar = true,
  online = false,
  onBack,
  actionsSlot = null,
  levelTag = null,
}) {
  return (
    <div className="pm-chat-v2-thread-header">
      <BackButton onBack={onBack} className="pm-subpage-head-back pm-chat-v2-thread-back" />
      {showAvatar ? (
        <ChatInitialsAvatar
          name={avatarName || title}
          avatar={avatarUrl}
          size={38}
          online={online}
        />
      ) : null}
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
