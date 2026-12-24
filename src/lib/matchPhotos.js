/**
 * Billeder fra en spillet 2v2-kamp.
 *
 * Lageret "match-photos" er lukket: databasen giver kun rækker og links til kampens spillere,
 * opretteren og admin (supabase/sql/kampbilleder_private.sql). Et link virker i en time.
 */
import { supabase } from './supabase';
import { IMAGE_TYPES, imageToJpegFile, loadImageFromFile } from './imageFile.js';
import { createLinkCache } from './linkCache.js';

const BUCKET = 'match-photos';
const FIELDS = 'id, match_id, user_id, storage_path, created_at';

/** Skarpt på en telefon i fuld bredde, og omkring en tiendedel af det, et mobilfoto fylder. */
const PHOTO_MAX_PX = 1600;
const LINK_SECONDS = 60 * 60;

/** Så mange billeder kan hver spiller lægge op fra én kamp. */
export const MAX_PHOTOS_PER_PLAYER = 10;

const links = createLinkCache(LINK_SECONDS * 1000);

/** Sætter et link på hvert billede. Findes filen ikke længere, udelades billedet. */
async function withLinks(rows) {
  const missing = rows.map((r) => r.storage_path).filter((path) => !links.get(path));
  if (missing.length) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(missing, LINK_SECONDS);
    if (error) throw error;
    for (const item of data || []) {
      if (item?.path && item.signedUrl && !item.error) links.set(item.path, item.signedUrl);
    }
  }
  return rows
    .map((row) => ({ ...row, url: links.get(row.storage_path) }))
    .filter((row) => row.url);
}

/** Alle billeder fra en kamp, de nyeste først. `fresh` henter nye links (fx når et er udløbet). */
export async function fetchMatchPhotos(matchId, { fresh = false } = {}) {
  if (!matchId) return [];
  const { data, error } = await supabase
    .from('match_photos')
    .select(FIELDS)
    .eq('match_id', matchId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  const rows = data || [];
  if (!rows.length) return [];
  if (fresh) rows.forEach((row) => links.drop(row.storage_path));
  return withLinks(rows);
}

/**
 * Tegner altid billedet om, før det sendes. Et mobilfoto kan have stedet, det er taget, gemt i
 * filen, og det må de andre spillere ikke få med. Kan det ikke tegnes om, sendes det derfor ikke.
 */
async function toPhotoFile(file) {
  if (!IMAGE_TYPES.includes(file?.type)) throw new Error('Billedet skal være et almindeligt foto (JPG, PNG eller WebP).');
  const img = await loadImageFromFile(file).catch(() => null);
  const photo = img && (await imageToJpegFile(img, { maxPx: PHOTO_MAX_PX, quality: 0.82, name: 'kampbillede.jpg' }));
  if (!photo) throw new Error('Billedet kunne ikke læses. Prøv med et andet.');
  return photo;
}

/** Lægger ét billede op og giver rækken tilbage, klar til at blive vist. */
export async function uploadMatchPhoto(matchId, userId, file) {
  const photo = await toPhotoFile(file);
  const path = `${userId}/${matchId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, photo, { contentType: photo.type });
  if (upErr) throw upErr;

  const { data: row, error: insErr } = await supabase
    .from('match_photos')
    .insert({ match_id: matchId, user_id: userId, storage_path: path })
    .select(FIELDS)
    .single();
  if (insErr) {
    // Filen må ikke blive liggende uden en kamp.
    await supabase.storage.from(BUCKET).remove([path]).catch(() => {});
    throw insErr;
  }
  const [ready] = await withLinks([row]).catch(() => []);
  return ready || null;
}

/**
 * Sletter et billede (ens eget, eller admin). Filen først: databasen lader os kun røre filen,
 * så længe rækken findes.
 */
export async function deleteMatchPhoto(photo) {
  if (!photo?.id) return;
  const { error: fileErr } = await supabase.storage.from(BUCKET).remove([photo.storage_path]);
  if (fileErr) throw fileErr;
  links.drop(photo.storage_path);
  const { error } = await supabase.from('match_photos').delete().eq('id', photo.id);
  if (error) throw error;
}

async function filePaths(query) {
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map((row) => row.storage_path);
}

/** Alle filer fra én kamp. Bruges, før admin sletter kampen. */
export async function listMatchPhotoFiles(matchId) {
  if (!matchId) return [];
  return filePaths(supabase.from('match_photos').select('storage_path').eq('match_id', matchId));
}

/**
 * Alle filer, der forsvinder sammen med en spiller: spillerens egne og dem fra kampe, der slettes
 * med (spillerens egne kampe, der ikke er spillet, og kampe i gang). Spillede kampe bliver stående,
 * så medspillernes billeder derfra må ikke røres. Bruges, før admin sletter spilleren.
 */
export async function listPlayerPhotoFiles(userId) {
  if (!userId) return [];
  const table = () => supabase.from('match_photos');
  const paths = await Promise.all([
    filePaths(table().select('storage_path').eq('user_id', userId)),
    filePaths(table().select('storage_path, matches!inner(creator_id, status)').eq('matches.creator_id', userId).neq('matches.status', 'completed')),
    filePaths(table().select('storage_path, matches!inner(status, match_players!inner(user_id))').eq('matches.match_players.user_id', userId).not('matches.status', 'in', '(completed,open,full)')),
  ]);
  return [...new Set(paths.flat())];
}

/** Fjerner filerne fra lageret. Rækkerne forsvinder af sig selv sammen med kampen eller spilleren. */
export async function removeMatchPhotoFiles(paths) {
  if (!paths?.length) return;
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) throw error;
}
