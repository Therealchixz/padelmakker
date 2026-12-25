-- Americano/Mexicano: "Luk turneringen uden resultat" (ejeren 26. dec. 2026: ja).
--
-- Den, der har oprettet turneringen, kan vælge, at den ikke skal tælle, fx fordi en blev skadet, eller
-- det begyndte at regne. Den får status 'cancelled', ligesom en 2v2-kamp, der lukkes uden resultat:
-- point og kampe bliver liggende i databasen, men de tæller ikke med nogen steder, og turneringen
-- står ikke længere i appen.
--
--   * close_americano_without_result(): kun opretteren (eller en admin), og kun mens den er i gang.
--     Tåler to tryk. De andre får besked i appen og på telefonen, ingen mail.
--   * guard_americano_complete_transition(): en lukket turnering kan ikke åbnes igen, og en
--     afsluttet kan ikke lukkes, for så ville ELO stå tilbage.
--   * recalc_americano_profile_stats(): sejre og nederlag i en lukket turnering tæller ikke.
--   * my_group_chats(): chatten står ikke længere under Beskeder.
--   * admin_delete_americano(): sletter en admin en lukket turnering, får spillerne ikke besked igen.
--
-- De fire sidste er uændrede bortset fra de linjer. Rettighederne følger med (CREATE OR REPLACE).

ALTER TABLE public.americano_tournaments DROP CONSTRAINT americano_tournaments_status_check;
ALTER TABLE public.americano_tournaments ADD CONSTRAINT americano_tournaments_status_check
  CHECK (status = ANY (ARRAY['registration'::text, 'playing'::text, 'completed'::text, 'cancelled'::text]));

CREATE OR REPLACE FUNCTION public.guard_americano_complete_transition()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_participants integer := 0;
  v_distinct_participants integer := 0;
  v_matches integer := 0;
  v_invalid_scores integer := 0;
  v_invalid_player_links integer := 0;
