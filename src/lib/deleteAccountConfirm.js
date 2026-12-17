/** Slet konto: det ord, man skal skrive for at bekræfte (samme ord tjekkes i databasen). */
export const DELETE_CONFIRM_WORD = 'SLET';

/** Har brugeren skrevet bekræftelsesordet (store/små bogstaver og mellemrum er lige meget)? */
export function isDeleteConfirmed(text) {
  return String(text || '').trim().toUpperCase() === DELETE_CONFIRM_WORD;
}
