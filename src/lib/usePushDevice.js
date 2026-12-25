import { useCallback, useEffect, useState } from 'react';
import { getPushPermission, isPushSubscribed, isPushSupported, subscribeToPush, unsubscribeFromPush } from './pushNotifications';
import { isIosDevice, shouldExplainIosPushRequiresHomeScreen } from './iosInstallPrompt';

const BLOCKED_KEY = 'pm_push_blocked';
const isBlocked = () => {
  try { return localStorage.getItem(BLOCKED_KEY) === '1'; } catch { return false; }
};
const rememberBlocked = (blocked) => {
  try {
    if (blocked) localStorage.setItem(BLOCKED_KEY, '1');
    else localStorage.removeItem(BLOCKED_KEY);
  } catch { /* fuldt lager */ }
};

/** "telefonen" eller "computeren": det, man sidder med. */
export function deviceWord() {
  if (isIosDevice()) return 'telefonen';
  try { return window.matchMedia('(pointer: coarse)').matches ? 'telefonen' : 'computeren'; } catch { return 'telefonen'; }
}

/** Hvor man giver lov igen, når man har sagt nej. Det kan kun gøres i telefonens egne indstillinger. */
export function allowAgainSteps() {
  if (isIosDevice()) return ['Åbn Indstillinger på din iPhone', 'Vælg Apps, og find PadelMakker', 'Tryk på Notifikationer, og slå dem til'];
  if (deviceWord() === 'telefonen') return ['Hold fingeren på PadelMakkers ikon', 'Tryk på App-info og så Notifikationer', 'Slå dem til'];
  return ['Tryk på ikonet til venstre for adressen øverst i browseren', 'Find Notifikationer, og vælg Tillad', 'Hent siden igen'];
}

/** Det, der kan svares på uden at spørge browseren. Har den sagt ja, ved vi det først bagefter (null). */
function stateNow() {
  if (shouldExplainIosPushRequiresHomeScreen()) return 'install';
  if (!isPushSupported()) return 'none';
  if (getPushPermission() === 'denied') return 'denied';
  if (isBlocked()) return 'blocked';
  return getPushPermission() === 'granted' ? null : 'off';
}

const FAILED = {
  denied: 'Du har sagt nej til notifikationer.',
  blocked: 'Browseren blokerer for notifikationer.',
  default: 'Notifikationer blev ikke slået til.',
};

/**
 * Notifikationer på netop denne telefon.
 * `on` og `off`: kan slås til og fra her. `denied`: sagt nej i telefonens indstillinger. `blocked`:
 * browseren kan ikke. `install`: iPhone, hvor appen først skal på hjemmeskærmen. `none`: kan ikke.
 *
 * @returns {{ state: 'on' | 'off' | 'denied' | 'blocked' | 'install' | 'none' | null, busy: boolean,
 *   turnOn: () => Promise<string>, turnOff: () => Promise<void> }} `turnOn` giver en fejltekst, eller tom
 */
export function usePushDevice(userId) {
  const [state, setState] = useState(stateNow);
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => {
    const now = stateNow();
    setState(now ?? ((await isPushSubscribed(userId)) ? 'on' : 'off'));
  }, [userId]);

  useEffect(() => {
    void check();
    // Kommer man tilbage fra telefonens indstillinger, kan svaret være et andet.
    const again = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [check]);

  const turnOn = async () => {
    if (!userId || busy) return '';
    setBusy(true);
    try {
      const result = await subscribeToPush(userId);
      rememberBlocked(result === 'blocked');
      await check();
      return result === 'granted' ? '' : FAILED[result] || 'Det lykkedes ikke. Prøv igen.';
    } finally {
      setBusy(false);
    }
  };
  const turnOff = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await unsubscribeFromPush();
      setState('off');
    } finally {
      setBusy(false);
    }
  };
  return { state, busy, turnOn, turnOff };
}
