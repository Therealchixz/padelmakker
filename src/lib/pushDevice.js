/**
 * Hvem hører beskederne på denne telefon til? En telefon har kun én tilmelding, men flere kan logge
 * ind på den. Uden det her fik den første ved med at få sine beskeder dér, efter at have logget ud.
 *
 * Gemt på telefonen: bruger-id = slået til, "ud:<id>" = logget ud (slås til igen, når den samme
 * logger ind), "fra" = ikke slået til, og ingenting = en telefon fra før 25. dec. 2026.
 */
const KEY = 'pm-push-on';
const OFF = 'fra';
const OUT = 'ud:';

export function readPushOwner() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

function write(value) {
  try { localStorage.setItem(KEY, value); } catch { /* fuldt lager */ }
}
export const markPushOn = (userId) => write(String(userId));
export const markPushOff = () => write(OFF);
export const markPushLoggedOut = (userId) => write(OUT + String(userId));

/** Er den slået til for netop denne bruger? En gammel telefon får lov at svare selv. */
export function isPushOwner(owner, userId) {
  return owner == null || (Boolean(userId) && owner === String(userId));
}

/**
 * Hvad skal der ske, når en bruger åbner appen?
 *   save    = slået til af samme bruger: gem tilmeldingen igen, hvis telefonen har skiftet den
 *   check   = gammel telefon: se i databasen, om den er brugerens
 *   release = en anden er slået til her og loggede aldrig ud: stop deres beskeder
 *   none    = ikke slået til
 * @returns {'save' | 'check' | 'release' | 'none'}
 */
export function pushSyncPlan(owner, userId) {
  if (owner == null) return 'check';
  if (owner === OFF) return 'none';
  if (owner === String(userId) || owner === OUT + String(userId)) return 'save';
  return owner.startsWith(OUT) ? 'none' : 'release';
}
