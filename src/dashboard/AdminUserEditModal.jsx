import { memo, useId } from 'react';
import { AppModal } from '../components/AppModal';
import { AvatarCircle } from '../components/AvatarCircle';
import { PlaytomicLevelPicker } from '../components/PlaytomicLevelPicker';
import { AdminUserProfileOverview } from './AdminUserProfileOverview';
import { PLAY_STYLES, REGIONS, COURT_SIDES } from '../lib/platformConstants';
import { TOURNAMENT_ELO_LABEL } from '../lib/tournamentCopy';
import '../styles/admin-vinduer.css';

const ProfileOverview = memo(AdminUserProfileOverview);

/** Gamle værdier (backhand/forehand/both) → samme labels som profil/onboarding. */
function courtSideForEdit(value) {
  if (!value) return '';
  if (COURT_SIDES.includes(value)) return value;
  const legacy = { backhand: 'Venstre side', forehand: 'Højre side', both: 'Begge sider' };
  return legacy[value] || '';
}

export function AdminUserEditModal({
  open,
  loading,
  saving,
  user,
  profileOverview,
  formatDateTime,
  onClose,
  onChange,
  onSubmit,
}) {
  const formId = useId();
  if (!open) return null;

  const set = (patch) => onChange({ ...user, ...patch });
  const banned = Boolean(user?.is_banned);
  const exempt = Boolean(user?.phone_verification_exempt);
  const pick = (label, value, options, onPick, empty) => (
    <label>
      <span className="pm-vindue-label">{label}</span>
      <select className="pm-vindue-field" value={value} onChange={(e) => onPick(e.target.value)}>
        <option value="" disabled={empty !== 'Ikke valgt'}>{empty}</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );

  return (
    <AppModal
      open={open}
      onClose={onClose}
      title="Ret spiller"
      showClose
      maxWidthPreset="sm"
      zIndex={1000}
      footer={user ? (
        <div className="pm-vindue-actions pm-vindue-actions--row pm-admin-vindue-bund">
          <button type="button" className="pm-knap pm-knap--kant" onClick={onClose} disabled={loading || saving}>Annuller</button>
          <button type="submit" form={formId} className="pm-knap" disabled={loading || saving}>{saving ? 'Gemmer…' : 'Gem'}</button>
        </div>
      ) : null}
    >
      {loading && !user ? (
        <div className="pm-vindue">
          <div className="pm-vindue-ghost" role="status" aria-label="Henter spilleren" />
        </div>
      ) : null}
      {user ? (
        <form id={formId} onSubmit={onSubmit} className="pm-vindue">
          <div className="pm-vindue-person">
            <AvatarCircle avatar={user.avatar || '🎾'} name={user.full_name || user.name} size={52} emojiSize="26px" style={{ background: 'var(--pm-surface-muted)' }} />
            <p><strong>{user.full_name || user.name || 'Spiller'}</strong><br />{user.email || 'Ingen mail'}</p>
          </div>

          <details className="pm-admin-fold">
            <summary>Se hele profilen</summary>
            <ProfileOverview profile={profileOverview ?? user} formatDateTime={formatDateTime} />
          </details>

          <label>
            <span className="pm-vindue-label">Fulde navn</span>
            <input className="pm-vindue-field" type="text" value={user.full_name ?? user.name ?? ''} onChange={(e) => set({ full_name: e.target.value })} />
          </label>
          <div className="pm-vindue-to">
            <label>
              <span className="pm-vindue-label">2v2-ELO</span>
              <input className="pm-vindue-field" type="number" inputMode="numeric" value={user.elo_rating} onChange={(e) => set({ elo_rating: e.target.value })} />
            </label>
            <label>
              <span className="pm-vindue-label">{TOURNAMENT_ELO_LABEL}</span>
              <input className="pm-vindue-field" type="number" inputMode="numeric" value={user.americano_elo_rating} onChange={(e) => set({ americano_elo_rating: e.target.value })} />
            </label>
          </div>

          <span className="pm-vindue-label">Niveau (Playtomic)</span>
          <PlaytomicLevelPicker admin value={user.level} onChange={(n) => set({ level: n })} />

          {pick('Foretrukket side', courtSideForEdit(user.court_side), COURT_SIDES, (v) => set({ court_side: v || null }), 'Ikke valgt')}
          {pick('Område', user.area || '', REGIONS, (v) => set({ area: v }), 'Vælg område')}
          {pick('Spillestil', user.play_style || '', PLAY_STYLES, (v) => set({ play_style: v }), 'Vælg spillestil')}
          <label>
            <span className="pm-vindue-label">Om spilleren</span>
            <textarea className="pm-vindue-field" value={user.bio || ''} onChange={(e) => set({ bio: e.target.value })} />
          </label>

          <span className="pm-vindue-label">Adgang</span>
          <div className={banned ? 'pm-vindue-box pm-admin-adgang pm-admin-adgang--roed' : 'pm-vindue-box pm-admin-adgang'}>
            <p>
              <strong>{banned ? 'Udelukket' : 'Aktiv'}</strong>
              {banned ? 'Spilleren kan ikke logge ind.' : 'Spilleren kan bruge appen.'}
            </p>
            <button type="button" className={banned ? 'pm-knap pm-knap--kant pm-knap--lille' : 'pm-knap pm-knap--kant-roed pm-knap--lille'} onClick={() => set({ is_banned: !banned })}>
              {banned ? 'Luk ind igen' : 'Udeluk'}
            </button>
          </div>
          {banned ? (
            <label>
              <span className="pm-vindue-label">Begrundelse, som spilleren kan se</span>
              <textarea className="pm-vindue-field" value={user.ban_reason || ''} onChange={(e) => set({ ban_reason: e.target.value })} placeholder="Skriv, hvorfor spilleren er udelukket" />
            </label>
          ) : null}
          <div className="pm-vindue-box pm-admin-adgang">
            <p>
              <strong>{exempt ? 'Kræver ikke SMS' : 'Kræver SMS'}</strong>
              {exempt ? 'Spilleren slipper for at bekræfte sit nummer (fx en testkonto).' : 'Spilleren skal bekræfte sit nummer med en SMS.'}
            </p>
            <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" onClick={() => set({ phone_verification_exempt: !exempt })}>
              {exempt ? 'Kræv SMS' : 'Undtag'}
            </button>
          </div>
          <p className="pm-vindue-note">Intet bliver ændret, før du trykker Gem.</p>
        </form>
      ) : null}
    </AppModal>
  );
}
