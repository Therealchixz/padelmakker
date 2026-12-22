/**
 * Åbner "Hvornår vil du spille?" (QuickMatchModal) fra hvor som helst i appen.
 * Vinduet ligger ét sted, i DashboardPage, så alle "Opret kamp"-knapper giver det samme.
 */

export const QUICK_MATCH_OPEN_EVENT = 'pm-open-quick-match';
/** Sendes, når en kamp er oprettet, så Kampe kan hente sin liste igen. */
export const QUICK_MATCH_CREATED_EVENT = 'pm-quick-match-created';

export function openQuickMatch() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(QUICK_MATCH_OPEN_EVENT));
}

export function announceQuickMatchCreated(matchId) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(QUICK_MATCH_CREATED_EVENT, { detail: { matchId } }));
}

/** Adressen til hele formularen, med den dag og tid man allerede har valgt. */
export function fullMatchFormPath({ day, start } = {}) {
  const params = new URLSearchParams({ create: '1' });
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) params.set('dato', day);
  if (/^\d{2}:\d{2}$/.test(String(start || ''))) params.set('tid', start);
  return `/dashboard/kampe?${params.toString()}`;
}
