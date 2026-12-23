import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight, Settings } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { supabase } from '../lib/supabase';
import { font, theme } from '../lib/platformTheme';
import { invalidateNotificationPrefsCache } from '../lib/notifications';
import { PillTabs } from './PillTabs';
import { ToggleSwitch } from './ToggleSwitch';
import {
  mergeNotificationPrefToggle,
  mergeNotificationEmailToggle,
  mergeNotificationPushLevel,
  mergeQuietHours,
  normalizeNotificationPrefs,
  NOTIFICATION_PUSH_CHANNELS,
  NOTIFICATION_EMAIL_CHANNELS,
  NOTIFICATION_PUSH_LEVELS,
  REACTIVATION_OPEN_MATCHES_OPTIONS,
  getReactivationOpenMatches,
  mergeReactivationOpenMatches,
} from '../lib/notificationPreferences';
import {
  buildMatchNotifyPatch,
  buildActiveSeekingFilterSummary,
  hasSeekingRegion,
  isMatchNotifyOn,
} from '../lib/activeSeeking';
import { FILTER_RETURN_BESKEDER } from '../lib/filterReturnNavigation';

/** Faste valg til "stille om natten"; en tidligere valgt time vises også. */
const QUIET_START_CHOICES = [21, 22, 23];
const QUIET_END_CHOICES = [6, 7, 8];

const hourLabel = (h) => `${String(h).padStart(2, '0')}:00`;
const hourTabs = (choices, current) => [...new Set([...choices, current])]
  .sort((a, b) => a - b)
  .map((h) => ({ id: String(h), label: hourLabel(h) }));

const sectionStyle = { padding: '16px 18px', borderTop: '1px solid ' + theme.border };
const sectionTitleStyle = { fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em', color: theme.text, margin: '0 0 10px' };
const helpStyle = { fontSize: 13, color: theme.textLight, lineHeight: 1.5, margin: '8px 0 0' };
const linkRowStyle = { display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 44, padding: 0, background: 'none', border: 'none', cursor: 'pointer', fontFamily: font, fontSize: 14, fontWeight: 600, color: theme.accent, textAlign: 'left' };
const smallLabelStyle = { fontSize: 13, fontWeight: 600, color: theme.textMid, margin: '12px 0 6px' };

function SettingRow({ title, hint, checked, onChange, disabled }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44, padding: '6px 0' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: theme.text }}>{title}</div>
        {hint ? <div style={{ fontSize: 13, color: theme.textLight, lineHeight: 1.45, marginTop: 2 }}>{hint}</div> : null}
      </div>
      <ToggleSwitch checked={checked} onChange={onChange} disabled={disabled} ariaLabel={`${checked ? 'Slå fra' : 'Slå til'}: ${title}`} />
    </div>
  );
}

/**
 * Indstillinger for notifikationer: niveau på telefonen, stille om natten, kanaler
 * og mail. Bruges både i klokke-menuen (computer) og på siden
 * /dashboard/notifikationer (telefon), så de kan ændres begge steder.
 */
