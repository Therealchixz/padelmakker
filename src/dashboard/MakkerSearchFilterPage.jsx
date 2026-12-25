import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { useSavedChoices } from '../lib/useSavedChoices';
import { APP_REGIONS, canonicalAppRegion, notifyReachLabel } from '../lib/appRegions';
import { INTENTS, PLAY_STYLES } from '../lib/platformConstants';
import { normalizeMakkerSearchPrefs, buildProfilePatchFromMakkerSearchPrefs, resolveMakkerFilterLevel } from '../lib/makkerSearchFilterUtils';
import { makkerFilterLevelBounds } from '../lib/makkerFilterMatch';
import { isMakkerNotifyOn } from '../lib/activeSeeking';
import { buildSharedAvailabilityPatch, resolveSharedAvailability, sharedAvailabilityLabel, slotsForFilter } from '../lib/sharedAvailability';
import { formatPlaytomicLevel, formatPlaytomicLevelRange, profilePlaytomicLevel } from '../lib/padelLevelUtils';
import { filterReturnFromState } from '../lib/filterReturnNavigation';
import { ScreenHeader } from '../components/ScreenHeader';
import { AnswerGroup, AnswerRow, AnswerSheet, AnswerSwitch, AnswerWindow, SAVE_FAILED, toggled } from '../components/AnswerList';
import { ChoiceSheet } from '../components/ChoiceSheet';
import { ChipGroup } from '../components/ChipGroup';
import { LevelRangeSlider } from '../components/LevelRangeSlider';
import { ToggleSwitch } from '../components/ToggleSwitch';
import { WhenSheet } from '../components/WhenSheet';

const REGION_OPTIONS = APP_REGIONS.map((r) => ({ value: r, label: r }));
const SIDE_OPTIONS = [
  { value: 'any', label: 'Ligegyldigt' },
  { value: 'venstre', label: 'Venstre side' },
  { value: 'hojre', label: 'Højre side' },
];
// "Ved ikke endnu" er et svar i profilen, ikke noget, man kan lede efter.
const STYLE_OPTIONS = [
  { value: 'all', label: 'Alle' },
  ...PLAY_STYLES.filter((s) => s !== 'Ved ikke endnu').map((s) => ({ value: s, label: s })),
];

const labelOf = (options, value) => options.find((o) => o.value === value)?.label || '';

/** "Konkurrence, fast makker" i samme rækkefølge som på knapperne. */
function intentsLabel(intents) {
  const text = INTENTS.filter((i) => intents.includes(i.value))
    .map((i, n) => (n && i.value !== 'turnering' ? i.label.toLowerCase() : i.label))
    .join(', ');
  return text || 'Alle';
}

const levelLabel = ({ min, max }) => (min <= 1 && max >= 7 ? 'Alle niveauer' : formatPlaytomicLevelRange(min, max));

function LevelWindow({ bounds, ownLevel, save, onClose }) {
  const [range, setRange] = useState(bounds);
  const submit = async () => {
    await save({ levelMin: range.min, levelMax: range.max });
    return '';
  };
  return (
    <AnswerWindow title="Makkerens niveau" changed={range.min !== bounds.min || range.max !== bounds.max} submit={submit} onClose={onClose}>
      <p className="pm-svar-note">Dit niveau er <b>{formatPlaytomicLevel(ownLevel)}</b></p>
      <LevelRangeSlider
        minVal={range.min}
        maxVal={range.max}
        onMinChange={(min) => setRange((r) => ({ ...r, min }))}
        onMaxChange={(max) => setRange((r) => ({ ...r, max }))}
      />
    </AnswerWindow>
  );
}

function IntentSheet({ prefs, save, onClose }) {
  const [intents, setIntents] = useState(prefs.intents);
  const [exact, setExact] = useState(prefs.intentMode === 'exact');
  const changed = intentsLabel(intents) !== intentsLabel(prefs.intents) || exact !== (prefs.intentMode === 'exact');
  const submit = async () => {
    await save({ intents, intentMode: exact && intents.length > 0 ? 'exact' : 'compatible' });
    return '';
  };
  return (
    <AnswerSheet title="Hvad skal makkeren søge?" changed={changed} submit={submit} onClose={onClose}>
      <ChipGroup label="Vælg en eller flere" options={INTENTS} selected={intents} onPick={(v) => setIntents((list) => toggled(list, v))} />
      {intents.length > 0 ? (
        <div className="pm-svar-kun">
          <span>Kun spillere, der har valgt præcis det samme</span>
          <ToggleSwitch checked={exact} onChange={setExact} ariaLabel="Kun spillere, der har valgt præcis det samme" />
        </div>
      ) : null}
    </AnswerSheet>
  );
}

/**
 * "Besked om nye makkere" som en liste med dine svar, ligesom Rediger profil (ejeren 24. dec. 2026:
 * "der er også mange valg på skærmen"). Et tryk på en linje viser valgene, og svaret gemmes med det
 * samme. Valgene ændrer ikke listen på Find makker; det gør kun "Filter" dér.
 */
