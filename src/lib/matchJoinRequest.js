/**
 * Når man skal spørge om en plads i en 2v2-kamp: en lukket kamp ("Jeg godkender"), eller en fuld
 * kamp med venteliste. Hvad kan man gøre lige nu, og hvad skal der stå?
 */

/** En besvaret anmodning, der blev godkendt, er brugt: er man ikke med længere, må man spørge igen. */
function openRequestStatus(request) {
  const status = String(request?.status || '');
  return status === 'pending' || status === 'rejected' ? status : '';
}

/**
 * @param {{ isClosed?: boolean, isFull?: boolean, joined?: boolean, isCreator?: boolean,
 *   status?: string | null, request?: { status?: string } | null }} args
 * @returns {{ kind: 'none' | 'ask' | 'waiting' | 'declined', label: string, note: string }}
 */
export function matchJoinRequestView({ isClosed = false, isFull = false, joined = false, isCreator = false, status = null, request = null }) {
  const none = { kind: 'none', label: '', note: '' };
  if (joined || isCreator || (status !== 'open' && status !== 'full')) return none;
  if (!isClosed && !isFull) return none;
  const asked = openRequestStatus(request);
  if (asked === 'rejected') {
    return { kind: 'declined', label: '', note: 'Du fik ikke en plads i den her kamp. Find en anden under Kampe.' };
  }
  if (asked === 'pending') {
    if (isFull) {
      return {
        kind: 'waiting',
        label: 'Forlad venteliste',
        note: isClosed
          ? 'Du står på ventelisten. Opretteren kan give dig plads, hvis nogen melder fra.'
          : 'Du står på ventelisten og får besked, hvis der bliver en plads ledig.',
      };
    }
    return { kind: 'waiting', label: 'Fortryd din anmodning', note: 'Du har bedt om en plads. Du får besked, når opretteren har svaret.' };
  }
  if (isFull) {
    return { kind: 'ask', label: 'Skriv på venteliste', note: 'Kampen er fuld. På ventelisten får du besked, hvis der bliver en plads ledig.' };
  }
  return { kind: 'ask', label: 'Bed om plads', note: 'Opretteren vælger selv, hvem der er med.' };
}
