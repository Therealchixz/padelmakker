/**
 * iOS-specifik hjælper.
 *
 * Web Push virker KUN i en installeret PWA på iOS 16.4+ — ikke i en almindelig
 * Safari-fane. Det betyder at `isPushSupported()` returnerer false på iPhone i
 * browseren, så push-banneret skjules helt, og brugeren får ingen forklaring.
 *
 * Disse helpers afgør om vi skal vise en "Føj til hjemmeskærm"-besked, så
 * iPhone-brugere forstår hvad de skal gøre for at kunne slå notifikationer til.
 */

/**
 * Sådan kommer appen på hjemmeskærmen. Ét sted, så vejledningen er ens overalt.
 * Fra iOS 26 ligger Del-knappen bag de tre prikker i Safaris standardvisning.
 */
export const IOS_HOME_SCREEN_STEPS = 'Tryk på Del i Safari (på nyere iPhones ligger den under de tre prikker •••), og vælg "Føj til hjemmeskærm".';

/** Er enheden en iPhone/iPad/iPod? (iPadOS 13+ udgiver sig som Mac → tjek touch). */
export function isIosDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  // iPadOS rapporterer "MacIntel" men har touch-skærm
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
}

/** Kører appen som installeret PWA (lagt på hjemmeskærmen / standalone)? */
export function isInStandalone() {
  if (typeof window === 'undefined') return false;
  if (window.navigator && window.navigator.standalone === true) return true;
  try {
    return Boolean(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  } catch {
    return false;
  }
}

/** iPhone i Safari: appen skal først ligge på hjemmeskærmen, før den kan sende notifikationer. */
export function shouldExplainIosPushRequiresHomeScreen() {
  return isIosDevice() && !isInStandalone();
}
