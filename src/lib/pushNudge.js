/** Efter "Ikke nu" spørger vi ikke igen i tre uger. */
export const PUSH_NUDGE_SNOOZE_MS = 21 * 24 * 60 * 60 * 1000;
const SNOOZE_KEY = 'pm_push_nudge_snoozed_v1';

export function snoozePushNudge(now = Date.now()) {
  try { localStorage.setItem(SNOOZE_KEY, String(now)); } catch { /* fuldt lager */ }
}

export function isPushNudgeSnoozed(now = Date.now()) {
  try {
    const at = Number(localStorage.getItem(SNOOZE_KEY));
    return at > 0 && now - at < PUSH_NUDGE_SNOOZE_MS;
  } catch {
    return false;
  }
}

/**
 * Hvad kan vi tilbyde på den her telefon?
 * 'enable': beskeder kan slås til med ét tryk. 'install': iPhone i Safari, hvor appen først
 * skal ligge på hjemmeskærmen. null: slået til i forvejen, afvist eller ikke muligt.
 */
export function pushNudgeMode({ supported, permission, subscribed, blocked, iosNeedsHomeScreen, snoozed }) {
  if (snoozed) return null;
  if (iosNeedsHomeScreen) return 'install';
  if (!supported || blocked || subscribed || permission === 'denied') return null;
  return 'enable';
}
