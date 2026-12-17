import { useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { theme, btn, font } from '../lib/platformTheme';
import { resolveSharedAvailability, slotsForFilter } from '../lib/sharedAvailability';
import {
  normalizeMatchSearchPrefs,
  describeMatchFilter,
  isMatchFilterConfigured,
  resolveFilterRegion,
  resolveFilterLevel,
  buildProfilePatchFromMatchSearchPrefs,
} from '../lib/matchSearchFilterUtils';
import {
  customFilterLevelBounds,
  formatPlaytomicLevel,
  formatPlaytomicLevelRange,
  levelRangeForWindow,
  profilePlaytomicLevel,
} from '../lib/padelLevelUtils';
import { LevelRangeSlider } from '../components/LevelRangeSlider';
import { RegionPickerRow } from '../components/RegionPickerRow';
import { notifyReachLabel } from '../lib/appRegions';
import { ChevronLeft } from 'lucide-react';
import { filterReturnFromState, filterReturnBackLabel } from '../lib/filterReturnNavigation';

const labelStyle = {
  fontSize: '17px',
  fontWeight: 700,
  color: theme.text,
  letterSpacing: '-0.01em',
  marginBottom: '8px',
  display: 'block',
};

export function MatchSearchFilterPage({ user, showToast }) {
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = filterReturnFromState(location.state);
  const returnLabel = filterReturnBackLabel(returnTo);
  const { updateProfile } = useAuth();
  const initial = useMemo(
    () => normalizeMatchSearchPrefs(user?.match_search_prefs, user),
    [user],
  );
  const [prefs, setPrefs] = useState(initial);
  const [saving, setSaving] = useState(false);

  const profileLevel = profilePlaytomicLevel(user);
  const filterLevel = resolveFilterLevel(prefs, user);
  // Selvvalgt spænd (levelMin/levelMax) eller "kampe for mit niveau".
  const customLevel = customFilterLevelBounds(prefs);

  const set = (patch) => setPrefs((p) => ({ ...p, ...patch }));

  const description = describeMatchFilter(prefs, user);
  const regionOk = Boolean(resolveFilterRegion(prefs, user) || prefs.region);
  const chooseOwnLevel = () => set({ levelMin: undefined, levelMax: undefined });
  const chooseCustomLevel = () => {
    if (customLevel) return;
    const start = levelRangeForWindow(filterLevel, 0.2);
    set({ levelMin: start.min, levelMax: start.max });
  };

  const handleSave = async () => {
    if (!isMatchFilterConfigured(prefs, user) && !prefs.region) {
      showToast('Vælg en region før du gemmer.');
      return;
    }
    if ((prefs.notify || prefs.feedVisible) && !regionOk) {
      showToast('Vælg region for at aktivere filteret.');
      return;
    }
    setSaving(true);
    try {
      // Tider og dage følger profilen (Rediger profil), så gamle valg her ikke hænger ved.
      const shared = resolveSharedAvailability(user);
      const patch = buildProfilePatchFromMatchSearchPrefs(
        { ...prefs, myLevel: profileLevel, availability: slotsForFilter(shared.availability), days: shared.days },
        user,
      );
      await updateProfile(patch);
      showToast('Mit kamp-filter er gemt');
      navigate(returnTo);
    } catch (err) {
      console.warn('save match filter:', err?.message || err);
      showToast('Kunne ikke gemme. Prøv igen.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ fontFamily: font }}>
      <div className="pm-subpage-head">
        <button
          type="button"
          className="pm-subpage-head-back"
          onClick={() => navigate(returnTo)}
          aria-label={`Tilbage til ${returnLabel}`}
        >
          <ChevronLeft size={20} aria-hidden />
        </button>
        <h1 className="pm-subpage-head-title">Kampfilter</h1>
      </div>
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '16px 18px 0' }}>
      <p style={{ fontSize: 13, color: theme.textMid, lineHeight: 1.5, marginBottom: 20 }}>
        Vælg hvilke kampe du vil have besked om. Du slår beskederne til og fra under Profil → Indstillinger for beskeder.
      </p>

      <div
        style={{
          background: theme.surfaceAlt,
          border: `1px solid ${theme.border}`,
          borderRadius: 'var(--pm-radius-sm)',
          padding: '12px 14px',
          marginBottom: 20,
          fontSize: 12,
          color: theme.textMid,
          lineHeight: 1.45,
        }}
      >
        <strong style={{ color: theme.text, display: 'block', marginBottom: 4 }}>
          {description.configured ? description.summary : 'Filter ikke fuldt sat'}
        </strong>
        {description.detail}
      </div>

      <div style={labelStyle}>Region</div>
      <RegionPickerRow
        value={prefs.region || resolveFilterRegion(prefs, user)}
        onChange={(r) => set({ region: r })}
        sheetHint="Vælger du din egen landsdel, får du besked om spillere inden for ca. 50 km af din by. Vælger du en anden landsdel, får du besked om hele den."
        subtitle={notifyReachLabel(prefs.region || resolveFilterRegion(prefs, user), user, 'kampe')}
      />

      {/* Samme regel som besked om nye kampe (match_fits_watcher_level i
          databasen): kampens niveau skal passe inden for den ramme, du vælger. */}
      <div style={labelStyle}>Kampens niveau</div>
      <p style={{ fontSize: 12, color: theme.textMid, margin: '0 0 8px', lineHeight: 1.45 }}>
        Dit niveau er <strong style={{ color: theme.text }}>{formatPlaytomicLevel(profileLevel)}</strong>.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: customLevel ? 10 : 20 }}>
        {[
          {
            key: 'own',
            active: !customLevel,
            onClick: chooseOwnLevel,
            title: 'Kampe for mit niveau',
            hint: `Kampe, hvor ${formatPlaytomicLevel(filterLevel)} er inden for kampens niveau`,
          },
          {
            key: 'custom',
            active: Boolean(customLevel),
            onClick: chooseCustomLevel,
            title: 'Vælg selv fra og til',
            hint: 'Kampe, hvis niveau overlapper dit spænd',
          },
        ].map((o) => (
          <button
            key={o.key}
            type="button"
            aria-pressed={o.active}
            onClick={o.onClick}
            style={{
              ...btn(o.active),
              borderRadius: 'var(--pm-radius-sm)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 2,
              textAlign: 'left',
              padding: '10px 12px',
              fontSize: 13,
            }}
          >
            <span style={{ fontWeight: 600 }}>{o.title}</span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 400,
                color: o.active ? 'var(--pm-on-accent)' : theme.textLight,
                opacity: o.active ? 0.85 : 1,
              }}
            >
              {o.hint}
            </span>
          </button>
        ))}
      </div>
      {customLevel ? (
        <>
          <div className="pm-level-range-box">
            <LevelRangeSlider
              minVal={customLevel.min}
              maxVal={customLevel.max}
              step={0.1}
              onMinChange={(v) => set({ levelMin: v, levelMax: customLevel.max })}
              onMaxChange={(v) => set({ levelMin: customLevel.min, levelMax: v })}
            />
          </div>
          <p className="pm-level-range-hint" style={{ marginBottom: 20 }}>
            Du får besked om kampe, hvis niveau overlapper{' '}
            {formatPlaytomicLevelRange(customLevel.min, customLevel.max)}.
          </p>
        </>
      ) : null}

      {/* "Hvornår kan du spille?" spørges kun i profilen (ejeren 16. dec. 2026). Besked om nye
          kampe følger region og niveau; tiderne her blev ikke brugt til beskederne. */}

      <button
        type="button"
        disabled={saving}
        onClick={handleSave}
        style={{
          ...btn(true),
          width: '100%',
          padding: '14px',
          fontSize: 14,
          fontWeight: 700,
          opacity: saving ? 0.7 : 1,
        }}
      >
        {saving ? 'Gemmer…' : 'Gem filter'}
      </button>
      </div>
    </div>
  );
}
