-- =============================================================================
-- Fejlrettelser i databasen (ejeren 22. dec. 2026, punkt 6 og 11)
-- =============================================================================
--  6. 42 af 155 profiler havde gamle omraadenavne ("Region Nordjylland",
--     "København"). Ranglisten, Find makker og "mangler spiller" sammenligner
--     direkte, saa Nordjylland talte 8 spillere i stedet for 22.
-- 11. admin_delete_user afviste brugere uden e-mail ("Bruger findes ikke").
--
-- Desuden: profiler fik "København" og niveau 5,0 fra databasens standardvaerdier,
-- foer brugeren selv havde valgt. Alle 8 "København"-profiler er saadanne
-- halvfaerdige profiler (ingen by, ingen foedselsaar).
-- =============================================================================

-- Halvfaerdige profiler: hverken omraade eller elite-niveau er deres eget valg.
UPDATE public.profiles
SET area = NULL,
    level = CASE WHEN level = 5.0 THEN 3.0 ELSE level END
WHERE area = 'København' AND city IS NULL AND birth_year IS NULL;

ALTER TABLE public.profiles ALTER COLUMN area DROP DEFAULT;
ALTER TABLE public.profiles ALTER COLUMN level SET DEFAULT 3.0;

UPDATE public.profiles
SET area = public.canonical_app_region(area)
WHERE coalesce(btrim(area), '') <> ''
  AND area IS DISTINCT FROM public.canonical_app_region(area);

UPDATE public.profiles
SET makker_search_prefs = jsonb_set(makker_search_prefs, '{region}',
      to_jsonb(public.canonical_app_region(makker_search_prefs ->> 'region')))
WHERE coalesce(makker_search_prefs ->> 'region', '') <> ''
  AND makker_search_prefs ->> 'region' IS DISTINCT FROM public.canonical_app_region(makker_search_prefs ->> 'region');

UPDATE public.profiles
SET match_search_prefs = jsonb_set(match_search_prefs, '{region}',
      to_jsonb(public.canonical_app_region(match_search_prefs ->> 'region')))
WHERE coalesce(match_search_prefs ->> 'region', '') <> ''
  AND match_search_prefs ->> 'region' IS DISTINCT FROM public.canonical_app_region(match_search_prefs ->> 'region');

-- Saa de gamle navne ikke kan komme ind igen (fx fra en gammel app-version).
CREATE OR REPLACE FUNCTION public.profiles_canonical_area()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF coalesce(btrim(NEW.area), '') <> '' THEN
    NEW.area := public.canonical_app_region(NEW.area);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.profiles_canonical_area() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_canonical_area ON public.profiles;
CREATE TRIGGER trg_profiles_canonical_area
  BEFORE INSERT OR UPDATE OF area ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_canonical_area();

-- Et bekraeftet resultat har allerede flyttet ELO og maa ikke kunne slettes af den,
-- der tastede det. Foer bekraeftelsen kan alle paa kampen stadig afvise det.
DROP POLICY IF EXISTS "Deltagere kan afvise ubekraeftede resultater" ON public.match_results;
CREATE POLICY "Deltagere kan afvise ubekraeftede resultater" ON public.match_results
  FOR DELETE TO authenticated
  USING (
    public.is_admin()
    OR (
      confirmed IS NOT TRUE
      AND EXISTS (
        SELECT 1 FROM public.match_players mp
        WHERE mp.match_id = match_results.match_id
          AND mp.user_id = (SELECT auth.uid())
      )
    )
  );

