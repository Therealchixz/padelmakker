-- Ejeren 24. dec. 2026: "Ja" til, at spillede kampe også bliver stående, når admin sletter en
-- spiller, og at kommende kampe får en ledig plads i stedet for at blive slettet.
--
-- "Slet konto" og admins "Slet spiller" bruger nu den samme funktion, så de altid gør det samme:
--
--   * Det, der er spillet, bliver stående med "Slettet spiller" (som i
--     slettet_spiller_beholder_kampe.sql).
--   * Kommende 2v2-kampe, en anden har oprettet: pladsen bliver ledig. De andre og ventelisten får
--     besked i appen, ligesom når nogen melder afbud (ingen mail).
--   * Kommende kampe og turneringer, den slettede selv har oprettet, slettes som før. De andre får
--     nu besked om, at kampen er aflyst. Før forsvandt den uden et ord.
--   * En 2v2-kamp i gang uden bekræftet resultat slettes som før: den kan ikke gøres færdig uden
--     alle fire.
--
-- Migrationen sletter ingen data og ændrer ingen tabeller. Den ændrer kun, hvad der sker, næste
-- gang en spiller slettes.

-- --- 1. Fælles: fjern spilleren, behold det spillede --------------------------------
CREATE OR REPLACE FUNCTION public._remove_player_keep_played(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  c_gone constant text := 'Slettet spiller';
  v_full_name text;
  v_keep uuid[];
  v_free uuid[];
  v_mids uuid[];
  v_match record;
  v_other uuid;
  v_left int;
  v_real int;
  v_missing int;
  v_new jsonb;
  v_notices jsonb := '[]'::jsonb;
BEGIN
  SELECT p.full_name INTO v_full_name FROM public.profiles p WHERE p.id = p_user_id;

  UPDATE public.league_matches SET reported_by = NULL WHERE reported_by = p_user_id;

  -- 2v2: spillet = bliver stående, ikke begyndt og oprettet af en anden = ledig plads, resten slettes.
  WITH mine AS (
    SELECT m.id,
           CASE
             WHEN m.status = 'completed' THEN 'keep'
             WHEN m.status IN ('open', 'full') AND m.creator_id IS DISTINCT FROM p_user_id THEN 'free'
             ELSE 'drop'
           END AS what
    FROM public.matches m
    WHERE m.creator_id = p_user_id
       OR EXISTS (SELECT 1 FROM public.match_players mp WHERE mp.match_id = m.id AND mp.user_id = p_user_id)
    ORDER BY m.id
    FOR UPDATE OF m
  )
  SELECT COALESCE(array_agg(id) FILTER (WHERE what = 'keep'), '{}'),
         COALESCE(array_agg(id) FILTER (WHERE what = 'free'), '{}'),
         COALESCE(array_agg(id) FILTER (WHERE what = 'drop'), '{}')
    INTO v_keep, v_free, v_mids
  FROM mine;

  UPDATE public.match_players
  SET user_id = NULL, user_name = c_gone, user_email = NULL, user_emoji = NULL
  WHERE user_id = p_user_id AND match_id = ANY (v_keep);

  UPDATE public.match_results SET
    team1_player1_name  = CASE WHEN team1_player1_id = p_user_id THEN c_gone ELSE team1_player1_name END,
    team1_player1_email = CASE WHEN team1_player1_id = p_user_id THEN NULL ELSE team1_player1_email END,
    team1_player1_id    = NULLIF(team1_player1_id, p_user_id),
    team1_player2_name  = CASE WHEN team1_player2_id = p_user_id THEN c_gone ELSE team1_player2_name END,
    team1_player2_email = CASE WHEN team1_player2_id = p_user_id THEN NULL ELSE team1_player2_email END,
    team1_player2_id    = NULLIF(team1_player2_id, p_user_id),
    team2_player1_name  = CASE WHEN team2_player1_id = p_user_id THEN c_gone ELSE team2_player1_name END,
    team2_player1_email = CASE WHEN team2_player1_id = p_user_id THEN NULL ELSE team2_player1_email END,
    team2_player1_id    = NULLIF(team2_player1_id, p_user_id),
    team2_player2_name  = CASE WHEN team2_player2_id = p_user_id THEN c_gone ELSE team2_player2_name END,
    team2_player2_email = CASE WHEN team2_player2_id = p_user_id THEN NULL ELSE team2_player2_email END,
    team2_player2_id    = NULLIF(team2_player2_id, p_user_id),
    submitted_by_email  = CASE WHEN submitted_by = p_user_id THEN NULL ELSE submitted_by_email END,
    submitted_by        = NULLIF(submitted_by, p_user_id),
    confirmed_by        = NULLIF(confirmed_by, p_user_id)
  WHERE match_id = ANY (v_keep);

  UPDATE public.matches SET creator_id = NULL WHERE creator_id = p_user_id AND id = ANY (v_keep);

  IF length(btrim(COALESCE(v_full_name, ''))) >= 2 THEN
    UPDATE public.notifications
    SET title = replace(title, btrim(v_full_name), c_gone), body = replace(body, btrim(v_full_name), c_gone)
    WHERE match_id = ANY (v_keep || v_free) AND user_id <> p_user_id;
  END IF;

  -- Pladsen bliver ledig. Samme regler som leave_match: ens egne gæster går med ud.
  FOR v_match IN
    SELECT m.id, coalesce(m.max_players, 4) AS max_players,
           coalesce(m.match_type, 'open') <> 'closed' AS is_open,
           coalesce(public.match_start_at(m.date, m.time) > now(), true) AS upcoming,
           public._match_when_text(m.date, m.time, m.court_name) AS when_text,
           (SELECT count(*) FROM public.match_players mp WHERE mp.match_id = m.id) AS players
    FROM public.matches m WHERE m.id = ANY (v_free)
  LOOP
    DELETE FROM public.match_players
    WHERE match_id = v_match.id AND (user_id = p_user_id OR (is_guest AND added_by = p_user_id));

    SELECT count(*), count(*) FILTER (WHERE user_id IS NOT NULL) INTO v_left, v_real
    FROM public.match_players WHERE match_id = v_match.id;

    IF v_real = 0 THEN
      UPDATE public.matches SET status = 'cancelled', current_players = 0, seeking_player = false
      WHERE id = v_match.id;
      CONTINUE;
    END IF;
    UPDATE public.matches SET status = 'open', current_players = v_left WHERE id = v_match.id;

    IF v_match.upcoming THEN
      v_new := '[]'::jsonb;
      v_missing := greatest(0, v_match.max_players - v_left);
      FOR v_other IN
        SELECT mp.user_id FROM public.match_players mp WHERE mp.match_id = v_match.id AND mp.user_id IS NOT NULL
      LOOP
        v_new := v_new || public._match_notice(
          v_other, v_match.id, 'En spiller har meldt afbud',
          v_match.when_text || '. I mangler nu ' || v_missing || CASE WHEN v_missing = 1 THEN ' spiller.' ELSE ' spillere.' END
        );
      END LOOP;
      IF v_match.players >= v_match.max_players AND v_match.is_open THEN
        v_new := v_new || public._notify_match_waitlist(v_match.id, v_match.when_text);
      END IF;
      -- Med kampens id, så admins app kan sende den samme besked til telefonen.
      SELECT v_notices || coalesce(jsonb_agg(n || jsonb_build_object('match_id', v_match.id)), '[]'::jsonb)
      INTO v_notices FROM jsonb_array_elements(v_new) n;
    END IF;
  END LOOP;

  -- Ens egne kommende kampe slettes. match_id er tomt, for ellers forsvandt beskeden med kampen.
  INSERT INTO public.notifications (user_id, type, title, body, read)
  SELECT mp.user_id, 'match_cancelled', 'Kamp aflyst ❌',
         public._match_when_text(m.date, m.time, m.court_name) || '. Opretteren er ikke længere på PadelMakker.', false
  FROM public.matches m
  JOIN public.match_players mp ON mp.match_id = m.id
  WHERE m.id = ANY (v_mids) AND m.status IN ('open', 'full')
    AND coalesce(public.match_start_at(m.date, m.time) > now(), true)
    AND mp.user_id IS NOT NULL AND mp.user_id <> p_user_id;

  DELETE FROM public.match_results WHERE match_id = ANY (v_mids);
  DELETE FROM public.match_players WHERE match_id = ANY (v_mids);
  DELETE FROM public.matches WHERE id = ANY (v_mids);

  UPDATE public.matches SET started_by = NULL WHERE started_by = p_user_id;
  DELETE FROM public.elo_history WHERE user_id = p_user_id;
  DELETE FROM public.notifications WHERE user_id = p_user_id;
  DELETE FROM public.messages WHERE sender_id = p_user_id OR receiver_id = p_user_id;
  DELETE FROM public.user_blocks WHERE blocker_id = p_user_id OR blocked_id = p_user_id;
  DELETE FROM public.user_reports WHERE reporter_id = p_user_id OR reported_id = p_user_id OR resolved_by = p_user_id;
  DELETE FROM public.push_subscriptions WHERE user_id = p_user_id;

  -- Americano/Mexicano: det, der er spillet, bliver stående. Før forsvandt de spillede runder
  -- også for de andre, når en deltager slettede sin konto midt i en turnering.
  INSERT INTO public.notifications (user_id, type, title, body, entity_type, entity_id, read)
  SELECT ap.user_id, 'americano_cancelled', 'Americano/Mexicano aflyst',
         '"' || coalesce(nullif(btrim(t.name), ''), CASE t.format WHEN 'mexicano' THEN 'Mexicano' ELSE 'Americano' END)
             || '" er slettet, fordi opretteren ikke længere er på PadelMakker.',
         'americano', t.id, false
  FROM public.americano_tournaments t
  JOIN public.americano_participants ap ON ap.tournament_id = t.id
  WHERE t.creator_id = p_user_id AND t.status = 'registration'
    AND coalesce(public.match_start_at(t.tournament_date, t.time_slot) > now(), true)
    AND ap.user_id IS NOT NULL AND ap.user_id <> p_user_id;
  DELETE FROM public.americano_tournaments WHERE creator_id = p_user_id AND status <> 'completed';
  UPDATE public.americano_tournaments SET creator_id = NULL WHERE creator_id = p_user_id;
  UPDATE public.americano_participants ap
  SET user_id = NULL, display_name = c_gone
  FROM public.americano_tournaments t
  WHERE t.id = ap.tournament_id AND t.status IN ('playing', 'completed') AND ap.user_id = p_user_id;
  DELETE FROM public.americano_participants WHERE user_id = p_user_id;

  -- Liga: hold med spillede kampe bliver stående. Andre hold forsvinder med kontoen som før.
  UPDATE public.league_teams t SET
    name           = public._team_name_without_player(t.name, v_full_name),
    player1_name   = CASE WHEN t.player1_id = p_user_id THEN c_gone ELSE t.player1_name END,
    player1_avatar = CASE WHEN t.player1_id = p_user_id THEN NULL ELSE t.player1_avatar END,
    player1_id     = NULLIF(t.player1_id, p_user_id),
    player2_name   = CASE WHEN t.player2_id = p_user_id THEN c_gone ELSE t.player2_name END,
    player2_avatar = CASE WHEN t.player2_id = p_user_id THEN NULL ELSE t.player2_avatar END,
    player2_id     = NULLIF(t.player2_id, p_user_id)
  WHERE (t.player1_id = p_user_id OR t.player2_id = p_user_id)
    AND EXISTS (
      SELECT 1 FROM public.league_matches lm
      WHERE (lm.team1_id = t.id OR lm.team2_id = t.id) AND lm.status = 'reported'
    );
  UPDATE public.leagues SET created_by = NULL WHERE created_by = p_user_id;

  IF to_regclass('public.league_participants') IS NOT NULL THEN EXECUTE 'DELETE FROM public.league_participants WHERE user_id = $1' USING p_user_id; END IF;
  IF to_regclass('public.bookings') IS NOT NULL THEN EXECUTE 'DELETE FROM public.bookings WHERE user_id = $1' USING p_user_id; END IF;
  IF to_regclass('public.court_slots') IS NOT NULL THEN EXECUTE 'UPDATE public.court_slots SET booked_by = NULL WHERE booked_by = $1' USING p_user_id; END IF;

  RETURN jsonb_build_object(
    'deleted_matches', cardinality(v_mids),
    'kept_matches', cardinality(v_keep),
    'freed_matches', cardinality(v_free),
    'notices', v_notices
  );
END;
$$;

REVOKE ALL ON FUNCTION public._remove_player_keep_played(uuid) FROM PUBLIC, anon, authenticated;

-- --- 2. Slet min konto ----------------------------------------------------------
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
  v_done jsonb;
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

  v_done := public._remove_player_keep_played(v_uid);

  -- GDPR: kun hvornår og hvorfor (ingen persondata).
  INSERT INTO public.deleted_players_archive (deleted_by, reason) VALUES (NULL, 'self_delete');

  DELETE FROM public.profiles WHERE id = v_uid;
  DELETE FROM auth.users WHERE id = v_uid;

  -- Uden 'notices': den slettede skal ikke have de andres id'er med sig.
  RETURN jsonb_build_object('success', true) || (v_done - 'notices');
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account(text) TO authenticated;

-- --- 3. Admin sletter en spiller ------------------------------------------------
-- Tjekkene (admin, kode, ikke sig selv, ikke en anden admin) og loggen er uændrede.
CREATE OR REPLACE FUNCTION public.admin_delete_user(p_user_id uuid, p_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
SET row_security = off
AS $$
DECLARE
  v_actor_id uuid;
  v_target_role text;
  v_done jsonb;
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

  v_done := public._remove_player_keep_played(p_user_id);

  -- Log før profilen slettes (fremmednøglen sætter target_user_id til NULL bagefter).
  -- GDPR: ingen mail, navn eller bruger-id i loggen — kun at en sletning skete.
  PERFORM public._admin_audit_log(
    'delete_user',
    p_user_id,
    jsonb_build_object('deleted_matches', v_done->'deleted_matches')
  );
  DELETE FROM public.profiles WHERE id = p_user_id;
  DELETE FROM auth.users WHERE id = p_user_id;
  RETURN jsonb_build_object('success', true) || v_done;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_user(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(uuid, text) TO authenticated;
