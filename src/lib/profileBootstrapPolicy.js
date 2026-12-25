/**
 * Pure policy for profile bootstrap — no I/O.
 * Only a confirmed missing row may trigger create/upsert.
 * @param {'ok' | 'missing' | 'error' | 'timeout' | string} status
 * @returns {boolean}
 */
export function shouldCreateProfileOnFetchStatus(status) {
  return status === 'missing';
}

/**
 * To profiler kan ikke have samme e-mail. Havde man oprettet sig med telefonnummer og prøvede Google
 * bagefter (eller omvendt), blev der slet ingen profil, og man kom aldrig ind: seks rigtige spillere
 * sad fast på "Kunne ikke hente din profil" (gennemgang 25. dec. 2026). Nu får profilen en pladsholder.
 *
 * @param {(email: string) => PromiseLike<{ data: any, error: { code?: string, message?: string } | null }>} insert
 */
export async function insertWithFreeEmail(insert, email, userId) {
  const placeholder = `user+${userId}@local.invalid`;
  const first = await insert(email || placeholder);
  if (first.error?.code !== '23505' || !email) return { ...first, emailTaken: false };
  return { ...(await insert(placeholder)), emailTaken: true };
}
