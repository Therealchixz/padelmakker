import { supabase } from './supabase';

/**
 * Min plads på ranglisten "Alle tider": én mere end antallet af spillere med kampe og højere ELO.
 * Ranglisten og Profil bruger den samme, så de altid siger det samme tal.
 *
 * @param {{ score: number, region?: string, americano?: boolean }} opts `region` tom = hele landet.
 * @returns {Promise<number>}
 */
export async function fetchMyRank({ score, region = '', americano = false }) {
  let query = supabase
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .gt(americano ? 'americano_played' : 'games_played', 0)
    .gt(americano ? 'americano_elo_rating' : 'elo_rating', score);
  if (region) query = query.eq('area', region);
  const { count, error } = await query;
  if (error) throw error;
  return (count ?? 0) + 1;
}
