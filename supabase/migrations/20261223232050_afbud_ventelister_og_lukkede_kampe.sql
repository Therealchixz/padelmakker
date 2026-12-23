-- Fejl, der blev fundet, da appen blev spillet igennem med opdigtede spillere 23. dec. 2026:
--
--  1. Lukkede kampe ("Jeg godkender") kunne slet ikke oprettes. Appen melder opretteren til med
--     join_open_match, og den afviste alle i en lukket kamp, også opretteren selv.
--  2. "Forlad kampen" lovede, at de andre får besked. Det gjorde de ikke: beskeden blev sendt af en,
--     der ikke længere var med. Nu skriver leave_match den selv, også til en ny opretter og til dem
--     på ventelisten. Svaret har 'notices', så appen kan sende det samme til telefonen.
--  3. En spiller, der var blevet fjernet eller selv gik, kunne aldrig bede om en plads igen.
--  4. Et afvist resultat nåede aldrig admin.
--  5. "Runde 2 er klar" i en liga blev holdt tilbage, hvis ligaen var startet samme døgn.
--  6. Appen lytter efter ændringer i seks tabeller, der ikke blev sendt ud. Lytter man på bare én
--     sådan tabel, får man slet ingen ændringer, heller ikke fra de andre.

-- "tors. 24. dec. kl. 19:00 · PadelPadel Aalborg"
CREATE OR REPLACE FUNCTION public._match_when_text(p_date date, p_time text, p_court text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(nullif(concat_ws(' · ',
    nullif(concat_ws(' kl. ',
      CASE WHEN p_date IS NOT NULL THEN
        (ARRAY['man.','tirs.','ons.','tors.','fre.','lør.','søn.'])[extract(isodow FROM p_date)::int]
        || ' ' || extract(day FROM p_date)::int || '. '
        || (ARRAY['jan.','feb.','marts','april','maj','juni','juli','aug.','sept.','okt.','nov.','dec.'])[extract(month FROM p_date)::int]
      END,
      substring(coalesce(p_time, '') FROM '^\d{1,2}:\d{2}')
    ), ''),
    nullif(btrim(coalesce(p_court, '')), '')
  ), ''), 'jeres kamp');
$function$;

-- Skriver én besked om kampen og giver den tilbage, så appen kan sende den til telefonen.
-- Samme besked to gange på 10 minutter (ud og ind og ud igen) skrives kun én gang.
CREATE OR REPLACE FUNCTION public._match_notice(p_user_id uuid, p_match_id uuid, p_title text, p_body text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
BEGIN
  IF p_user_id IS NULL OR EXISTS (
    SELECT 1 FROM public.notifications n
    WHERE n.user_id = p_user_id AND n.match_id = p_match_id AND n.type = 'match_updated'
      AND n.title = p_title AND n.created_at > now() - interval '10 minutes'
  ) THEN
    RETURN '[]'::jsonb;
  END IF;
  INSERT INTO public.notifications (user_id, type, title, body, match_id, read)
  VALUES (p_user_id, 'match_updated', p_title, p_body, p_match_id, false);
  RETURN jsonb_build_array(jsonb_build_object(
    'user_id', p_user_id, 'type', 'match_updated', 'title', p_title, 'body', p_body
  ));
END;
$function$;

-- Der er blevet en plads i en fuld, åben kamp: sig det til alle på ventelisten.
CREATE OR REPLACE FUNCTION public._notify_match_waitlist(p_match_id uuid, p_when text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_waiter uuid;
  v_notices jsonb := '[]'::jsonb;
BEGIN
  FOR v_waiter IN
    SELECT r.user_id FROM public.match_join_requests r
    WHERE r.match_id = p_match_id AND r.status = 'pending'
    ORDER BY r.created_at
    LIMIT 20
  LOOP
    v_notices := v_notices || public._match_notice(
      v_waiter, p_match_id, 'Der er blevet en plads ledig 🎾',
      p_when || '. Du står på ventelisten. Tag pladsen, før en anden gør det.'
    );
  END LOOP;
  RETURN v_notices;
END;
$function$;

REVOKE ALL ON FUNCTION public._match_when_text(date, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._match_notice(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._notify_match_waitlist(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.join_open_match(p_match_id uuid, p_team integer DEFAULT NULL::integer, p_user_name text DEFAULT NULL::text, p_user_email text DEFAULT NULL::text, p_user_emoji text DEFAULT '🎾'::text, p_court_side text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_match_type text;
  v_status text;
  v_creator uuid;
  v_t1 int;
  v_t2 int;
  v_total int;
  v_team int;
  v_name text;
  v_pref text;
  v_wanted text;
  v_side text;
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF public.is_banned() THEN
    RETURN jsonb_build_object('success', false, 'error', 'banned');
  END IF;

  IF to_regprocedure('public._rpc_rate_limit_or_raise(text,integer,integer)') IS NOT NULL THEN
    PERFORM public._rpc_rate_limit_or_raise('join_open_match', 60, 3600);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.match_players mp
    WHERE mp.match_id = p_match_id AND mp.user_id = v_caller
  ) THEN
    SELECT mp.team INTO v_team
    FROM public.match_players mp
    WHERE mp.match_id = p_match_id AND mp.user_id = v_caller;
    RETURN jsonb_build_object('success', true, 'already_joined', true, 'team', v_team);
  END IF;

  SELECT lower(coalesce(m.match_type, 'open')), lower(coalesce(m.status, 'open')), m.creator_id
  INTO v_match_type, v_status, v_creator
  FROM public.matches m
  WHERE m.id = p_match_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  -- Opretteren melder sig selv til, når kampen oprettes. Alle andre skal godkendes.
  IF v_match_type = 'closed' AND v_creator IS DISTINCT FROM v_caller THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_closed');
  END IF;

  IF v_status NOT IN ('open', 'full') THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_open');
  END IF;

  SELECT COUNT(*) FILTER (WHERE team = 1),
         COUNT(*) FILTER (WHERE team = 2),
         COUNT(*)
  INTO v_t1, v_t2, v_total
  FROM public.match_players
  WHERE match_id = p_match_id;

  IF v_total >= 4 OR (v_t1 >= 2 AND v_t2 >= 2) THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_full');
  END IF;

  IF p_team IS NOT NULL THEN
    IF p_team NOT IN (1, 2) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_team');
    END IF;
    v_team := p_team;
    IF (v_team = 1 AND v_t1 >= 2) OR (v_team = 2 AND v_t2 >= 2) THEN
      RETURN jsonb_build_object('success', false, 'error', 'team_full', 'team', v_team);
    END IF;
  ELSE
    v_team := CASE WHEN v_t1 <= v_t2 THEN 1 ELSE 2 END;
    IF (v_team = 1 AND v_t1 >= 2) OR (v_team = 2 AND v_t2 >= 2) THEN
      v_team := CASE WHEN v_team = 1 THEN 2 ELSE 1 END;
    END IF;
    IF (v_team = 1 AND v_t1 >= 2) OR (v_team = 2 AND v_t2 >= 2) THEN
      RETURN jsonb_build_object('success', false, 'error', 'team_full', 'team', v_team);
    END IF;
  END IF;

  v_name := nullif(btrim(coalesce(p_user_name, '')), '');
  IF v_name IS NULL THEN
    SELECT coalesce(nullif(btrim(full_name), ''), nullif(btrim(name), ''), 'Spiller')
    INTO v_name
    FROM public.profiles
    WHERE id = v_caller;
  END IF;

  SELECT CASE
    WHEN lower(coalesce(p.court_side, '')) LIKE '%venstre%' THEN 'left'
    WHEN lower(coalesce(p.court_side, '')) LIKE '%højre%'
      OR lower(coalesce(p.court_side, '')) LIKE '%hojre%' THEN 'right'
    ELSE NULL
  END
  INTO v_pref
  FROM public.profiles p
  WHERE p.id = v_caller;

  v_wanted := CASE
    WHEN p_court_side IN ('left', 'right') THEN p_court_side
    WHEN lower(coalesce(p_court_side, '')) LIKE '%venstre%' THEN 'left'
    WHEN lower(coalesce(p_court_side, '')) LIKE '%højre%'
      OR lower(coalesce(p_court_side, '')) LIKE '%hojre%' THEN 'right'
    ELSE NULL
  END;

  v_side := public.match_players_free_court_side(
    p_match_id,
    v_team,
    NULL,
    coalesce(v_wanted, v_pref)
  );

  BEGIN
    INSERT INTO public.match_players (match_id, user_id, user_name, user_email, user_emoji, team, court_side)
    VALUES (
      p_match_id,
      v_caller,
      coalesce(v_name, 'Spiller'),
      nullif(btrim(coalesce(p_user_email, '')), ''),
      coalesce(nullif(btrim(p_user_emoji), ''), '🎾'),
      v_team,
      v_side
    )
    ON CONFLICT ON CONSTRAINT match_players_match_id_user_id_key DO NOTHING;
  EXCEPTION
    WHEN unique_violation THEN
      IF EXISTS (
        SELECT 1 FROM public.match_players mp
        WHERE mp.match_id = p_match_id AND mp.user_id = v_caller
      ) THEN
        RETURN jsonb_build_object('success', true, 'already_joined', true, 'team', v_team);
      END IF;
      RETURN jsonb_build_object('success', false, 'error', 'insert_failed');
  END;

  IF NOT EXISTS (
    SELECT 1 FROM public.match_players mp
    WHERE mp.match_id = p_match_id AND mp.user_id = v_caller
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'insert_failed');
  END IF;

  SELECT COUNT(*) FILTER (WHERE team = 1),
         COUNT(*) FILTER (WHERE team = 2),
         COUNT(*)
  INTO v_t1, v_t2, v_total
  FROM public.match_players
  WHERE match_id = p_match_id;

  IF v_t1 > 2 OR v_t2 > 2 THEN
    DELETE FROM public.match_players
    WHERE match_id = p_match_id AND user_id = v_caller;
    RETURN jsonb_build_object('success', false, 'error', 'team_full', 'team', v_team);
  END IF;

  -- Stod man på ventelisten, er man ikke længere i kø.
  DELETE FROM public.match_join_requests
  WHERE match_id = p_match_id AND user_id = v_caller;

  IF v_t1 >= 2 AND v_t2 >= 2 THEN
    UPDATE public.matches
    SET status = 'full', current_players = v_total, seeking_player = false
    WHERE id = p_match_id;
  ELSE
    UPDATE public.matches
    SET status = 'open', current_players = v_total
    WHERE id = p_match_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'team', v_team,
    'court_side', v_side,
    'is_full', (v_t1 >= 2 AND v_t2 >= 2),
    'current_players', v_total
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.leave_match(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_creator_id uuid;
  v_status text;
  v_remaining int;
  v_real int;
  v_new_creator uuid;
  v_was_creator boolean;
  v_max int;
  v_team_full boolean;
  v_open boolean;
  v_upcoming boolean;
  v_when text;
  v_name text;
  v_missing int;
  v_title text;
  v_body text;
  v_other uuid;
  v_notices jsonb := '[]'::jsonb;
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT m.creator_id, lower(coalesce(m.status, 'open')), coalesce(m.max_players, 4),
         coalesce(m.match_type, 'open') <> 'closed',
         coalesce(public.match_start_at(m.date, m.time) > now(), true),
         public._match_when_text(m.date, m.time, m.court_name)
  INTO v_creator_id, v_status, v_max, v_open, v_upcoming, v_when
  FROM public.matches m
  WHERE m.id = p_match_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  IF v_status IN ('in_progress', 'completed', 'cancelled') THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_locked');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.match_players mp
    WHERE mp.match_id = p_match_id AND mp.user_id = v_caller
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_match');
  END IF;

  v_was_creator := (v_creator_id = v_caller);

  SELECT count(*) >= v_max INTO v_team_full
  FROM public.match_players mp WHERE mp.match_id = p_match_id;

  SELECT split_part(btrim(coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(p.name), ''), '')), ' ', 1)
  INTO v_name FROM public.profiles p WHERE p.id = v_caller;
  v_name := coalesce(nullif(v_name, ''), 'En spiller');

  -- Ens egne gaester gaar med ud.
  DELETE FROM public.match_players
  WHERE match_id = p_match_id
    AND (user_id = v_caller OR (is_guest AND added_by = v_caller));

  -- Ellers kunne man aldrig bede om en plads igen: der må kun være én anmodning pr. spiller.
  DELETE FROM public.match_join_requests
  WHERE match_id = p_match_id AND user_id = v_caller;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE user_id IS NOT NULL)
  INTO v_remaining, v_real
  FROM public.match_players
  WHERE match_id = p_match_id;

  IF v_real = 0 THEN
    UPDATE public.matches
    SET status = 'cancelled', current_players = 0, seeking_player = false
    WHERE id = p_match_id;
    RETURN jsonb_build_object('success', true, 'cancelled', true, 'remaining', 0);
  END IF;

  IF v_was_creator THEN
    SELECT mp.user_id
    INTO v_new_creator
    FROM public.match_players mp
    WHERE mp.match_id = p_match_id
      AND mp.user_id IS NOT NULL
    ORDER BY mp.joined_at NULLS LAST, mp.id
    LIMIT 1;

    UPDATE public.matches
    SET creator_id = v_new_creator,
        status = 'open',
        current_players = v_remaining,
        seeking_player = false
    WHERE id = p_match_id;
  ELSE
    UPDATE public.matches
    SET status = 'open', current_players = v_remaining
    WHERE id = p_match_id;
  END IF;

  -- De andre skal vide, at der mangler en spiller. Den nye opretter skal også vide, at kampen er
  -- hans eller hendes nu. En kamp, der er begyndt, er der ingen grund til at skrive om.
  IF v_upcoming THEN
    v_missing := greatest(0, v_max - v_remaining);
    FOR v_other IN
      SELECT mp.user_id FROM public.match_players mp
      WHERE mp.match_id = p_match_id AND mp.user_id IS NOT NULL
    LOOP
      IF v_other = v_new_creator THEN
        v_title := 'Kampen er nu din';
        v_body := v_name || ' har meldt afbud: ' || v_when || '. ';
      ELSE
        v_title := v_name || ' har meldt afbud';
        v_body := v_when || '. ';
      END IF;
      v_body := v_body || 'I mangler nu ' || v_missing || CASE WHEN v_missing = 1 THEN ' spiller.' ELSE ' spillere.' END;
      v_notices := v_notices || public._match_notice(v_other, p_match_id, v_title, v_body);
    END LOOP;

    IF v_team_full AND v_open THEN
      v_notices := v_notices || public._notify_match_waitlist(p_match_id, v_when);
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'cancelled', false,
    'remaining', v_remaining,
    'creator_transferred', v_was_creator,
    'new_creator_id', v_new_creator,
    'notices', v_notices
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.kick_player_from_match(p_match_id uuid, p_target_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_creator_id uuid;
  v_status text;
  v_remaining int;
  v_real int;
  v_new_creator uuid;
  v_was_creator boolean;
  v_is_admin boolean := false;
  v_max int;
  v_team_full boolean;
  v_open boolean;
  v_upcoming boolean;
  v_when text;
  v_title text := 'Du er fjernet fra kampen ❌';
  v_body text;
  v_notices jsonb;
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  v_is_admin := COALESCE(public.is_user_admin_verified(v_caller), public.is_admin(), false);

  SELECT m.creator_id, lower(coalesce(m.status, 'open')), coalesce(m.max_players, 4),
         coalesce(m.match_type, 'open') <> 'closed',
         coalesce(public.match_start_at(m.date, m.time) > now(), true),
         public._match_when_text(m.date, m.time, m.court_name)
  INTO v_creator_id, v_status, v_max, v_open, v_upcoming, v_when
  FROM public.matches m
  WHERE m.id = p_match_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  IF v_status IN ('in_progress', 'completed', 'cancelled') THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_locked');
  END IF;

  IF v_creator_id IS DISTINCT FROM v_caller AND NOT v_is_admin THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  IF p_target_user_id = v_caller THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_kick_self');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.match_players mp
    WHERE mp.match_id = p_match_id AND mp.user_id = p_target_user_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_match');
  END IF;

  v_body := 'Det gælder ' || v_when || '. Find en anden kamp under Kampe.';
  INSERT INTO public.notifications (user_id, type, title, body, match_id, read)
  VALUES (p_target_user_id, 'match_cancelled', v_title, v_body, p_match_id, false);
  v_notices := jsonb_build_array(jsonb_build_object(
    'user_id', p_target_user_id, 'type', 'match_cancelled', 'title', v_title, 'body', v_body
  ));

  SELECT count(*) >= v_max INTO v_team_full
  FROM public.match_players mp WHERE mp.match_id = p_match_id;

  v_was_creator := (v_creator_id = p_target_user_id);

  DELETE FROM public.match_players
  WHERE match_id = p_match_id
    AND (user_id = p_target_user_id OR (is_guest AND added_by = p_target_user_id));

  -- Den gamle, godkendte anmodning skal væk. Ellers stod spilleren fast på "Godkendt".
  DELETE FROM public.match_join_requests
  WHERE match_id = p_match_id AND user_id = p_target_user_id;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE user_id IS NOT NULL)
  INTO v_remaining, v_real
  FROM public.match_players
  WHERE match_id = p_match_id;

  IF v_real = 0 THEN
    UPDATE public.matches
    SET status = 'cancelled', current_players = 0, seeking_player = false
    WHERE id = p_match_id;
    RETURN jsonb_build_object('success', true, 'cancelled', true, 'remaining', 0, 'notices', v_notices);
  END IF;

  v_new_creator := v_creator_id;
  IF v_was_creator THEN
    SELECT mp.user_id INTO v_new_creator
    FROM public.match_players mp
    WHERE mp.match_id = p_match_id
      AND mp.user_id IS NOT NULL
    ORDER BY mp.joined_at NULLS LAST, mp.id
    LIMIT 1;
  END IF;

  UPDATE public.matches
  SET creator_id = v_new_creator,
      status = 'open',
      current_players = v_remaining,
      seeking_player = false
  WHERE id = p_match_id;

  IF v_team_full AND v_open AND v_upcoming THEN
    v_notices := v_notices || public._notify_match_waitlist(p_match_id, v_when);
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'cancelled', false,
    'remaining', v_remaining,
    'creator_transferred', v_was_creator,
    'new_creator_id', v_new_creator,
    'notices', v_notices
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public._create_notification_core(p_user_id uuid, p_type text, p_title text, p_body text, p_match_id uuid DEFAULT NULL::uuid, p_entity_type text DEFAULT NULL::text, p_entity_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_et text := nullif(lower(trim(coalesce(p_entity_type, ''))), '');
  v_is_admin boolean := false;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Ikke logget ind';
  END IF;
  v_is_admin := COALESCE(public.is_user_admin_verified(v_caller), public.is_admin(), false);

  IF p_type = 'seeking_player' AND p_match_id IS NULL THEN
    RAISE EXCEPTION 'Manglende match_id';
  END IF;

  IF p_entity_id IS NOT NULL AND v_et IS NOT NULL AND p_type IN (
    'americano_full', 'league_full', 'americano_started', 'league_started',
    'americano_completed', 'league_completed', 'americano_spot_open'
  ) THEN
    -- "Runde 2 er klar" har samme type som "Ligaen er startet", men er ikke den samme besked.
    IF public._skip_duplicate_entity_notification(p_user_id, p_type, v_et, p_entity_id, 24)
      AND (p_type <> 'league_started' OR EXISTS (
        SELECT 1 FROM public.notifications n
        WHERE n.user_id = p_user_id AND n.type = p_type AND n.entity_id = p_entity_id
          AND n.title = p_title AND n.created_at > now() - interval '24 hours'
      ))
    THEN
      RETURN;
    END IF;
  END IF;

  IF p_user_id = v_caller THEN
    INSERT INTO public.notifications (user_id, type, title, body, match_id, entity_type, entity_id, read)
    VALUES (p_user_id, p_type, p_title, p_body, p_match_id, v_et, p_entity_id, false);
    RETURN;
  END IF;

  IF v_et = 'americano' AND p_entity_id IS NOT NULL AND p_type = 'americano_invite' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.americano_tournaments t
      WHERE t.id = p_entity_id AND t.creator_id = v_caller
    ) THEN
      RAISE EXCEPTION 'Kun turneringens opretter kan sende Americano-invitationer';
    END IF;
    INSERT INTO public.notifications (user_id, type, title, body, match_id, entity_type, entity_id, read)
    VALUES (p_user_id, p_type, p_title, p_body, NULL, 'americano', p_entity_id, false);
    RETURN;
  END IF;

  IF v_et = 'americano' AND p_entity_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.americano_participants ap
      WHERE ap.tournament_id = p_entity_id AND ap.user_id = v_caller
    ) AND NOT EXISTS (
      SELECT 1 FROM public.americano_tournaments t
      WHERE t.id = p_entity_id AND t.creator_id = v_caller
    ) THEN
      RAISE EXCEPTION 'Ingen adgang til at sende Americano-notifikation';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.americano_participants ap
      WHERE ap.tournament_id = p_entity_id AND ap.user_id = p_user_id
    ) AND NOT EXISTS (
      SELECT 1 FROM public.americano_tournaments t
      WHERE t.id = p_entity_id AND t.creator_id = p_user_id
    ) THEN
      RAISE EXCEPTION 'Modtager er ikke del af denne Americano-turnering';
    END IF;
    INSERT INTO public.notifications (user_id, type, title, body, match_id, entity_type, entity_id, read)
    VALUES (p_user_id, p_type, p_title, p_body, NULL, 'americano', p_entity_id, false);
    RETURN;
  END IF;

  IF v_et = 'league' AND p_entity_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.league_teams lt
      WHERE lt.league_id = p_entity_id
        AND (lt.player1_id = v_caller OR lt.player2_id = v_caller)
    ) AND NOT EXISTS (
      SELECT 1 FROM public.leagues l
      WHERE l.id = p_entity_id AND l.created_by = v_caller
    ) AND NOT COALESCE(public.is_user_admin_verified(v_caller), public.is_admin(), false) THEN
      RAISE EXCEPTION 'Ingen adgang til at sende liga-notifikation';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.league_teams lt
      WHERE lt.league_id = p_entity_id
        AND (lt.player1_id = p_user_id OR lt.player2_id = p_user_id)
    ) AND NOT EXISTS (
      SELECT 1 FROM public.leagues l
      WHERE l.id = p_entity_id AND l.created_by = p_user_id
    ) THEN
      RAISE EXCEPTION 'Modtager er ikke del af denne liga';
    END IF;
    INSERT INTO public.notifications (user_id, type, title, body, match_id, entity_type, entity_id, read)
    VALUES (p_user_id, p_type, p_title, p_body, NULL, 'league', p_entity_id, false);
    RETURN;
  END IF;

  IF p_match_id IS NULL THEN
    RAISE EXCEPTION 'Manglende match_id eller entity for notifikation til anden bruger';
  END IF;

  IF p_type = 'seeking_player' THEN
    IF NOT v_is_admin AND NOT EXISTS (
      SELECT 1 FROM public.match_players mp
      WHERE mp.match_id = p_match_id AND mp.user_id = v_caller
    ) AND NOT EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = p_match_id AND m.creator_id = v_caller
    ) THEN
      RAISE EXCEPTION 'Ingen adgang til at sende denne notifikation';
    END IF;
    INSERT INTO public.notifications (user_id, type, title, body, match_id, entity_type, entity_id, read)
    VALUES (p_user_id, p_type, p_title, p_body, p_match_id, NULL, NULL, false);
    RETURN;
  END IF;

  IF p_type = 'match_invite' THEN
    IF NOT v_is_admin AND NOT EXISTS (
      SELECT 1 FROM public.match_players mp
      WHERE mp.match_id = p_match_id AND mp.user_id = v_caller
    ) AND NOT EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = p_match_id AND m.creator_id = v_caller
    ) THEN
      RAISE EXCEPTION 'Ingen adgang til at sende kampinvitation';
    END IF;
    INSERT INTO public.notifications (user_id, type, title, body, match_id, entity_type, entity_id, read)
    VALUES (p_user_id, p_type, p_title, p_body, p_match_id, NULL, NULL, false);
    RETURN;
  END IF;

  -- Svar paa en anmodning: den, der blev afvist, er ikke med i kampen.
  IF p_type = 'match_join' AND EXISTS (
    SELECT 1 FROM public.match_join_requests r
    WHERE r.match_id = p_match_id AND r.user_id = p_user_id
  ) AND (v_is_admin OR EXISTS (
    SELECT 1 FROM public.matches m
    WHERE m.id = p_match_id AND m.creator_id = v_caller
  )) THEN
    INSERT INTO public.notifications (user_id, type, title, body, match_id, entity_type, entity_id, read)
    VALUES (p_user_id, p_type, p_title, p_body, p_match_id, NULL, NULL, false);
    RETURN;
  END IF;

  -- Et afvist resultat: admin skal kunne se uenigheden, selv om admin ikke er med i kampen.
  IF p_type = 'result_submitted' AND EXISTS (
    SELECT 1 FROM public.match_players mp
    WHERE mp.match_id = p_match_id AND mp.user_id = v_caller
  ) AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_user_id AND lower(coalesce(p.role, '')) = 'admin'
  ) THEN
    INSERT INTO public.notifications (user_id, type, title, body, match_id, entity_type, entity_id, read)
    VALUES (p_user_id, p_type, p_title, p_body, p_match_id, NULL, NULL, false);
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.match_players mp
    WHERE mp.match_id = p_match_id AND mp.user_id = p_user_id
  ) AND NOT EXISTS (
    SELECT 1 FROM public.matches m
    WHERE m.id = p_match_id AND m.creator_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Modtager er ikke relateret til denne kamp';
  END IF;

  IF v_is_admin OR EXISTS (
    SELECT 1 FROM public.match_players mp
    WHERE mp.match_id = p_match_id AND mp.user_id = v_caller
  ) OR EXISTS (
    SELECT 1 FROM public.matches m
    WHERE m.id = p_match_id AND m.creator_id = v_caller
  ) THEN
    INSERT INTO public.notifications (user_id, type, title, body, match_id, entity_type, entity_id, read)
    VALUES (p_user_id, p_type, p_title, p_body, p_match_id, NULL, NULL, false);
    RETURN;
  END IF;

  RAISE EXCEPTION 'Ingen adgang til at sende denne notifikation';
END;
$function$;

-- Ændringer i disse tabeller sendes nu ud til appen, så en kamp, en turnering og en liga opdaterer
-- sig selv. Hver spiller får kun de rækker, spilleren i forvejen må læse.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'match_players', 'match_join_requests', 'americano_matches', 'americano_participants',
    'league_teams', 'league_matches'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END
$$;