export function MakkerSearchFilterPage({ user, showToast }) {
  const location = useLocation();
  const ask = useConfirm();
  const { updateProfile } = useAuth();
  const [open, setOpen] = useState('');
  const close = () => setOpen('');

  const shared = resolveSharedAvailability(user);
  const stored = {
    ...normalizeMakkerSearchPrefs(user.makker_search_prefs, user),
    notify: isMakkerNotifyOn(user),
    // Profilens svar (ejeren 16. dec. 2026): beskederne har ikke deres eget.
    availability: slotsForFilter(shared.availability),
    days: shared.days,
  };
  const { prefs, save } = useSavedChoices(stored, async (next, extra) => {
    await updateProfile({ ...extra, ...buildProfilePatchFromMakkerSearchPrefs(next, user) });
    showToast('Gemt', 'success');
  });
  /** Et svar valgt fra en liste: arket er allerede lukket, så en fejl vises som besked. */
  const pick = (values) => {
    if (Object.entries(values).every(([k, v]) => prefs[k] === v)) return;
    save(values).catch((e) => {
      console.error('makkerfilter gemmes:', e);
      showToast(SAVE_FAILED, 'error');
    });
  };

  /** Svaret hører til profilen og gælder også kampfiltret, præcis som når det gemmes på Rediger profil. */
  const saveWhen = (availability, days) => save({ availability: slotsForFilter(availability), days }, {
    ...buildSharedAvailabilityPatch(user, { availability, days }),
    availability,
    available_days: days,
  });

  const region = canonicalAppRegion(prefs.region);
  const ownLevel = resolveMakkerFilterLevel(prefs, user);
  const bounds = makkerFilterLevelBounds(prefs, ownLevel, user);
  const reach = notifyReachLabel(region, user);

  // Som siden står, før man vælger noget. Om man får besked og er synlig, røres ikke.
  const { notify: _notify, feedVisible: _visible, feedVisibleSince: _since, days: _days, availability: _times, ...plain } = normalizeMakkerSearchPrefs({}, user);
  const standard = { levelMin: undefined, levelMax: undefined, ...plain };
  const answers = (p) => [canonicalAppRegion(p.region), levelLabel(makkerFilterLevelBounds(p, ownLevel, user)), p.partnerCourtSide, p.playStyle, intentsLabel(p.intents)].join('|');
  const isStandard = answers(prefs) === answers({ ...prefs, ...standard });
  const reset = async () => {
    const yes = await ask({
      title: 'Vil du nulstille dine valg?',
      description: 'Så passer beskederne til din profil igen.',
      confirmLabel: 'Ja, nulstil',
      cancelLabel: 'Behold dem',
    });
    if (yes) pick(standard);
  };

  /** Uden en region ved vi ikke, hvor man vil have besked fra. */
  const turn = (notify) => {
    if (!notify || region) { pick({ notify }); return; }
    showToast('Vælg din region først', 'info');
    setOpen('region');
  };

  return (
    <div className="pm-svar-side">
      <ScreenHeader title="Besked om nye makkere" className="pm-screen-header--lang" back backTo={filterReturnFromState(location.state)} showBell={false} showMessages={false} />

      <AnswerSwitch label="Giv mig besked" checked={prefs.notify} onChange={turn} />

      <AnswerGroup title="Makkeren">
        <AnswerRow label="Region" value={region} empty="Vælg" onClick={() => setOpen('region')} />
        <AnswerRow label="Niveau" value={levelLabel(bounds)} onClick={() => setOpen('niveau')} />
        <AnswerRow label="Side på banen" value={labelOf(SIDE_OPTIONS, prefs.partnerCourtSide)} onClick={() => setOpen('side')} />
        <AnswerRow label="Spillestil" value={labelOf(STYLE_OPTIONS, prefs.playStyle)} onClick={() => setOpen('spillestil')} />
        <AnswerRow label="Søger" value={intentsLabel(prefs.intents)} onClick={() => setOpen('soeger')} />
      </AnswerGroup>

      <AnswerGroup title="Fra din profil">
        <AnswerRow label="Du kan spille" value={sharedAvailabilityLabel(user)} onClick={() => setOpen('tider')} />
      </AnswerGroup>

      {isStandard ? null : (
        <button type="button" className="pm-svar-nulstil" onClick={reset}>Nulstil valg</button>
      )}

      <ChoiceSheet
        open={open === 'region'}
        title="Vælg region"
        hint={reach ? `${reach}. Vælger du en anden region end din egen, får du besked fra hele den.` : ''}
        options={REGION_OPTIONS}
        value={region}
        onPick={(v) => pick({ region: v })}
        onClose={close}
      />
      {open === 'niveau' ? <LevelWindow bounds={bounds} ownLevel={profilePlaytomicLevel(user)} save={save} onClose={close} /> : null}
      <ChoiceSheet
        open={open === 'side'}
        title="Makkerens side på banen"
        options={SIDE_OPTIONS}
        value={prefs.partnerCourtSide}
        onPick={(v) => pick({ partnerCourtSide: v })}
        onClose={close}
      />
      <ChoiceSheet
        open={open === 'spillestil'}
        title="Makkerens spillestil"
        options={STYLE_OPTIONS}
        value={prefs.playStyle}
        onPick={(v) => pick({ playStyle: v })}
        onClose={close}
      />
      {open === 'soeger' ? <IntentSheet prefs={prefs} save={save} onClose={close} /> : null}
      {open === 'tider' ? <WhenSheet availability={shared.availability} days={shared.days} save={saveWhen} onClose={close} /> : null}
    </div>
  );
}
