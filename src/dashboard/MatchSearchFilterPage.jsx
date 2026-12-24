import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useSavedChoices } from '../lib/useSavedChoices';
import { APP_REGIONS, canonicalAppRegion, notifyReachLabel } from '../lib/appRegions';
import { normalizeMatchSearchPrefs, resolveFilterLevel, buildProfilePatchFromMatchSearchPrefs } from '../lib/matchSearchFilterUtils';
import { isMatchNotifyOn } from '../lib/activeSeeking';
import { resolveSharedAvailability, slotsForFilter } from '../lib/sharedAvailability';
import { customFilterLevelBounds, formatPlaytomicLevel, formatPlaytomicLevelRange, levelRangeForWindow } from '../lib/padelLevelUtils';
import { filterReturnFromState } from '../lib/filterReturnNavigation';
import { ScreenHeader } from '../components/ScreenHeader';
import { AnswerGroup, AnswerRow, AnswerSwitch, AnswerWindow, SAVE_FAILED } from '../components/AnswerList';
import { ChoiceSheet } from '../components/ChoiceSheet';
import { ChipGroup } from '../components/ChipGroup';
import { LevelRangeSlider } from '../components/LevelRangeSlider';

const REGION_OPTIONS = APP_REGIONS.map((r) => ({ value: r, label: r }));

/**
 * Samme regel som besked om nye kampe (match_fits_watcher_level i databasen): enten skal ens eget
 * niveau være inden for kampens, eller også vælger man selv et spænd, som kampen skal ramme.
 */
function LevelWindow({ custom, ownLevel, save, onClose }) {
  const [range, setRange] = useState(custom);
  const shown = range || levelRangeForWindow(ownLevel, 0.2);
  const changed = range?.min !== custom?.min || range?.max !== custom?.max;
  const submit = async () => {
    await save({ levelMin: range?.min, levelMax: range?.max });
    return '';
  };
  return (
    <AnswerWindow title="Kampens niveau" changed={changed} submit={submit} onClose={onClose}>
      <ChipGroup
        label="Giv mig besked om"
        options={[{ value: 'mit', label: `Mit niveau (${formatPlaytomicLevel(ownLevel)})` }, { value: 'selv', label: 'Vælg selv' }]}
        selected={[range ? 'selv' : 'mit']}
        onPick={(v) => setRange(v === 'mit' ? null : range || custom || shown)}
      />
      {range ? (
        <LevelRangeSlider
          minVal={range.min}
          maxVal={range.max}
          onMinChange={(min) => setRange((r) => ({ ...r, min }))}
          onMaxChange={(max) => setRange((r) => ({ ...r, max }))}
        />
      ) : null}
    </AnswerWindow>
  );
}

/**
 * "Besked om nye kampe" som en liste med dine svar, ligesom Rediger profil og "Besked om nye
 * makkere" (ejeren 24. dec. 2026). Beskederne følger region og niveau; tiderne spørges kun i
 * profilen (ejeren 16. dec. 2026).
 */
export function MatchSearchFilterPage({ user, showToast }) {
  const location = useLocation();
  const { updateProfile } = useAuth();
  const [open, setOpen] = useState('');
  const close = () => setOpen('');

  const shared = resolveSharedAvailability(user);
  const stored = {
    ...normalizeMatchSearchPrefs(user.match_search_prefs, user),
    notify: isMatchNotifyOn(user),
    availability: slotsForFilter(shared.availability),
    days: shared.days,
  };
  const { prefs, save } = useSavedChoices(stored, async (next) => {
    await updateProfile(buildProfilePatchFromMatchSearchPrefs(next, user));
    showToast('Gemt', 'success');
  });
  /** Et svar valgt fra en liste: arket er allerede lukket, så en fejl vises som besked. */
  const pick = (values) => {
    if (Object.entries(values).every(([k, v]) => prefs[k] === v)) return;
    save(values).catch((e) => {
      console.error('kampfilter gemmes:', e);
      showToast(SAVE_FAILED, 'error');
    });
  };

  const region = canonicalAppRegion(prefs.region);
  const ownLevel = resolveFilterLevel(prefs, user);
  const custom = customFilterLevelBounds(prefs);
  const reach = notifyReachLabel(region, user, 'kampe');
  const levelText = !custom
    ? `Mit niveau (${formatPlaytomicLevel(ownLevel)})`
    : custom.min <= 1 && custom.max >= 7 ? 'Alle niveauer' : formatPlaytomicLevelRange(custom.min, custom.max);

  /** Uden en region ved vi ikke, hvor man vil have besked fra. */
  const turn = (notify) => {
    if (!notify || region) { pick({ notify }); return; }
    showToast('Vælg din region først', 'info');
    setOpen('region');
  };

  return (
    <div className="pm-svar-side">
      <ScreenHeader title="Besked om nye kampe" className="pm-screen-header--lang" back backTo={filterReturnFromState(location.state)} showBell={false} showMessages={false} />

      <AnswerSwitch label="Giv mig besked" checked={prefs.notify} onChange={turn} />

      <AnswerGroup title="Kampen">
        <AnswerRow label="Region" value={region} empty="Vælg" onClick={() => setOpen('region')} />
        <AnswerRow label="Niveau" value={levelText} onClick={() => setOpen('niveau')} />
      </AnswerGroup>

      <ChoiceSheet
        open={open === 'region'}
        title="Vælg region"
        hint={reach ? `${reach}. Vælger du en anden region end din egen, får du besked fra hele den.` : ''}
        options={REGION_OPTIONS}
        value={region}
        onPick={(v) => pick({ region: v })}
        onClose={close}
      />
      {open === 'niveau' ? <LevelWindow custom={custom} ownLevel={ownLevel} save={save} onClose={close} /> : null}
    </div>
  );
}
