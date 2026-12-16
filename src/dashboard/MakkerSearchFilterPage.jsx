import { useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { theme, btn, font } from '../lib/platformTheme';
import { DAYS_OF_WEEK, INTENTS } from '../lib/platformConstants';
import { normalizeStringArrayField } from '../lib/profileUtils';
import {
  normalizeMakkerSearchPrefs,
  describeMakkerFilter,
  isMakkerFilterConfigured,
  resolveMakkerFilterRegion,
  resolveMakkerFilterLevel,
  buildProfilePatchFromMakkerSearchPrefs,
  PLAY_STYLES,
  AVAILABILITY,
} from '../lib/makkerSearchFilterUtils';
import {
  makkerFilterLevelBounds,
  MAKKER_AVAILABILITY_FLEXIBLE,
  availabilityMeansAllTimeSlots,
} from '../lib/makkerFilterMatch';
import { formatPlaytomicLevel, formatPlaytomicLevelRange, profilePlaytomicLevel } from '../lib/padelLevelUtils';
import { LevelRangeSlider } from '../components/LevelRangeSlider';
import { notifyMakkerWatchersForProfile, makkerMatchToast } from '../lib/makkerWatchUtils';
import { isProfileMakkerFeedVisible } from '../lib/seekingFeedTtl';
import { RegionPickerRow } from '../components/RegionPickerRow';
import { notifyReachLabel } from '../lib/appRegions';
import { ChevronDown, ChevronLeft } from 'lucide-react';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { filterReturnFromState, filterReturnBackLabel } from '../lib/filterReturnNavigation';

const labelStyle = {
  fontSize: '17px',
  fontWeight: 700,
  color: theme.text,
  letterSpacing: '-0.01em',
  marginBottom: '8px',
  display: 'block',
};

function canonicalIntentKey(value) {
  const v = String(value || '').trim().toLowerCase();
  if (v.includes('traening') || v.includes('træning')) return 'træning';
  if (v.includes('konkurrence')) return 'konkurrence';
  if (v.includes('hygge')) return 'hygge';
  if (v.includes('fast')) return 'fast_makker';
  if (v.includes('turnering')) return 'turnering';
  return v.replace(/\s+/g, '_');
}



const COURT_SIDE_CHOICES = [
  { value: 'any', label: 'Ligegyldigt' },
  { value: 'venstre', label: 'Venstre side' },
  { value: 'hojre', label: 'Højre side' },
];

function countMakkerFilterExtras(p) {
  return [
    (p.partnerCourtSide || 'any') !== 'any',
    (p.playStyle || 'all') !== 'all',
    normalizeStringArrayField(p.intents).length > 0,
  ].filter(Boolean).length;
}

export function MakkerSearchFilterPage({ user, showToast }) {
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = filterReturnFromState(location.state);
  const returnLabel = filterReturnBackLabel(returnTo);
  const { updateProfile } = useAuth();
  const initial = useMemo(
    () => normalizeMakkerSearchPrefs(user?.makker_search_prefs, user),
    [user],
  );
  const [prefs, setPrefs] = useState(initial);
  const [saving, setSaving] = useState(false);
  // Valgfrie felter foldes ud af sig selv, hvis noget af dem allerede er valgt.
  const [moreOpen, setMoreOpen] = useState(() => countMakkerFilterExtras(initial) > 0);

  const profileLevel = profilePlaytomicLevel(user);
  const filterLevel = resolveMakkerFilterLevel(prefs, user);

  const set = (patch) => setPrefs((p) => ({ ...p, ...patch }));

  const toggleDay = (key) => {
    const cur = normalizeStringArrayField(prefs.days);
    set({
      days: cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key],
    });
  };

  const toggleIntent = (value) => {
    const key = canonicalIntentKey(value);
    const cur = normalizeStringArrayField(prefs.intents);
    set({
      intents: cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key],
    });
  };

  const toggleAvailability = (slot) => {
    if (slot === MAKKER_AVAILABILITY_FLEXIBLE) {
      set({ availability: [] });
      return;
    }
    const cur = normalizeStringArrayField(prefs.availability);
    set({
      availability: cur.includes(slot) ? cur.filter((x) => x !== slot) : [...cur, slot],
    });
  };

  const allTimeSlots = availabilityMeansAllTimeSlots(prefs.availability);

  const description = describeMakkerFilter(prefs, user);
  const regionOk = Boolean(resolveMakkerFilterRegion(prefs, user) || prefs.region);
  const levelBounds = makkerFilterLevelBounds(prefs, filterLevel, user);

  const handleSave = async () => {
    if (!isMakkerFilterConfigured(prefs, user) && !prefs.region) {
      showToast('Vælg en region før du gemmer.');
      return;
    }
    if ((prefs.notify || prefs.feedVisible) && !regionOk) {
      showToast('Vælg region for at aktivere filteret.');
      return;
    }
    setSaving(true);
    try {
      const wasMakkerOn = isProfileMakkerFeedVisible(user);
      const patch = buildProfilePatchFromMakkerSearchPrefs(
        { ...prefs, myLevel: profileLevel, levelMin: levelBounds.min, levelMax: levelBounds.max },
        user,
      );
      await updateProfile(patch);
      if (isProfileMakkerFeedVisible({ ...user, ...patch }) && !wasMakkerOn && user?.id) {
        const res = await notifyMakkerWatchersForProfile(user.id);
        const matchMsg = makkerMatchToast(res.matches);
        showToast(matchMsg || 'Mit makker-filter er gemt');
      } else {
        showToast('Mit makker-filter er gemt');
      }
      navigate(returnTo);
    } catch (err) {
      console.warn('save makker filter:', err?.message || err);
      showToast('Kunne ikke gemme. Prøv igen.');
    } finally {
      setSaving(false);
    }
  };

  const selectedIntents = normalizeStringArrayField(prefs.intents);
  const extrasCount = countMakkerFilterExtras(prefs);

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
        <h1 className="pm-subpage-head-title">Makkerfilter</h1>
        <button
          type="button"
          className="pm-subpage-head-action"
          onClick={() => setPrefs(normalizeMakkerSearchPrefs({}, user))}
        >
          Nulstil
        </button>
      </div>
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '16px 18px 0' }}>

      <p style={{ fontSize: 13, color: theme.textMid, lineHeight: 1.5, marginBottom: 16 }}>
        Vælg hvilke makkere der passer til dig. Du slår søgningen til og fra på Hjem eller Find makker.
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
        value={prefs.region || resolveMakkerFilterRegion(prefs, user)}
        onChange={(r) => set({ region: r })}
        sheetHint="Vælger du din egen landsdel, får du besked om spillere inden for ca. 50 km af din by. Vælger du en anden landsdel, får du besked om hele den."
        subtitle={notifyReachLabel(prefs.region || resolveMakkerFilterRegion(prefs, user), user)}
      />

      {/* Man vælger selv fra og til (samme skyder som Opret kamp). Færdige
          spænd som "tæt på mit niveau" (±0,2) var for grove: 3,3 og 3,7 kan
          være meget forskellige spillere. */}
      <div style={labelStyle}>Makkerens niveau</div>
      <p style={{ fontSize: 12, color: theme.textMid, margin: '0 0 8px', lineHeight: 1.45 }}>
        Dit niveau er <strong style={{ color: theme.text }}>{formatPlaytomicLevel(profileLevel)}</strong>.
        Vælg selv, hvilket niveau din makker skal have.
      </p>
      <div className="pm-level-range-box">
        <LevelRangeSlider
          minVal={levelBounds.min}
          maxVal={levelBounds.max}
          step={0.1}
          onMinChange={(v) => set({ levelMin: v, levelMax: levelBounds.max })}
          onMaxChange={(v) => set({ levelMin: levelBounds.min, levelMax: v })}
        />
      </div>
      <p className="pm-level-range-hint" style={{ marginBottom: 20 }}>
        {levelBounds.min <= 1 && levelBounds.max >= 7
          ? 'Spillere på alle niveauer matcher.'
          : `Spillere på niveau ${formatPlaytomicLevelRange(levelBounds.min, levelBounds.max)} matcher.`}
      </p>

      <div style={labelStyle}>Hvornår kan du spille? (valgfrit)</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        {AVAILABILITY.map((slot) => {
          const active =
            slot === MAKKER_AVAILABILITY_FLEXIBLE
              ? allTimeSlots
              : !allTimeSlots && normalizeStringArrayField(prefs.availability).includes(slot);
          return (
            <button
              key={slot}
              type="button"
              aria-pressed={active}
              onClick={() => toggleAvailability(slot)}
              style={{ ...btn(active), padding: '6px 12px', fontSize: 12 }}
            >
              {slot === MAKKER_AVAILABILITY_FLEXIBLE ? 'Alle tider' : slot}
            </button>
          );
        })}
      </div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
        {DAYS_OF_WEEK.map(({ key, label }) => {
          const active = normalizeStringArrayField(prefs.days).includes(key);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => toggleDay(key)}
              style={{
                flex: 1,
                padding: '8px 2px',
                fontSize: 12,
                fontWeight: 700,
                borderRadius: 999,
                border: `1.5px solid ${active ? theme.accentSolid : theme.border}`,
                background: active ? theme.accentSolid : theme.surface,
                color: active ? theme.onAccent : theme.textMid,
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
      <p style={{ fontSize: 11, color: theme.textLight, margin: '0 0 20px', lineHeight: 1.45 }}>
        Intet valgt = alle dage og tider.
      </p>

      <button
        type="button"
        onClick={() => setMoreOpen((o) => !o)}
        aria-expanded={moreOpen}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          minHeight: 44,
          padding: '10px 0',
          marginBottom: moreOpen ? 12 : 20,
          background: 'none',
          border: 'none',
          borderTop: `1px solid ${theme.border}`,
          color: theme.text,
          fontFamily: font,
          fontSize: 14,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        <span>
          Flere valg (valgfrit)
          {extrasCount > 0 ? (
            <span style={{ fontWeight: 500, color: theme.textMid }}> · {extrasCount} valgt</span>
          ) : null}
        </span>
        <ChevronDown
          size={18}
          aria-hidden
          style={{ transform: moreOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}
        />
      </button>

      {moreOpen ? (
        <>
          <div style={labelStyle}>Makkerens side på banen</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 18 }}>
            {COURT_SIDE_CHOICES.map(({ value, label }) => {
              const active = (prefs.partnerCourtSide || 'any') === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => set({ partnerCourtSide: value })}
                  style={{ ...btn(active), padding: '6px 12px', fontSize: 12 }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div style={labelStyle}>Spillestil</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 18 }}>
            {[{ value: 'all', label: 'Alle' }, ...PLAY_STYLES.map((s) => ({ value: s, label: s }))].map(
              ({ value, label }) => {
                const active = (prefs.playStyle || 'all') === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => set({ playStyle: value })}
                    style={{ ...btn(active), padding: '6px 12px', fontSize: 12 }}
                  >
                    {label}
                  </button>
                );
              },
            )}
          </div>

          <div style={labelStyle}>Hvad vil du spille for?</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {INTENTS.map(({ value, label }) => {
              const key = canonicalIntentKey(value);
              const active = selectedIntents.some((x) => canonicalIntentKey(x) === key);
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleIntent(value)}
                  style={{ ...btn(active), padding: '6px 12px', fontSize: 12 }}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {selectedIntents.length > 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 18 }}>
              <span style={{ fontSize: 12, color: theme.textMid, lineHeight: 1.45 }}>
                Kun spillere, der har valgt præcis det samme
              </span>
              <ToggleSwitch
                checked={prefs.intentMode === 'exact'}
                onChange={(on) => set({ intentMode: on ? 'exact' : 'compatible' })}
                ariaLabel="Kun spillere, der har valgt præcis det samme"
              />
            </div>
          ) : (
            <p style={{ fontSize: 11, color: theme.textLight, margin: '0 0 18px', lineHeight: 1.45 }}>
              Intet valgt = alle.
            </p>
          )}
        </>
      ) : null}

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