BEGIN
  -- Den, der er sat på af opretteren, skal selv sige ja, før der kan spilles.
  IF NEW.status = 'playing' AND OLD.status = 'registration' AND EXISTS (
    SELECT 1 FROM public.americano_participants ap WHERE ap.tournament_id = NEW.id AND NOT ap.accepted
  ) THEN
    RAISE EXCEPTION 'players_not_answered';
  END IF;
  -- Lukket uden resultat: kun en turnering, der er i gang, og den kan ikke åbnes igen.
  IF NEW.status = 'cancelled' AND OLD.status NOT IN ('playing', 'cancelled') THEN
    RAISE EXCEPTION 'tournament_not_playing';
  END IF;
  IF OLD.status = 'cancelled' AND NEW.status <> 'cancelled' THEN
    RAISE EXCEPTION 'tournament_closed';
  END IF;
  IF NEW.status = 'completed' AND COALESCE(OLD.status, '') <> 'completed' THEN
    SELECT COUNT(*)::int, COUNT(DISTINCT COALESCE(ap.user_id, ap.id))::int
    INTO v_participants, v_distinct_participants
    FROM public.americano_participants ap WHERE ap.tournament_id = NEW.id;
    IF v_participants < 4 OR v_participants > 16 THEN
      RAISE EXCEPTION 'Americano kraever mellem 4 og 16 deltagere ved afslutning (fandt %).', v_participants;
    END IF;
    IF v_distinct_participants <> v_participants THEN
      RAISE EXCEPTION 'Americano har duplikerede brugere i deltagerlisten (% unikke af %).', v_distinct_participants, v_participants;
    END IF;
    SELECT COUNT(*)::int INTO v_matches FROM public.americano_matches m WHERE m.tournament_id = NEW.id;
    -- Sluttede den før tid, eller måtte en stoppe, er der færre kampe end planlagt.
    IF v_matches = 0 THEN RAISE EXCEPTION 'Americano kan ikke afsluttes uden resultater.'; END IF;
    IF NOT NEW.ended_early
       AND NOT EXISTS (SELECT 1 FROM public.americano_participants ap WHERE ap.tournament_id = NEW.id AND ap.stopped)
       AND v_matches IS DISTINCT FROM NEW.rounds * LEAST(COALESCE(NEW.courts_per_round, 1), v_participants / 4)
       AND NOT public.americano_match_count_is_valid(v_participants, NEW.opponent_passes, COALESCE(NEW.courts_per_round, 1), v_matches) THEN
      RAISE EXCEPTION 'Forkert antal Americano-kampe ved afslutning. Forventet ca. %–% (eller legacy %), fandt % (deltagere: %, baner: %, passes: %).',
        public.americano_round_robin_base_rounds(v_participants, COALESCE(NEW.courts_per_round, 1)) * CASE WHEN COALESCE(NEW.opponent_passes, 1) = 2 THEN 2 ELSE 1 END,
        (public.americano_round_robin_base_rounds(v_participants, COALESCE(NEW.courts_per_round, 1)) + v_participants * 4) * CASE WHEN COALESCE(NEW.opponent_passes, 1) = 2 THEN 2 ELSE 1 END,
        COALESCE(public.expected_americano_match_count_legacy(v_participants, NEW.opponent_passes), -1),
        COALESCE(v_matches, 0), v_participants, COALESCE(NEW.courts_per_round, 1), COALESCE(NEW.opponent_passes, 1);
    END IF;
    SELECT COUNT(*)::int INTO v_invalid_scores FROM public.americano_matches m WHERE m.tournament_id = NEW.id AND (m.team_a_score IS NULL OR m.team_b_score IS NULL OR (m.team_a_score + m.team_b_score) <> NEW.points_per_match);
    IF v_invalid_scores > 0 THEN RAISE EXCEPTION 'Americano kan ikke afsluttes: % kamp(e) har ugyldig score ift. points_per_match=%.', v_invalid_scores, COALESCE(NEW.points_per_match, 0); END IF;
    SELECT COUNT(*)::int INTO v_invalid_player_links FROM public.americano_matches m
    LEFT JOIN public.americano_participants a1 ON a1.id = m.team_a_p1 AND a1.tournament_id = m.tournament_id
    LEFT JOIN public.americano_participants a2 ON a2.id = m.team_a_p2 AND a2.tournament_id = m.tournament_id
    LEFT JOIN public.americano_participants b1 ON b1.id = m.team_b_p1 AND b1.tournament_id = m.tournament_id
    LEFT JOIN public.americano_participants b2 ON b2.id = m.team_b_p2 AND b2.tournament_id = m.tournament_id
    WHERE m.tournament_id = NEW.id AND (a1.id IS NULL OR a2.id IS NULL OR b1.id IS NULL OR b2.id IS NULL);
    IF v_invalid_player_links > 0 THEN RAISE EXCEPTION 'Americano kan ikke afsluttes: % kamp(e) refererer til ugyldige deltagere.', v_invalid_player_links; END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.recalc_americano_profile_stats(p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_ids uuid[];
  w int;
  l int;
  d int;
  p int;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE(array_agg(ap.id), '{}'), (count(DISTINCT ap.tournament_id) FILTER (WHERE t.status = 'completed'))::int
    INTO v_ids, p
  FROM public.americano_participants ap
  JOIN public.americano_tournaments t ON t.id = ap.tournament_id
  WHERE ap.user_id = p_user_id AND t.status <> 'cancelled';

  SELECT (count(*) FILTER (WHERE x.mine > x.theirs))::int, (count(*) FILTER (WHERE x.mine < x.theirs))::int,
         (count(*) FILTER (WHERE x.mine = x.theirs))::int
    INTO w, l, d
  FROM (
    SELECT m.team_a_score AS mine, m.team_b_score AS theirs FROM public.americano_matches m
    WHERE (m.team_a_p1 = ANY (v_ids) OR m.team_a_p2 = ANY (v_ids)) AND m.team_a_score IS NOT NULL AND m.team_b_score IS NOT NULL
    UNION ALL
    SELECT m.team_b_score, m.team_a_score FROM public.americano_matches m
    WHERE (m.team_b_p1 = ANY (v_ids) OR m.team_b_p2 = ANY (v_ids)) AND m.team_a_score IS NOT NULL AND m.team_b_score IS NOT NULL
  ) x;

  UPDATE public.profiles
  SET americano_wins = w, americano_losses = l, americano_draws = d, americano_played = p
  WHERE id = p_user_id
    AND (americano_wins, americano_losses, americano_draws, americano_played) IS DISTINCT FROM (w, l, d, p);
END;
$function$;

CREATE OR REPLACE FUNCTION public.my_group_chats()
 RETURNS TABLE(kind text, id uuid, name text, format text, day date, start_time text, court_name text, last_message jsonb, unread integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  WITH me AS (
    SELECT auth.uid() AS uid
  ),
  waiting AS (
    SELECT coalesce(n.match_id, n.entity_id) AS about, count(*)::integer AS amount
    FROM public.notifications n
    WHERE n.user_id = (SELECT uid FROM me) AND n.type = 'match_chat' AND n.read = false
    GROUP BY 1
  )
  SELECT 'kamp', m.id, NULL::text, NULL::text, m.date, m.time, m.court_name,
         to_jsonb(last), coalesce(w.amount, 0)
  FROM public.match_players mp
  JOIN public.matches m ON m.id = mp.match_id
  CROSS JOIN LATERAL (
    SELECT x.id, x.sender_id, x.sender_name, x.content, x.created_at
    FROM public.match_messages x
    WHERE x.match_id = m.id
    ORDER BY x.created_at DESC
    LIMIT 1
  ) last
  LEFT JOIN waiting w ON w.about = m.id
  WHERE mp.user_id = (SELECT uid FROM me)
    AND m.date >= current_date - 60
    AND lower(coalesce(m.status, 'open')) <> 'cancelled'
  UNION ALL
  SELECT 'turnering', t.id, t.name, t.format, t.tournament_date, t.time_slot,
         coalesce(nullif(btrim(c.name), ''), t.court_name), to_jsonb(last), coalesce(w.amount, 0)
  FROM public.americano_tournaments t
  LEFT JOIN public.courts c ON c.id = t.court_id
  CROSS JOIN LATERAL (
    SELECT x.id, x.sender_id, x.sender_name, x.content, x.created_at
    FROM public.americano_messages x
    WHERE x.tournament_id = t.id
    ORDER BY x.created_at DESC
    LIMIT 1
  ) last
  LEFT JOIN waiting w ON w.about = t.id
  WHERE t.tournament_date >= current_date - 60
    AND t.status <> 'cancelled'
    AND (
      t.creator_id = (SELECT uid FROM me)
      OR EXISTS (
        SELECT 1 FROM public.americano_participants ap
        WHERE ap.tournament_id = t.id AND ap.user_id = (SELECT uid FROM me)
      )
    )
  UNION ALL
  SELECT 'hold', last.team_id, NULL::text, NULL::text, NULL::date, NULL::text, NULL::text,
         NULL::jsonb, w.amount
  FROM waiting w
  CROSS JOIN LATERAL (
    SELECT x.team_id
    FROM public.league_team_messages x
    WHERE x.league_id = w.about AND x.sender_id <> (SELECT uid FROM me)
    ORDER BY x.created_at DESC
    LIMIT 1
  ) last
  WHERE EXISTS (
    SELECT 1 FROM public.league_teams lt
    WHERE lt.league_id = w.about
      AND (SELECT uid FROM me) IN (lt.player1_id, lt.player2_id)
  );
$function$;

CREATE OR REPLACE FUNCTION public.admin_delete_americano(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_t record;
  v_players uuid[];
  v_player uuid;
  v_notices jsonb := '[]'::jsonb;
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
  ELSIF v_t.status <> 'cancelled' THEN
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
$function$;

CREATE FUNCTION public.close_americano_without_result(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_t public.americano_tournaments%ROWTYPE;
  v_who text;
  v_player uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  SELECT * INTO v_t FROM public.americano_tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_not_found');
  END IF;
  IF NOT public._americano_is_host(v_t.creator_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_creator');
  END IF;
  -- To tryk, eller et svar, der blev væk på dårligt net.
  IF v_t.status = 'cancelled' THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  IF v_t.status = 'completed' THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_completed');
  END IF;
  IF v_t.status <> 'playing' THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_not_playing');
  END IF;

  UPDATE public.americano_tournaments SET status = 'cancelled', updated_at = now() WHERE id = p_tournament_id;

  -- De kampe, der er spillet, tæller ikke længere. Samme rækkefølge som i trg_americano_match_recalc_stats.
  FOR v_player IN
    SELECT ap.user_id FROM public.americano_participants ap
    WHERE ap.tournament_id = p_tournament_id AND ap.user_id IS NOT NULL
    ORDER BY ap.user_id
  LOOP
    PERFORM public.recalc_americano_profile_stats(v_player);
  END LOOP;

  -- Der er ikke mere at gøre ved det, turneringen har sendt før.
  UPDATE public.notifications SET read = true
  WHERE entity_id = p_tournament_id AND read = false
    AND type IN ('americano_invite', 'americano_full', 'americano_spot_open', 'americano_started', 'tournament_reminder', 'match_chat');

  IF v_t.creator_id = v_uid THEN
    SELECT nullif(split_part(btrim(coalesce(full_name, name, '')), ' ', 1), '') INTO v_who FROM public.profiles WHERE id = v_uid;
    v_who := coalesce(v_who, 'Opretteren');
  ELSE
    v_who := 'En admin';
  END IF;
  -- entity_id er tom, for der er ingen side at åbne. emailed_at udfyldt = ingen mail (se get_due_match_emails).
  INSERT INTO public.notifications (user_id, type, title, body, entity_type, entity_id, read, emailed_at)
  SELECT x.user_id, 'americano_cancelled', 'Turneringen er lukket',
         v_who || ' har lukket "'
           || coalesce(nullif(btrim(v_t.name), ''), CASE v_t.format WHEN 'mexicano' THEN 'Mexicano' ELSE 'Americano' END)
           || '" uden resultat. Den tæller ikke med nogen steder.',
         'americano', NULL, false, now()
  FROM (
    SELECT ap.user_id FROM public.americano_participants ap WHERE ap.tournament_id = p_tournament_id
    UNION
    SELECT v_t.creator_id
  ) x
  WHERE x.user_id IS NOT NULL AND x.user_id <> v_uid;

  RETURN jsonb_build_object('success', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.close_americano_without_result(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_americano_without_result(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