-- Slet bruger: virker nu ogsaa for brugere uden e-mail.
CREATE OR REPLACE FUNCTION public.admin_delete_user(p_user_id uuid, p_pin text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_actor_id uuid;
  v_target_role text;
  v_mids uuid[];
  v_deleted_matches integer := 0;
  v_pin_check jsonb;
  v_pin_ok boolean := false;
  v_pin_reason text;
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL THEN
    RETURN jsonb_build_object('error', 'Ikke logget ind');
  END IF;
  IF NOT public.has_admin_role() THEN
    RETURN jsonb_build_object('error', 'Kun admin kan slette spillere');
  END IF;
  v_pin_check := public.admin_verify_pin(p_pin, 5);
  v_pin_ok := COALESCE((v_pin_check->>'ok')::boolean, false);
  IF NOT v_pin_ok THEN
    v_pin_reason := COALESCE(v_pin_check->>'reason', 'invalid');
    IF v_pin_reason = 'locked' THEN
      RETURN jsonb_build_object('error', 'For mange forkerte kodeforsøg. Prøv igen senere.', 'reason', 'locked', 'locked_until', v_pin_check->>'locked_until');
    END IF;
    RETURN jsonb_build_object('error', 'Forkert eller manglende admin-kode');
  END IF;
  IF p_user_id IS NULL THEN RETURN jsonb_build_object('error', 'Mangler user_id'); END IF;
  IF p_user_id = v_actor_id THEN RETURN jsonb_build_object('error', 'Du kan ikke slette din egen admin-konto'); END IF;
  -- Spoerg efter selve brugeren, ikke e-mailen: brugere oprettet med telefon har
  -- ingen bekraeftet e-mail og kunne derfor ikke slettes.
  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id) THEN
    RETURN jsonb_build_object('error', 'Brugeren findes ikke');
  END IF;
  SELECT p.role INTO v_target_role FROM public.profiles p WHERE p.id = p_user_id;
  IF COALESCE(v_target_role, '') = 'admin' THEN RETURN jsonb_build_object('error', 'Admin-konti kan ikke slettes via denne handling'); END IF;
  IF to_regclass('public.league_matches') IS NOT NULL THEN
    EXECUTE 'UPDATE public.league_matches SET reported_by = NULL WHERE reported_by = $1' USING p_user_id;
  END IF;
  IF to_regclass('public.matches') IS NOT NULL AND to_regclass('public.match_players') IS NOT NULL THEN
    EXECUTE $SQL$ SELECT array_agg(DISTINCT m)::uuid[] FROM (SELECT id AS m FROM public.matches WHERE creator_id = $1 UNION SELECT match_id AS m FROM public.match_players WHERE user_id = $1 AND match_id IS NOT NULL) s $SQL$ INTO v_mids USING p_user_id;
  END IF;
  IF v_mids IS NOT NULL AND cardinality(v_mids) > 0 THEN
    IF to_regclass('public.match_results') IS NOT NULL THEN EXECUTE 'DELETE FROM public.match_results WHERE match_id = ANY ($1)' USING v_mids; END IF;
    EXECUTE 'DELETE FROM public.match_players WHERE match_id = ANY ($1)' USING v_mids;
    EXECUTE 'DELETE FROM public.matches WHERE id = ANY ($1)' USING v_mids;
    v_deleted_matches := cardinality(v_mids);
  END IF;
  IF to_regclass('public.elo_history') IS NOT NULL THEN EXECUTE 'DELETE FROM public.elo_history WHERE user_id = $1' USING p_user_id; END IF;
  IF to_regclass('public.notifications') IS NOT NULL THEN EXECUTE 'DELETE FROM public.notifications WHERE user_id = $1' USING p_user_id; END IF;
  IF to_regclass('public.messages') IS NOT NULL THEN EXECUTE 'DELETE FROM public.messages WHERE sender_id = $1 OR receiver_id = $1' USING p_user_id; END IF;
  IF to_regclass('public.user_blocks') IS NOT NULL THEN EXECUTE 'DELETE FROM public.user_blocks WHERE blocker_id = $1 OR blocked_id = $1' USING p_user_id; END IF;
  IF to_regclass('public.user_reports') IS NOT NULL THEN EXECUTE 'DELETE FROM public.user_reports WHERE reporter_id = $1 OR reported_id = $1 OR resolved_by = $1' USING p_user_id; END IF;
  IF to_regclass('public.push_subscriptions') IS NOT NULL THEN EXECUTE 'DELETE FROM public.push_subscriptions WHERE user_id = $1' USING p_user_id; END IF;
  IF to_regclass('public.americano_tournaments') IS NOT NULL THEN EXECUTE 'DELETE FROM public.americano_tournaments WHERE creator_id = $1' USING p_user_id; END IF;
  IF to_regclass('public.americano_participants') IS NOT NULL THEN EXECUTE 'DELETE FROM public.americano_participants WHERE user_id = $1' USING p_user_id; END IF;
  IF to_regclass('public.league_participants') IS NOT NULL THEN EXECUTE 'DELETE FROM public.league_participants WHERE user_id = $1' USING p_user_id; END IF;
  IF to_regclass('public.leagues') IS NOT NULL THEN EXECUTE 'UPDATE public.leagues SET created_by = NULL WHERE created_by = $1' USING p_user_id; END IF;
  -- Log før profilen slettes (fremmednøglen sætter target_user_id til NULL bagefter).
  -- GDPR: ingen mail, navn eller bruger-id i loggen — kun at en sletning skete.
  PERFORM public._admin_audit_log(
    'delete_user',
    p_user_id,
    jsonb_build_object('deleted_matches', v_deleted_matches)
  );
  DELETE FROM public.profiles WHERE id = p_user_id;
  DELETE FROM auth.users WHERE id = p_user_id;
  RETURN jsonb_build_object('success', true, 'deleted_matches', v_deleted_matches);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_delete_user(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(uuid, text) TO authenticated;
