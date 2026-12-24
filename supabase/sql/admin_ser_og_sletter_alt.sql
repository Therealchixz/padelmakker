-- Ejeren 24. dec. 2026: "Ja" til at rette tre fejl i admin og vise bedre tal.
--
--   1. "Slet" på en Americano/Mexicano, en anden har oprettet, gjorde ingenting og viste ingen fejl.
--      Reglen på tabellen lader kun opretteren slette.
--   2. En Americano/Mexicano i gang kunne ikke ses i admin.
--   3. Spillerne fik ikke besked, når admin slettede en kamp, turnering eller liga. Slettede admin
--      en 2v2-kamp inde fra kampen, blev beskeden skrevet, men forsvandt sammen med kampen
--      (notifications.match_id sletter med). Derfor står match_id tomt i beskeden her.
--
-- Tabellernes regler ændres ikke, så resten af appen viser det samme som før, også for en admin.
-- Alle funktioner kræver admin og en gyldig admin-kode. Migrationen ændrer ingen data.

-- --- 1. Fælles: skriv besked til dem, der var med --------------------------------
-- Kommer det an på dem nu (ikke spillet endnu), sendes også mail og besked til telefonen. Ellers
-- står det kun i appen. Returnerer de beskeder, admins app skal sende til telefonen.
CREATE OR REPLACE FUNCTION public._admin_deleted_notices(
  p_users uuid[], p_type text, p_title text, p_body text, p_entity_type text, p_entity_id uuid, p_urgent boolean
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
  WITH ny AS (
    INSERT INTO public.notifications (user_id, type, title, body, entity_type, entity_id, read, emailed_at)
    SELECT DISTINCT u, p_type, p_title, p_body, p_entity_type, p_entity_id, false,
           CASE WHEN p_urgent THEN NULL ELSE now() END
    FROM unnest(p_users) AS u
    WHERE u IS NOT NULL AND u <> auth.uid()
    RETURNING user_id
  )
  SELECT COALESCE(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'user_id', ny.user_id, 'type', p_type, 'title', p_title, 'body', p_body,
    'entity_type', p_entity_type, 'entity_id', p_entity_id
  ))) FILTER (WHERE p_urgent), '[]'::jsonb)
  FROM ny;
$$;

REVOKE ALL ON FUNCTION public._admin_deleted_notices(uuid[], text, text, text, text, uuid, boolean) FROM PUBLIC, anon, authenticated;

