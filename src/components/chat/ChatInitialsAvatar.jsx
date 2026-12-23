import { AvatarCircle } from '../AvatarCircle';

/** Billedet eller forbogstaverne i chatten, med samme udseende som på en kamps side. */
export function ChatInitialsAvatar({
  name = '',
  avatar = null,
  size = 36,
  online = false,
  className = '',
}) {
  return (
    <div className={`pm-chat-v2-avatar-wrap${className ? ` ${className}` : ''}`}>
      <AvatarCircle avatar={avatar} name={name} size={size} emojiSize={`${Math.round(size * 0.38)}px`} />
      {online ? <span className="pm-chat-v2-avatar-online" style={{ width: size * 0.28, height: size * 0.28 }} aria-hidden /> : null}
    </div>
  );
}
