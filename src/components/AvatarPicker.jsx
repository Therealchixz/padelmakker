import { useRef, useState } from 'react';
import { theme, btn } from '../lib/platformTheme';
import { isAvatarUrl } from '../lib/avatarUpload';
import { nameInitials } from '../lib/nameInitials';
import { AvatarCircle } from './AvatarCircle';
import { AvatarCropper } from './AvatarCropper';
import { isDefaultAvatar } from './PadelRacketIcon';

const EMOJIS = ['🎾', '👨', '👩', '🧔', '👩‍🦰', '👨‍🦱', '👩‍🦱', '🧑'];

/**
 * Lader brugeren vælge profilbillede (upload) eller emoji. Et billede bliver først tilpasset i den
 * runde ramme (AvatarCropper), så man selv bestemmer, hvad der er med.
 *
 * Props:
 *   value       – nuværende avatar (URL eller emoji-streng)
 *   previewUrl  – midlertidig blob:-URL til forhåndsvisning (inden gem)
 *   uploading   – viser "Uploader…" tekst på knappen
 *   name        – uden billede ser andre dine forbogstaver, så det er dem, der vises her
 *   onFileSelect(file)   – kaldt med det tilpassede billede, når brugeren har sagt ja til det
 *   onEmojiSelect(emoji) – kaldt med emoji-streng når bruger vælger en emoji
 */
export function AvatarPicker({ value, previewUrl, onFileSelect, onEmojiSelect, uploading = false, name = '' }) {
  const inputRef = useRef(null);
  const [picked, setPicked] = useState(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPicked(file);
    e.target.value = ''; // reset så samme fil kan vælges igen
  };

  const showingImage = Boolean(previewUrl) || isAvatarUrl(value);

  return (
    <div>
      {/* Forhåndsvisning + upload-knap */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '16px' }}>
        {previewUrl ? (
          <img src={previewUrl} alt="" style={{ width: 72, height: 72, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
        ) : (
          <AvatarCircle avatar={value} name={name} size={72} emojiSize="32px" style={{ background: theme.accentBg, color: theme.accent }} />
        )}
        <div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            style={{ ...btn(true), marginBottom: '6px', fontSize: '13px', padding: '8px 14px' }}
          >
            {uploading ? 'Uploader…' : showingImage ? 'Skift billede' : 'Upload profilbillede'}
          </button>
          <div style={{ fontSize: '13px', color: theme.textLight, lineHeight: 1.4 }}>
            JPG, PNG eller WebP
          </div>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {picked ? (
        <AvatarCropper
          file={picked}
          onDone={(file) => { setPicked(null); onFileSelect?.(file); }}
          onClose={() => setPicked(null)}
        />
      ) : null}

      {/* Emoji-alternativ */}
      <div style={{ fontSize: '13px', lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: '8px' }}>
        Eller vælg et ikon
      </div>
      <div className="pm-avatar-icons">
        {EMOJIS.map((e) => {
          const standard = isDefaultAvatar(e);
          return (
            <button
              key={e}
              type="button"
              className="pm-hit-44"
              aria-pressed={!showingImage && (standard ? isDefaultAvatar(value) : value === e)}
              aria-label={standard ? (nameInitials(name) ? 'Dine forbogstaver' : 'Padel-ikon') : undefined}
              onClick={() => onEmojiSelect?.(e)}
            >
              <AvatarCircle avatar={e} name={name} size={36} emojiSize="20px" style={standard ? { color: theme.accent } : undefined} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
