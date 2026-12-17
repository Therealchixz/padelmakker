-- =============================================================================
-- Slet min konto (selvbetjening) — ejeren 16. dec. 2026 ("Lav dem alle", punkt 14)
-- =============================================================================
-- Før kunne man kun "Anmode om sletning" via mail, og en admin slettede med
-- admin_delete_user. Nu kan man selv slette sin konto under Rediger profil.
--
-- Sikkerhed:
--  * Kun den indloggede bruger kan slette sin EGEN konto (auth.uid()); der tages
--    ikke imod et bruger-id udefra.
--  * Brugeren skal skrive "SLET" for at bekræfte.
--  * Admin-konti kan ikke slettes her.
--  * Alt sker i én transaktion: fejler noget, slettes intet.
--
-- Oprydningen er den samme som admin_delete_user (som har slettet konti i
-- produktion siden 2. okt. 2026) plus de få gamle tabeller (bookings,
-- court_slots, matches.started_by), som ellers kunne blokere.
--
-- GDPR: arkivet får kun "en konto blev slettet, hvornår og hvorfor" (ingen
-- persondata), som ved admin-sletning.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.delete_my_account(p_confirm text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
SET row_security = off
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_mids uuid[];
  v_deleted_matches integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'Ikke logget ind');
  END IF;
  IF upper(btrim(COALESCE(p_confirm, ''))) <> 'SLET' THEN
    RETURN jsonb_build_object('error', 'Skriv SLET for at bekræfte');
  END IF;
  SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = v_uid;
  IF COALESCE(v_role, '') = 'admin' THEN
    RETURN jsonb_build_object('error', 'Admin-konti kan ikke slettes her');
  END IF;

  IF to_regclass('public.league_matches') IS NOT NULL THEN
    EXECUTE 'UPDATE public.league_matches SET reported_by = NULL WHERE reported_by = $1' USING v_uid;
  END IF;
  IF to_regclass('public.matches') IS NOT NULL AND to_regclass('public.match_players') IS NOT NULL THEN
    EXECUTE $SQL$ SELECT array_agg(DISTINCT m)::uuid[] FROM (SELECT id AS m FROM public.matches WHERE creator_id = $1 UNION SELECT match_id AS m FROM public.match_players WHERE user_id = $1 AND match_id IS NOT NULL) s $SQL$ INTO v_mids USING v_uid;
  END IF;
  IF v_mids IS NOT NULL AND cardinality(v_mids) > 0 THEN
    IF to_regclass('public.match_results') IS NOT NULL THEN EXECUTE 'DELETE FROM public.match_results WHERE match_id = ANY ($1)' USING v_mids; END IF;
    EXECUTE 'DELETE FROM public.match_players WHERE match_id = ANY ($1)' USING v_mids;
    EXECUTE 'DELETE FROM public.matches WHERE id = ANY ($1)' USING v_mids;
    v_deleted_matches := cardinality(v_mids);
  END IF;
  IF to_regclass('public.matches') IS NOT NULL THEN EXECUTE 'UPDATE public.matches SET started_by = NULL WHERE started_by = $1' USING v_uid; END IF;
  IF to_regclass('public.elo_history') IS NOT NULL THEN EXECUTE 'DELETE FROM public.elo_history WHERE user_id = $1' USING v_uid; END IF;
  IF to_regclass('public.notifications') IS NOT NULL THEN EXECUTE 'DELETE FROM public.notifications WHERE user_id = $1' USING v_uid; END IF;
  IF to_regclass('public.messages') IS NOT NULL THEN EXECUTE 'DELETE FROM public.messages WHERE sender_id = $1 OR receiver_id = $1' USING v_uid; END IF;
  IF to_regclass('public.user_blocks') IS NOT NULL THEN EXECUTE 'DELETE FROM public.user_blocks WHERE blocker_id = $1 OR blocked_id = $1' USING v_uid; END IF;
  IF to_regclass('public.user_reports') IS NOT NULL THEN EXECUTE 'DELETE FROM public.user_reports WHERE reporter_id = $1 OR reported_id = $1 OR resolved_by = $1' USING v_uid; END IF;
  IF to_regclass('public.push_subscriptions') IS NOT NULL THEN EXECUTE 'DELETE FROM public.push_subscriptions WHERE user_id = $1' USING v_uid; END IF;
  IF to_regclass('public.americano_tournaments') IS NOT NULL THEN EXECUTE 'DELETE FROM public.americano_tournaments WHERE creator_id = $1' USING v_uid; END IF;
  IF to_regclass('public.americano_participants') IS NOT NULL THEN EXECUTE 'DELETE FROM public.americano_participants WHERE user_id = $1' USING v_uid; END IF;
  IF to_regclass('public.league_participants') IS NOT NULL THEN EXECUTE 'DELETE FROM public.league_participants WHERE user_id = $1' USING v_uid; END IF;
  IF to_regclass('public.leagues') IS NOT NULL THEN EXECUTE 'UPDATE public.leagues SET created_by = NULL WHERE created_by = $1' USING v_uid; END IF;
  IF to_regclass('public.bookings') IS NOT NULL THEN EXECUTE 'DELETE FROM public.bookings WHERE user_id = $1' USING v_uid; END IF;
  IF to_regclass('public.court_slots') IS NOT NULL THEN EXECUTE 'UPDATE public.court_slots SET booked_by = NULL WHERE booked_by = $1' USING v_uid; END IF;

  -- GDPR: kun hvornår og hvorfor (ingen persondata).
  INSERT INTO public.deleted_players_archive (deleted_by, reason) VALUES (NULL, 'self_delete');

  DELETE FROM public.profiles WHERE id = v_uid;
  DELETE FROM auth.users WHERE id = v_uid;

  RETURN jsonb_build_object('success', true, 'deleted_matches', v_deleted_matches);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account(text) TO authenticated;

-- -----------------------------------------------------------------------------
-- Billeder: appen sletter dit profilbillede og dine kampbilleder i lageret, før
-- kontoen slettes. Det kræver, at man må se og slette filerne i sin EGEN mappe
-- (<bruger-id>/...). Kampbilleder måtte allerede slettes; profilbilleder ikke.
-- Kun ens egen mappe — ingen kan se eller slette andres filer.
-- Beskyttet, så migrationen ikke fejler, hvis lageret mangler (fx en tom
-- testdatabase) eller rettighederne ikke rækker.
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NULL THEN
    RETURN;
  END IF;
  BEGIN
    EXECUTE 'DROP POLICY IF EXISTS "users_delete_own_avatar" ON storage.objects';
    EXECUTE $p$CREATE POLICY "users_delete_own_avatar" ON storage.objects
      FOR DELETE TO authenticated
      USING (bucket_id = 'avatars' AND (auth.uid())::text = (storage.foldername(name))[1])$p$;
    EXECUTE 'DROP POLICY IF EXISTS "users_list_own_files" ON storage.objects';
    EXECUTE $p$CREATE POLICY "users_list_own_files" ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id IN ('avatars', 'match-photos') AND (auth.uid())::text = (storage.foldername(name))[1])$p$;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'Storage-politikker blev ikke oprettet: %', SQLERRM;
  END;
END $$;
