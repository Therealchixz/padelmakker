/** Hvad man kan slå til og fra på telefonen. Reglerne står i supabase/functions/dispatch-push/pushRules.js. */
export const NOTIFICATION_PUSH_CHANNELS = Object.freeze([
  { id: 'kampe', label: 'Kampe & Americano/Mexicano' },
  { id: 'opdagelse', label: 'Nye kampe & makkere' },
  { id: 'resultat', label: 'Resultater & bekræftelser' },
  { id: 'liga', label: 'Liga & hold' },
  { id: 'chat', label: 'Beskeder & chat' },
  { id: 'invitation', label: 'Invitationer' },
  { id: 'system', label: 'Vigtige beskeder (drift)' },
]);

/**
 * E-mail-kanaler. For de fleste brugere er mail den ENESTE kanal, der virker:
 * push kraever, at appen er installeret som PWA, og det har 2 ud af 98 gjort.
 */
export const NOTIFICATION_EMAIL_CHANNELS = Object.freeze([
  // Aflyst eller ændret kamp, dagen før man spiller, invitation til en kamp og første besked fra en spiller.
  { id: 'kampe', label: 'Dine kampe og beskeder' },
  // Samles i én mail kl. 17, højst én om dagen. Kampe i dag og i morgen kommer med det samme.
  { id: 'opdagelse', label: 'Nye kampe og makkere' },
]);

/** Hvor meget der sendes til telefonen. Under 'all' gælder kontakterne ovenfor hver for sig. */
const VALID_PUSH_LEVELS = new Set(['all', 'important', 'off']);
const VALID_REACTIVATION_OPEN_MATCHES = new Set(['off', 'weekly', 'daily']);

/** Tips om åbne kampe nær brugerens by (genaktivering for 0 kampe). */
export const REACTIVATION_OPEN_MATCHES_OPTIONS = Object.freeze([
  { id: 'weekly', label: 'Hver uge' },
  { id: 'daily', label: 'Hver dag' },
  { id: 'off', label: 'Fra' },
]);

/**
 * "Stille om natten": det, der ikke haster, kommer først på telefonen om morgenen.
 * Samme standard som quietUntil i dispatch-push/pushRules.js.
 */
export const QUIET_HOURS_DEFAULT = Object.freeze({ enabled: true, start: 22, end: 7 });

function normalizeQuietHours(raw) {
  const q = raw && typeof raw === 'object' ? raw : {};
  const hour = (v, fallback) => (Number.isInteger(v) && v >= 0 && v <= 23 ? v : fallback);
  return {
    enabled: typeof q.enabled === 'boolean' ? q.enabled : QUIET_HOURS_DEFAULT.enabled,
    start: hour(q.start, QUIET_HOURS_DEFAULT.start),
    end: hour(q.end, QUIET_HOURS_DEFAULT.end),
  };
}

const DEFAULT_PREFS = Object.freeze({
  pushLevel: 'all',
  reactivationOpenMatches: 'weekly',
  push: {
    kampe: true,
    opdagelse: true,
    resultat: true,
    liga: true,
    chat: true,
    invitation: true,
    system: true,
  },
  // Mail om nye makkere/kampe er slaaet TIL som standard.
  //
  // Den var fra, og knappen ligger inde i klokke-menuen. Resultat: 1 bruger ud
  // af 98 havde fundet den. Det er samme fejl som med selve makker-beskeden -
  // en indstilling, ingen finder, virker som om funktionen ikke findes.
  //
  // Forudsaetningen for at turde det er paa plads: frameldingen virker med ét
  // klik direkte fra mailen, uden login, og der sendes hoejst én mail per
  // person per uge.
  // Mail om ens EGNE kampe er til for alle (ejeren 22. dec. 2026): kun 4 af 155
  // brugere har push, så uden mail ser opretteren aldrig, at nogen er med.
  email: {
    kampe: true,
    opdagelse: true,
  },
});

export function normalizeNotificationPrefs(raw) {
  const base = {
    pushLevel: 'all',
    reactivationOpenMatches: DEFAULT_PREFS.reactivationOpenMatches,
    push: { ...DEFAULT_PREFS.push },
    email: { ...DEFAULT_PREFS.email },
    quietHours: normalizeQuietHours(null),
  };
  if (!raw || typeof raw !== 'object') return base;
  base.quietHours = normalizeQuietHours(raw.quietHours);
  if (typeof raw.pushLevel === 'string' && VALID_PUSH_LEVELS.has(raw.pushLevel)) {
    base.pushLevel = raw.pushLevel;
  }
  if (
    typeof raw.reactivationOpenMatches === 'string'
    && VALID_REACTIVATION_OPEN_MATCHES.has(raw.reactivationOpenMatches)
  ) {
    base.reactivationOpenMatches = raw.reactivationOpenMatches;
  }
  const push = raw.push && typeof raw.push === 'object' ? raw.push : {};
  for (const ch of NOTIFICATION_PUSH_CHANNELS) {
    if (typeof push[ch.id] === 'boolean') {
      base.push[ch.id] = push[ch.id];
    }
  }
  const email = raw.email && typeof raw.email === 'object' ? raw.email : {};
  for (const ch of NOTIFICATION_EMAIL_CHANNELS) {
    if (typeof email[ch.id] === 'boolean') {
      base.email[ch.id] = email[ch.id];
    }
  }
  return base;
}

/** Alle kontakterne slået til. */
export const allPush = () => ({ ...DEFAULT_PREFS.push });

/**
 * Det, man har valgt på telefonen: alt, kun det vigtige, eller hver slags for sig.
 * @param {{ pushLevel: string, push: Record<string, boolean> }} prefs
 * @param {readonly { id: string }[]} kinds de kontakter, man kan se
 * @returns {'all' | 'important' | 'own'}
 */
export function pushChoice(prefs, kinds) {
  if (kinds.some(({ id }) => prefs.push[id] === false)) return 'own';
  return prefs.pushLevel === 'important' ? 'important' : 'all';
}

export function pushChoiceLabel(prefs, kinds) {
  const choice = pushChoice(prefs, kinds);
  if (choice === 'all') return 'Alt';
  if (choice === 'important') return 'Kun det vigtige';
  return `${kinds.filter(({ id }) => prefs.push[id] !== false).length} af ${kinds.length} slags`;
}

/** @param {{ enabled: boolean, start: number, end: number }} quiet */
export const quietHoursLabel = (quiet) => (quiet.enabled ? `Kl. ${quiet.start}–${quiet.end}` : 'Fra');
