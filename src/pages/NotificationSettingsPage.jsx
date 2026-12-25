import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useSavedChoices } from '../lib/useSavedChoices';
import { deviceWord, usePushDevice } from '../lib/usePushDevice';
import { sendTestPush } from '../lib/pushTest';
import { isMakkerNotifyOn, isMatchNotifyOn } from '../lib/activeSeeking';
import { FILTER_RETURN_BESKEDER } from '../lib/filterReturnNavigation';
import {
  NOTIFICATION_EMAIL_CHANNELS, NOTIFICATION_PUSH_CHANNELS, REACTIVATION_OPEN_MATCHES_OPTIONS,
  allPush, normalizeNotificationPrefs, pushChoice, pushChoiceLabel, quietHoursLabel,
} from '../lib/notificationPreferences';
import { ScreenHeader } from '../components/ScreenHeader';
import { AnswerGroup, AnswerRow, AnswerSheet, AnswerToggle, SAVE_FAILED } from '../components/AnswerList';
import { ChoiceSheet } from '../components/ChoiceSheet';
import { ChipGroup } from '../components/ChipGroup';
import { PillTabs } from '../components/PillTabs';
import { AllowAgainSheet } from '../components/PushOffer';

/** Faste timer til "Stille om natten". Har man før valgt en anden, er den også med. */
const hours = (choices, current) => [...new Set([...choices, current])]
  .sort((a, b) => a - b)
  .map((h) => ({ id: String(h), label: `${String(h).padStart(2, '0')}:00` }));

/** Alt, kun det vigtige, eller hver slags for sig. */
function WhatSheet({ prefs, kinds, save, onClose }) {
  const before = pushChoice(prefs, kinds);
  const [choice, setChoice] = useState(before);
  const [push, setPush] = useState(prefs.push);
  const changed = choice !== before || (choice === 'own' && kinds.some(({ id }) => push[id] !== prefs.push[id]));
  const submit = async () => {
    // Har man valgt alt fra, er det det samme som at slå det fra. Så hellere det rigtige sted.
    if (choice === 'own' && !kinds.some(({ id }) => push[id])) return 'Vælg mindst én.';
    await save({ pushLevel: choice === 'important' ? 'important' : 'all', push: choice === 'own' ? push : allPush() });
    return '';
  };
  return (
    <AnswerSheet title="Hvad vil du have?" changed={changed} submit={submit} onClose={onClose}>
      <ChipGroup
        label=""
        options={[{ value: 'all', label: 'Alt' }, { value: 'important', label: 'Kun det vigtige' }, { value: 'own', label: 'Vælg selv' }]}
        selected={[choice]}
        onPick={setChoice}
      />
      {choice === 'important' ? <p className="pm-svar-note">Invitationer, aflysninger, resultater og påmindelser.</p> : null}
      {choice === 'own' ? (
        <ul className="pm-notif-slags">
          {kinds.map(({ id, label }) => (
            <AnswerToggle key={id} label={label} checked={push[id]} onChange={(on) => setPush((p) => ({ ...p, [id]: on }))} />
          ))}
        </ul>
      ) : null}
    </AnswerSheet>
  );
}

function NightSheet({ quiet, save, onClose }) {
  const [next, setNext] = useState(quiet);
  const changed = next.enabled !== quiet.enabled || (next.enabled && (next.start !== quiet.start || next.end !== quiet.end));
  const submit = async () => {
    await save({ quietHours: next });
    return '';
  };
  return (
    <AnswerSheet title="Stille om natten" changed={changed} submit={submit} onClose={onClose}>
      <ul className="pm-notif-slags">
        <AnswerToggle label="Kun det, der haster, ringer" checked={next.enabled} onChange={(enabled) => setNext((q) => ({ ...q, enabled }))} />
      </ul>
      {next.enabled ? (
        <div className="pm-notif-nat">
          <span>Fra kl.</span>
          <PillTabs tabs={hours([21, 22, 23], next.start)} value={String(next.start)} onChange={(h) => setNext((q) => ({ ...q, start: Number(h) }))} ariaLabel="Stille fra kl." size="sm" className="pm-pill-tabs--fill" />
          <span>Til kl.</span>
          <PillTabs tabs={hours([6, 7, 8], next.end)} value={String(next.end)} onChange={(h) => setNext((q) => ({ ...q, end: Number(h) }))} ariaLabel="Stille til kl." size="sm" className="pm-pill-tabs--fill" />
        </div>
      ) : null}
    </AnswerSheet>
  );
}

/**
 * Indstillinger for notifikationer som en liste med dine svar, ligesom Rediger profil og "Besked om
 * nye kampe" (ejeren 24. og 25. dec. 2026). Åbnes fra tandhjulet i notifikationerne og fra Profil.
 */