-- --- 2. Slet en 2v2-kamp -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_match(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_match record;
  v_players uuid[];
  v_notices jsonb := '[]'::jsonb;
BEGIN
  IF v_actor_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ikke logget ind');
  END IF;
  IF NOT COALESCE(public.is_user_admin_verified(v_actor_id), false)
     AND NOT COALESCE(public.is_admin(), false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Din admin-adgang er udløbet. Åbn Admin, og skriv koden igen.');
  END IF;
  IF p_match_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Mangler kamp-id');
  END IF;

  SELECT m.id, m.status, m.creator_id,
         public._match_when_text(m.date, m.time, m.court_name) AS when_text,
         coalesce(public.match_start_at(m.date, m.time) > now() - interval '12 hours', true) AS current
    INTO v_match
  FROM public.matches m WHERE m.id = p_match_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Kampen blev ikke fundet');
  END IF;

  SELECT array_agg(mp.user_id) INTO v_players FROM public.match_players mp WHERE mp.match_id = p_match_id;

  IF v_match.status = 'completed' THEN
    v_notices := public._admin_deleted_notices(v_players, 'match_cancelled', 'Kamp slettet',
      v_match.when_text || '. En admin har slettet kampen, så den tæller ikke længere med i jeres ELO.', NULL, NULL, false);
  ELSIF v_match.status <> 'cancelled' THEN
    v_notices := public._admin_deleted_notices(v_players, 'match_cancelled', 'Kamp aflyst ❌',
      v_match.when_text || CASE WHEN v_match.creator_id = v_actor_id THEN '. Opretteren har aflyst kampen.' ELSE '. En admin har slettet kampen.' END,
      NULL, NULL, v_match.current);
  END IF;

  DELETE FROM public.matches WHERE id = p_match_id;
  PERFORM public._admin_audit_log('delete_match', NULL, jsonb_build_object('match_id', p_match_id));
  RETURN jsonb_build_object('ok', true, 'notices', v_notices);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_match(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_match(uuid) TO authenticated;

-- --- 3. Slet en Americano/Mexicano ---------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_americano(p_tournament_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_t record;
  v_players uuid[];
  v_player uuid;
  v_notices jsonb;
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Din admin-adgang er udløbet. Åbn Admin, og skriv koden igen.');
  END IF;

  SELECT t.id, t.status,
         coalesce(nullif(btrim(t.name), ''), CASE t.format WHEN 'mexicano' THEN 'Mexicano' ELSE 'Americano' END) AS name,
         coalesce(public.match_start_at(t.tournament_date, t.time_slot) > now() - interval '12 hours', true) AS current
    INTO v_t
  FROM public.americano_tournaments t WHERE t.id = p_tournament_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Turneringen blev ikke fundet');
  END IF;

  SELECT array_agg(ap.user_id) FILTER (WHERE ap.user_id IS NOT NULL) INTO v_players
  FROM public.americano_participants ap WHERE ap.tournament_id = p_tournament_id;

  IF v_t.status = 'completed' THEN
    v_notices := public._admin_deleted_notices(v_players, 'americano_cancelled', 'Americano/Mexicano slettet',
      '"' || v_t.name || '" er slettet af en admin, så den tæller ikke længere med i jeres ELO.', 'americano', v_t.id, false);
  ELSE
    v_notices := public._admin_deleted_notices(v_players, 'americano_cancelled', 'Americano/Mexicano aflyst',
      '"' || v_t.name || '" er slettet af en admin.', 'americano', v_t.id, v_t.current);
  END IF;

  DELETE FROM public.americano_tournaments WHERE id = p_tournament_id;

  -- Turnerings-ELO regnes selv om (trigger på historikken). Antal kampe og sejre gør ikke.
  FOREACH v_player IN ARRAY COALESCE(v_players, '{}') LOOP
    PERFORM public.recalc_americano_profile_stats(v_player);
  END LOOP;

  PERFORM public._admin_audit_log('delete_americano', NULL, jsonb_build_object('tournament_id', p_tournament_id));
  RETURN jsonb_build_object('ok', true, 'notices', v_notices);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_americano(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_americano(uuid) TO authenticated;

-- --- 4. Slet en liga ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_league(p_league_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_l record;
  v_players uuid[];
  v_notices jsonb;
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Din admin-adgang er udløbet. Åbn Admin, og skriv koden igen.');
  END IF;

  SELECT l.id, l.status, coalesce(nullif(btrim(l.name), ''), 'Liga') AS name
    INTO v_l
  FROM public.leagues l WHERE l.id = p_league_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ligaen blev ikke fundet');
  END IF;

  SELECT array_agg(p) INTO v_players
  FROM public.league_teams t, LATERAL unnest(ARRAY[t.player1_id, t.player2_id]) AS p
  WHERE t.league_id = p_league_id;

  v_notices := public._admin_deleted_notices(v_players, 'league_cancelled',
    CASE WHEN v_l.status = 'completed' THEN 'Liga slettet' ELSE 'Liga aflyst' END,
    '"' || v_l.name || '" er slettet af en admin.', 'league', v_l.id, v_l.status <> 'completed');

  DELETE FROM public.leagues WHERE id = p_league_id;
  PERFORM public._admin_audit_log('delete_league', NULL, jsonb_build_object('league_id', p_league_id));
  RETURN jsonb_build_object('ok', true, 'notices', v_notices);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_league(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_league(uuid) TO authenticated;

-- --- 5. Se alle turneringer, også dem i gang ------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_americano()
RETURNS TABLE (
  id uuid, name text, status text, tournament_date date, points_per_match integer,
  created_at timestamptz, updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Kun admin' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT t.id, t.name::text, t.status::text, t.tournament_date::date, t.points_per_match::integer, t.created_at, t.updated_at
  FROM public.americano_tournaments t
  ORDER BY t.updated_at DESC NULLS LAST, t.created_at DESC
  LIMIT 300;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_americano() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_americano() TO authenticated;

-- --- 6. Hvem har spillet? Resten har "aldrig spillet" --------------------------
-- En færdig 2v2-kamp, en færdig turnering eller en ligakamp med resultat.
CREATE OR REPLACE FUNCTION public.admin_players_who_played()
RETURNS uuid[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Kun admin' USING ERRCODE = '42501';
  END IF;
  RETURN ARRAY(
    SELECT mp.user_id FROM public.match_players mp
    JOIN public.matches m ON m.id = mp.match_id
    WHERE m.status = 'completed' AND mp.user_id IS NOT NULL
    UNION
    SELECT ap.user_id FROM public.americano_participants ap
    JOIN public.americano_tournaments t ON t.id = ap.tournament_id
    WHERE t.status = 'completed' AND ap.user_id IS NOT NULL
    UNION
    SELECT p FROM public.league_matches lm
    JOIN public.league_teams lt ON lt.id IN (lm.team1_id, lm.team2_id),
    LATERAL unnest(ARRAY[lt.player1_id, lt.player2_id]) AS p
    WHERE lm.status = 'reported' AND p IS NOT NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_players_who_played() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_players_who_played() TO authenticated;
