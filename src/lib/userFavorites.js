/**
 * Cloud-favoritter (user_favorites) med localStorage som cache/fallback.
 */

import { supabase } from './supabase.js';

function favoritesKeyForUser(userId) {
  return userId != null && String(userId).trim() !== ''
    ? `pm_favorites_${String(userId)}`
    : null;
}

export function readLocalFavoritesSet(userId) {
  const key = favoritesKeyForUser(userId);
  if (!key) return new Set();
  try {
    return new Set(JSON.parse(localStorage.getItem(key) || '[]').map(String));
  } catch {
    return new Set();
  }
}

export function writeLocalFavoritesSet(userId, set) {
  const key = favoritesKeyForUser(userId);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch {
    /* quota */
  }
}

/** Hent favoritter fra DB. */
export async function fetchCloudFavorites(userId) {
  if (!userId) return new Set();
  const { data, error } = await supabase
    .from('user_favorites')
    .select('favorite_id')
    .eq('user_id', userId);
  if (error) throw error;
  return new Set((data || []).map((r) => String(r.favorite_id)));
}

/** Er denne enheds gamle, lokale favoritter allerede lagt i skyen? */
function favoritesMigratedKey(userId) {
  return `pm_favorites_migrated_v1_${String(userId)}`;
}

function readFavoritesMigrated(userId) {
  try {
    return localStorage.getItem(favoritesMigratedKey(userId)) === '1';
  } catch {
    return false;
  }
}

function markFavoritesMigrated(userId) {
  try {
    localStorage.setItem(favoritesMigratedKey(userId), '1');
  } catch {
    /* privat browsing */
  }
}

/**
 * Hent favoritter. Skyen bestemmer.
 *
 * Kun første gang på en enhed lægges gamle, lokale favoritter op i skyen. Før skete det
 * hver gang, så en favorit, man havde fjernet på telefonen, kom tilbage fra computeren.
 */
export async function loadFavoritesForUser(userId) {
  const local = readLocalFavoritesSet(userId);
  if (!userId) return local;

  try {
    const cloud = await fetchCloudFavorites(userId);
    if (readFavoritesMigrated(userId)) {
      writeLocalFavoritesSet(userId, cloud);
      return cloud;
    }

    const merged = new Set([...cloud, ...local]);
    const missingInCloud = [...merged].filter((id) => !cloud.has(id));
    let migrated = true;
    if (missingInCloud.length > 0) {
      const rows = missingInCloud.map((favorite_id) => ({
        user_id: userId,
        favorite_id,
      }));
      const opts = { onConflict: 'user_id,favorite_id', ignoreDuplicates: true };
      let { error } = await supabase.from('user_favorites').upsert(rows, opts);
      // 23503: en af de gemte spillere har slettet sin konto. Tag dem enkeltvis, så resten kommer med.
      if (error?.code === '23503') {
        error = null;
        for (const row of rows) {
          const { error: rowError } = await supabase.from('user_favorites').upsert(row, opts);
          if (rowError?.code === '23503') merged.delete(row.favorite_id);
          else if (rowError) error = rowError;
        }
      }
      if (error) {
        migrated = false;
        console.warn('user_favorites migrate local→cloud:', error.message || error);
      }
    }

    if (migrated) markFavoritesMigrated(userId);
    writeLocalFavoritesSet(userId, merged);
    return merged;
  } catch (e) {
    console.warn('loadFavoritesForUser fallback local:', e?.message || e);
    return local;
  }
}

/** Gem (til = true) eller fjern (til = false) en favorit i skyen. */
export async function setFavoriteForUser(userId, favoriteId, isFavorite) {
  const id = String(favoriteId);
  if (!userId || !id || id === String(userId)) return;
  const { error } = isFavorite
    ? await supabase.from('user_favorites').upsert(
      { user_id: userId, favorite_id: id },
      { onConflict: 'user_id,favorite_id', ignoreDuplicates: true },
    )
    : await supabase
      .from('user_favorites')
      .delete()
      .eq('user_id', userId)
      .eq('favorite_id', id);
  if (error) throw error;
}