export function NotificationSettingsPage({ user, showToast }) {
  const navigate = useNavigate();
  const { updateProfile } = useAuth();
  const device = usePushDevice(user.id);
  const [open, setOpen] = useState('');
  const [testing, setTesting] = useState(false);
  const close = () => setOpen('');

  const { prefs, save } = useSavedChoices(normalizeNotificationPrefs(user.notification_prefs), async (next) => {
    await updateProfile({ notification_prefs: next });
    showToast('Gemt', 'success');
  });
  const pick = (values) => {
    save(values).catch((e) => {
      console.error('notifikationsvalg gemmes:', e);
      showToast(SAVE_FAILED, 'error');
    });
  };

  const kinds = NOTIFICATION_PUSH_CHANNELS.filter(({ id }) => id !== 'system' || user.role === 'admin');
  // "Fra" kunne før vælges for alle ens telefoner på én gang. Det er stadig fra, til man slår til igen.
  const on = device.state === 'on' && prefs.pushLevel !== 'off';
  const word = deviceWord();

  const turn = async (next) => {
    if (!next) {
      await device.turnOff();
      return;
    }
    const problem = await device.turnOn();
    if (problem) showToast(problem, 'error');
    else if (prefs.pushLevel === 'off') pick({ pushLevel: 'all' });
  };
  const test = async () => {
    if (testing) return;
    setTesting(true);
    const { ok, text } = await sendTestPush();
    setTesting(false);
    showToast(text, ok ? 'success' : 'error');
  };
  const goTo = (page) => navigate(page, { state: { filterReturnTo: FILTER_RETURN_BESKEDER } });
  const tips = REACTIVATION_OPEN_MATCHES_OPTIONS;

  return (
    <div className="pm-svar-side">
      <ScreenHeader title="Indstillinger" back backTo="/dashboard/notifikationer" showBell={false} showMessages={false} />

      <AnswerGroup title={`På ${word}`}>
        {device.state === 'install' ? (
          <AnswerRow label="Notifikationer" value="" empty="Læg appen på telefonen" onClick={() => navigate('/app')} />
        ) : device.state === 'denied' ? (
          <AnswerRow label="Notifikationer" value="" empty="Giv lov igen" onClick={() => setOpen('lov')} />
        ) : device.state === 'none' ? (
          <li className="pm-svar pm-svar--fast"><span>Notifikationer</span><span className="pm-svar-valg pm-svar-valg--alle">Kan ikke i denne browser</span></li>
        ) : (
          <AnswerToggle label="Notifikationer" checked={on} onChange={(next) => { void turn(next); }} />
        )}
        {on ? (
          <>
            <AnswerRow label="Hvad du får" value={pushChoiceLabel(prefs, kinds)} onClick={() => setOpen('hvad')} />
            <AnswerRow label="Stille om natten" value={quietHoursLabel(prefs.quietHours)} onClick={() => setOpen('nat')} />
            <li>
              <button type="button" className="pm-svar pm-svar--handling" onClick={() => { void test(); }} disabled={testing}>
                <span>{testing ? 'Sender…' : 'Send en test'}</span>
              </button>
            </li>
          </>
        ) : null}
      </AnswerGroup>

      <AnswerGroup title="Giv mig besked om">
        <AnswerRow label="Nye kampe" value={isMatchNotifyOn(user) ? 'Til' : 'Fra'} aria-haspopup={undefined} onClick={() => goTo('/dashboard/kamp-filter')} />
        <AnswerRow label="Nye makkere" value={isMakkerNotifyOn(user) ? 'Til' : 'Fra'} aria-haspopup={undefined} onClick={() => goTo('/dashboard/makker-filter')} />
        {/* Tips sendes kun, til man har spillet sin første kamp (ejeren 22. dec. 2026). */}
        {Number(user.games_played) > 0 ? null : (
          <AnswerRow label="Tips til din første kamp" value={tips.find((t) => t.id === prefs.reactivationOpenMatches)?.label} onClick={() => setOpen('tips')} />
        )}
      </AnswerGroup>

      <AnswerGroup title="På mail">
        {NOTIFICATION_EMAIL_CHANNELS.map(({ id, label }) => (
          <AnswerToggle key={id} label={label} checked={prefs.email[id]} onChange={(next) => pick({ email: { ...prefs.email, [id]: next } })} />
        ))}
      </AnswerGroup>

      {open === 'hvad' ? <WhatSheet prefs={prefs} kinds={kinds} save={save} onClose={close} /> : null}
      {open === 'nat' ? <NightSheet quiet={prefs.quietHours} save={save} onClose={close} /> : null}
      <ChoiceSheet
        open={open === 'tips'}
        title="Tips til din første kamp"
        options={tips.map(({ id, label }) => ({ value: id, label }))}
        value={prefs.reactivationOpenMatches}
        onPick={(v) => { if (v !== prefs.reactivationOpenMatches) pick({ reactivationOpenMatches: v }); }}
        onClose={close}
      />
      <AllowAgainSheet open={open === 'lov'} onClose={close} />
    </div>
  );
}