export function NotificationSettingsPanel() {
  const { user: authUser, profile, updateProfile } = useAuth();
  const userId = authUser?.id;
  const [notifPrefs, setNotifPrefs] = useState(() => normalizeNotificationPrefs(profile?.notification_prefs));
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [showPrefToggles, setShowPrefToggles] = useState(false);
  const navigate = useNavigate();
  // "Besked om nye kampe" bor her (ejeren 16. dec. 2026; før stod den nederst på Kampe).
  // Den gør dig ikke synlig for andre; det gør kun "Synlig som makker" på Find makker.
  const [matchNotifyBusy, setMatchNotifyBusy] = useState(false);
  const matchNotifyOn = isMatchNotifyOn(profile);
  const openMatchFilter = () => navigate('/dashboard/kamp-filter', { state: { filterReturnTo: FILTER_RETURN_BESKEDER } });
  const openMakkerFilter = () => navigate('/dashboard/makker-filter', { state: { filterReturnTo: FILTER_RETURN_BESKEDER } });
  const toggleMatchNotify = async (on) => {
    if (!profile || matchNotifyBusy) return;
    // Uden region ved vi ikke, hvor kampene skal være: vælg den på siden "Besked om nye kampe" først.
    if (on && !hasSeekingRegion(profile, 'kamp') && !profile.area) {
      openMatchFilter();
      return;
    }
    setMatchNotifyBusy(true);
    try {
      await updateProfile(buildMatchNotifyPatch(profile, on));
    } catch (err) {
      console.warn('match notify toggle:', err?.message || err);
    } finally {
      setMatchNotifyBusy(false);
    }
  };

  useEffect(() => {
    setNotifPrefs(normalizeNotificationPrefs(profile?.notification_prefs));
  }, [profile?.notification_prefs]);

  const persistPrefs = async (nextPrefs) => {
    if (!userId) return;
    const prevPrefs = notifPrefs;
    setNotifPrefs(nextPrefs);
    setPrefsSaving(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ notification_prefs: nextPrefs })
        .eq('id', userId);
      if (error) {
        console.warn('notification_prefs update:', error.message);
        setNotifPrefs(prevPrefs);
      } else {
        invalidateNotificationPrefsCache(userId);
        try {
          await updateProfile({ notification_prefs: nextPrefs });
        } catch (profileErr) {
          console.warn('notification_prefs profile sync:', profileErr?.message || profileErr);
        }
      }
    } finally {
      setPrefsSaving(false);
    }
  };

  const pushOff = notifPrefs.pushLevel === 'off';
  const quiet = notifPrefs.quietHours || { enabled: true, start: 22, end: 7 };
  const channels = NOTIFICATION_PUSH_CHANNELS.filter((ch) => ch.id !== 'system' || profile?.role === 'admin');

  return (
    <div style={{ fontFamily: font, background: theme.surface }}>
      <div style={{ ...sectionStyle, borderTop: 'none' }}>
        <h3 style={sectionTitleStyle}>
          Notifikationer på telefonen
          {prefsSaving ? <span style={{ fontSize: 12, fontWeight: 500, color: theme.textLight, marginLeft: 8 }}>Gemmer…</span> : null}
        </h3>
        <PillTabs
          tabs={NOTIFICATION_PUSH_LEVELS.map((lvl) => ({ id: lvl.id, label: lvl.label }))}
          value={notifPrefs.pushLevel || 'all'}
          onChange={(id) => { if (id !== notifPrefs.pushLevel) void persistPrefs(mergeNotificationPushLevel(notifPrefs, id)); }}
          ariaLabel="Notifikationer på telefonen"
          size="sm"
          className="pm-pill-tabs--fill"
        />
        <p style={helpStyle}>
          {pushOff
            ? 'Ingen notifikationer på telefonen. Du ser stadig alt her.'
            : notifPrefs.pushLevel === 'important'
              ? 'Kun invitationer, aflysninger, resultater og påmindelser sendes til telefonen.'
              : 'Alt sendes til telefonen. Du kan vælge enkelte typer fra nedenfor.'}
        </p>
      </div>

      {!pushOff && (
        <div style={sectionStyle}>
          <SettingRow
            title="Stille om natten"
            hint="Vigtige beskeder som aflysninger og invitationer kommer stadig igennem. Resten venter her."
            checked={quiet.enabled !== false}
            onChange={(on) => { void persistPrefs(mergeQuietHours(notifPrefs, { enabled: on })); }}
          />
          {quiet.enabled !== false && (
            <>
              <div style={smallLabelStyle}>Stille fra kl.</div>
              <PillTabs
                tabs={hourTabs(QUIET_START_CHOICES, quiet.start)}
                value={String(quiet.start)}
                onChange={(id) => { void persistPrefs(mergeQuietHours(notifPrefs, { start: Number(id) })); }}
                ariaLabel="Stille fra kl."
                size="sm"
                className="pm-pill-tabs--fill"
              />
              <div style={smallLabelStyle}>Til kl.</div>
              <PillTabs
                tabs={hourTabs(QUIET_END_CHOICES, quiet.end)}
                value={String(quiet.end)}
                onChange={(id) => { void persistPrefs(mergeQuietHours(notifPrefs, { end: Number(id) })); }}
                ariaLabel="Stille til kl."
                size="sm"
                className="pm-pill-tabs--fill"
              />
            </>
          )}
        </div>
      )}

      {!pushOff && (
        <div style={{ ...sectionStyle, paddingTop: 4, paddingBottom: 4 }}>
          <button
            type="button"
            onClick={() => setShowPrefToggles((v) => !v)}
            aria-expanded={showPrefToggles}
            style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 44, padding: 0, background: 'none', border: 'none', cursor: 'pointer', fontFamily: font, fontSize: 14, fontWeight: 600, color: theme.text, textAlign: 'left' }}
          >
            <span style={{ flex: 1 }}>Vælg hvad der sendes til telefonen</span>
            <ChevronDown size={16} color={theme.textMid} aria-hidden style={{ transform: showPrefToggles ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
          </button>
          {showPrefToggles && (
            <div style={{ paddingBottom: 8 }}>
              {channels.map((ch, i) => (
                <div key={ch.id} style={{ borderTop: i ? '1px solid ' + theme.border : undefined }}>
                  <SettingRow
                    title={ch.label}
                    checked={notifPrefs.push[ch.id] !== false}
                    onChange={(on) => { void persistPrefs(mergeNotificationPrefToggle(notifPrefs, ch.id, on)); }}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div style={sectionStyle}>
        <h3 style={sectionTitleStyle}>Nye kampe</h3>
        <SettingRow
          title="Besked om nye kampe"
          hint={matchNotifyOn
            ? buildActiveSeekingFilterSummary(profile, 'kamp')
            : 'Når nogen opretter en åben kamp på dit niveau i nærheden.'}
          checked={matchNotifyOn}
          onChange={(on) => { void toggleMatchNotify(on); }}
          disabled={matchNotifyBusy}
        />
        <button
          type="button"
          onClick={openMatchFilter}
          style={linkRowStyle}
        >
          <span style={{ flex: 1 }}>Vælg hvilke kampe</span>
          <ChevronRight size={16} aria-hidden />
        </button>
        {/* Tips sendes kun, til man har spillet sin første kamp. Valget stod før under "Min
            statistik", hvor ingen ledte efter det (ejeren 22. dec. 2026). */}
        {profile && !(Number(profile.games_played) > 0) ? (
          <div style={{ borderTop: '1px solid ' + theme.border, paddingTop: 12, marginTop: 4 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: theme.text }}>Tips, til du har spillet din første kamp</div>
            <PillTabs
              tabs={REACTIVATION_OPEN_MATCHES_OPTIONS.map((o) => ({ id: o.id, label: o.label }))}
              value={getReactivationOpenMatches(notifPrefs)}
              onChange={(id) => {
                if (id !== getReactivationOpenMatches(notifPrefs)) void persistPrefs(mergeReactivationOpenMatches(notifPrefs, id));
              }}
              ariaLabel="Hvor tit vil du have tips om åbne kampe?"
              size="sm"
              className="pm-pill-tabs--fill"
              style={{ marginTop: 8 }}
            />
            <p style={helpStyle}>
              {REACTIVATION_OPEN_MATCHES_OPTIONS.find((o) => o.id === getReactivationOpenMatches(notifPrefs))?.description}
            </p>
          </div>
        ) : null}
      </div>

      {/* Slås til og fra ét sted: "Synlig som makker" på Find makker. Her vælges kun hvem (ejeren 23. dec. 2026). */}
      <div style={sectionStyle}>
        <h3 style={sectionTitleStyle}>Nye makkere</h3>
        <p style={{ ...helpStyle, marginTop: 0 }}>
          Når en spiller søger makker og passer til dig. Du slår det til og fra med &quot;Synlig som makker&quot; på Find makker.
        </p>
        <button type="button" onClick={openMakkerFilter} style={linkRowStyle}>
          <span style={{ flex: 1 }}>Vælg hvilke makkere</span>
          <ChevronRight size={16} aria-hidden />
        </button>
      </div>

      <div style={sectionStyle}>
        <h3 style={sectionTitleStyle}>Mail</h3>
        {NOTIFICATION_EMAIL_CHANNELS.map((ch) => (
          <SettingRow
            key={ch.id}
            title={ch.label}
            hint={ch.hint}
            checked={notifPrefs.email?.[ch.id] === true}
            onChange={(on) => { void persistPrefs(mergeNotificationEmailToggle(notifPrefs, ch.id, on)); }}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * "Indstillinger for notifikationer" som sammenfoldet række. Bruges på
 * notifikationssiden (telefon) og i klokke-menuen (computer), så
 * indstillingerne ikke skubber selve beskederne ud af syne.
 */
export function NotificationSettingsDisclosure({ variant = 'menu', defaultOpen = false } = {}) {
  // Fra "Indstillinger for notifikationer" på Profil står indstillingerne åbne med det samme.
  const [open, setOpen] = useState(defaultOpen);
  // Paa notifikationssiden er det et kort som resten af H; i klokke-menuen en raekke.
  const wrap = variant === 'page'
    ? { margin: '0 clamp(12px, 3vw, 16px) 8px', borderRadius: 'var(--pm-radius-lg)', overflow: 'hidden', background: theme.surface }
    : { borderBottom: '1px solid ' + theme.border, background: theme.surface };
  return (
    <div style={wrap}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 44, padding: '10px 16px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: font, fontSize: 15, fontWeight: 600, color: theme.text, textAlign: 'left' }}
      >
        <Settings size={16} color={theme.textMid} aria-hidden />
        <span style={{ flex: 1 }}>Indstillinger for notifikationer</span>
        <ChevronDown size={16} color={theme.textMid} aria-hidden style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
      </button>
      {open && <NotificationSettingsPanel />}
    </div>
  );
}
