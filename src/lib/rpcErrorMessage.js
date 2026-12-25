import { mapUserFacingError } from './userFacingErrors.js';

/** Brugervenlig fejl fra Supabase RPC (inkl. RAISE EXCEPTION fra Postgres). */
export function rpcErrorMessage(error, fallback = 'Resultatet blev ikke gemt. Prøv igen.') {
  if (!error) return fallback;
  const msg = String(error.message || error).trim();
  if (/could not find the function|function .* does not exist|schema cache/i.test(msg)) {
    console.warn('rpc:', msg);
    return 'Det virker ikke lige nu. Prøv igen om lidt.';
  }
  return mapUserFacingError(msg, fallback);
}
