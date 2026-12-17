/**
 * Slet min konto (selvbetjening, ejeren 16. dec. 2026).
 *
 * 1. Dine billeder i lageret slettes (profilbillede og kampbilleder i din egen mappe).
 * 2. Databasen sletter kontoen og dine data i én transaktion (delete_my_account).
 *    Fejler noget dér, slettes intet.
 */
import { supabase } from './supabase';
import { DELETE_CONFIRM_WORD } from './deleteAccountConfirm.js';

export { DELETE_CONFIRM_WORD, isDeleteConfirmed } from './deleteAccountConfirm.js';

async function removeMyFiles(userId) {
  for (const bucket of ['avatars', 'match-photos']) {
    try {
      const { data, error } = await supabase.storage.from(bucket).list(String(userId), { limit: 1000 });
      if (error) continue;
      const paths = (data || []).filter((f) => f?.name).map((f) => `${userId}/${f.name}`);
      if (paths.length) await supabase.storage.from(bucket).remove(paths);
    } catch {
      // Billederne er et bedste forsøg; selve kontoen slettes stadig.
    }
  }
}

export async function deleteMyAccount(userId) {
  if (!userId) throw new Error('Ikke logget ind');
  await removeMyFiles(userId);
  const { data, error } = await supabase.rpc('delete_my_account', { p_confirm: DELETE_CONFIRM_WORD });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'Kontoen kunne ikke slettes');
  return data;
}
