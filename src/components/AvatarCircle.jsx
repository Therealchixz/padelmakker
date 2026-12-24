import { isAvatarUrl } from '../lib/avatarUpload';
import { nameInitials } from '../lib/nameInitials';
import { PadelRacketIcon, isDefaultAvatar } from './PadelRacketIcon';

const GUEST_STYLE = { background: 'var(--pm-bg)', color: 'var(--pm-text-mid)', boxShadow: 'inset 0 0 0 1.5px var(--pm-border)' };

/**
 * Viser avatar som enten et rundt billede (URL), emoji eller forbogstaver i en cirkel.
 * Har spilleren hverken billede eller emoji, vises forbogstaverne fra `name` ("SH"), så
 * man kan kende folk fra hinanden (ejeren 16. dec. 2026; før stod den samme ketsjer på
 * alle). Uden navn vises ketsjeren som før.
 * Brug `style` til at sætte border, background mv. fra den kaldende komponent.
 * Sæt `clickable` når avataren bruges som klikbart element — det giver subtil
 * scale + accent-ring on hover, så brugeren kan se at det er interaktivt.
 * `guest`: en spiller uden appen har en lys cirkel med en kant, uanset hvor den står.
 */
export function AvatarCircle({ avatar, name = '', size = 48, emojiSize = '22px', alt = '', style = {}, clickable = false, guest = false }) {
  const isUrl = isAvatarUrl(avatar);
  const initials = !isUrl && isDefaultAvatar(avatar) ? nameInitials(name) : '';
  return (
    <div
      className={clickable ? 'pm-avatar-circle pm-avatar-circle--clickable' : 'pm-avatar-circle'}
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        flexShrink: 0,
        ...style,
        ...(guest ? GUEST_STYLE : null),
      }}
    >
      {isUrl
        ? <img src={avatar} alt={alt} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : initials
          ? (
            <span
              className="pm-avatar-initials"
              // Farven følger kaldet (fx hvid på mørk bund), ellers den dæmpede tekstfarve.
              style={{ fontSize: Math.max(10, Math.round(Number(size) * 0.36)) || 14, color: (guest ? GUEST_STYLE : style).color || undefined }}
              {...(alt ? { role: 'img', 'aria-label': alt } : { 'aria-hidden': true })}
            >
              {initials}
            </span>
          )
          : isDefaultAvatar(avatar)
            ? <PadelRacketIcon size={Math.round(Number(size) * 0.6) || 24} />
            : <span style={{ fontSize: emojiSize }}>{avatar}</span>
      }
    </div>
  );
}
