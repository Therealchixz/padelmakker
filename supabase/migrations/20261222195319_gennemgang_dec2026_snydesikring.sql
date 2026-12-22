-- =============================================================================
-- Gennemgang dec. 2026: resultater, kampe og profiler kan ikke snydes
-- =============================================================================
--  1. match_results: en spiller kunne selv indsaette et allerede bekraeftet resultat
--     (og faa ELO) eller skrive forkerte spillere paa holdene. Nu bestemmer databasen,
--     hvem der stod paa holdene, og et nyt resultat er altid ubekraeftet.
--  2. match_players/matches: man kan ikke slette sig selv eller kampen vaek, naar den er
--     i gang, spillet eller har et resultat.
--  3. leave_match/kick_player_from_match: en aflyst kamp kan ikke genaabnes, og den der
--     har vaeret med laengst, overtager kampen (foer: tilfaeldig).
--  4. approve_match_join_request: kun kampe, der stadig er aabne.
--  5. Kampe og resultater kan kun laeses, naar man er logget ind.
--  6. Udelukkede brugere kan ikke skrive i kamp- og holdchat.
--  7. Liga: kun admin opretter, invitationer skal accepteres af makkeren, og et
--     indberettet resultat kan ikke aendres af spillerne bagefter.
--  8. Profilens sejre, nederlag og stime er beskyttet ligesom ELO.
--  9. admin_delete_user: rydder ogsaa bookinger og "startet af" (som delete_my_account).
-- =============================================================================

-- --- 1. Resultater ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_match_result_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_status text;
  v_team1 uuid[];
  v_team2 uuid[];
BEGIN
  -- SECURITY DEFINER-funktioner koerer som ejeren og skal kunne alt.
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF public.is_admin() THEN
    RETURN NEW;
  END IF;

  SELECT lower(coalesce(m.status, 'open')) INTO v_status
  FROM public.matches m WHERE m.id = NEW.match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kampen findes ikke længere';
  END IF;
  IF v_status IN ('completed', 'cancelled') THEN
    RAISE EXCEPTION 'Kampen er allerede afsluttet eller aflyst';
  END IF;

  -- Gaester har ingen konto (user_id er tom) og staar som NULL.
  SELECT array_agg(mp.user_id ORDER BY mp.joined_at NULLS LAST, mp.id)
  INTO v_team1 FROM public.match_players mp WHERE mp.match_id = NEW.match_id AND mp.team = 1;
  SELECT array_agg(mp.user_id ORDER BY mp.joined_at NULLS LAST, mp.id)
  INTO v_team2 FROM public.match_players mp WHERE mp.match_id = NEW.match_id AND mp.team = 2;

  NEW.team1_player1_id := v_team1[1];
  NEW.team1_player2_id := v_team1[2];
  NEW.team2_player1_id := v_team2[1];
  NEW.team2_player2_id := v_team2[2];
  NEW.confirmed := false;
  NEW.confirmed_by := NULL;
  NEW.created_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_match_result_insert ON public.match_results;
CREATE TRIGGER trg_guard_match_result_insert
  BEFORE INSERT ON public.match_results
  FOR EACH ROW EXECUTE FUNCTION public.guard_match_result_insert();

-- --- 2. Sletning af spillere og kampe ---------------------------------------------
DROP POLICY IF EXISTS match_players_delete_self_or_creator ON public.match_players;
CREATE POLICY match_players_delete_self_or_creator ON public.match_players
  FOR DELETE TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_players.match_id
        AND (
          (match_players.user_id = (SELECT auth.uid())
            AND lower(coalesce(m.status, 'open')) IN ('open', 'full'))
          OR (m.creator_id = (SELECT auth.uid())
            AND lower(coalesce(m.status, 'open')) <> 'completed'
            AND NOT EXISTS (SELECT 1 FROM public.match_results r WHERE r.match_id = m.id))
        )
    )
  );

DROP POLICY IF EXISTS matches_delete_by_creator_or_admin ON public.matches;
CREATE POLICY matches_delete_by_creator_or_admin ON public.matches
  FOR DELETE TO authenticated
  USING (
    public.is_admin()
    OR (creator_id = (SELECT auth.uid())
      AND lower(coalesce(status, 'open')) IN ('open', 'full', 'cancelled'))
  );

CREATE OR REPLACE FUNCTION public.guard_matches_client_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  -- SECURITY DEFINER-funktioner kører som ejeren og skal kunne alt.
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.creator_id IS DISTINCT FROM OLD.creator_id THEN
    RAISE EXCEPTION 'Kampens opretter kan ikke ændres';
  END IF;

  -- En afsluttet kamp har fået ELO tildelt og er lukket for klient-skrivninger.
  IF OLD.status = 'completed' THEN
    RAISE EXCEPTION 'Afsluttet kamp kan ikke ændres';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND NEW.status IN ('completed', 'cancelled')
     AND auth.uid() IS DISTINCT FROM OLD.creator_id THEN
    RAISE EXCEPTION 'Kun kampens opretter kan afslutte eller aflyse kampen';
  END IF;

  -- Er resultatet tastet, kan kampen ikke aflyses for at slippe for det.
  IF NEW.status IS DISTINCT FROM OLD.status
     AND NEW.status = 'cancelled'
     AND EXISTS (SELECT 1 FROM public.match_results r WHERE r.match_id = OLD.id) THEN
    RAISE EXCEPTION 'Kampen har et resultat og kan ikke aflyses';
  END IF;

  RETURN NEW;
END;
$function$;

-- --- 3. Forlad kamp / fjern spiller -----------------------------------------------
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
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT m.creator_id, lower(coalesce(m.status, 'open'))
  INTO v_creator_id, v_status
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

  -- Ens egne gaester gaar med ud.
  DELETE FROM public.match_players
  WHERE match_id = p_match_id
    AND (user_id = v_caller OR (is_guest AND added_by = v_caller));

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

    RETURN jsonb_build_object(
      'success', true,
      'cancelled', false,
      'remaining', v_remaining,
      'creator_transferred', true,
      'new_creator_id', v_new_creator
    );
  END IF;

  UPDATE public.matches
  SET status = 'open', current_players = v_remaining
  WHERE id = p_match_id;

  RETURN jsonb_build_object(
    'success', true,
    'cancelled', false,
    'remaining', v_remaining,
    'creator_transferred', false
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
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  v_is_admin := COALESCE(public.is_user_admin_verified(v_caller), public.is_admin(), false);

  SELECT m.creator_id, lower(coalesce(m.status, 'open'))
  INTO v_creator_id, v_status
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

  INSERT INTO public.notifications (user_id, type, title, body, match_id, read)
  VALUES (
    p_target_user_id,
    'match_cancelled',
    'Du er fjernet fra kampen ❌',
    'En admin/opretter har fjernet dig fra kampen.',
    p_match_id,
    false
  );

  v_was_creator := (v_creator_id = p_target_user_id);

  DELETE FROM public.match_players
  WHERE match_id = p_match_id
    AND (user_id = p_target_user_id OR (is_guest AND added_by = p_target_user_id));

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

  RETURN jsonb_build_object(
    'success', true,
    'cancelled', false,
    'remaining', v_remaining,
    'creator_transferred', v_was_creator,
    'new_creator_id', v_new_creator
  );
END;
$function$;

-- --- 4. Godkend tilmelding --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_match_join_request(
  p_request_id UUID,
  p_match_id   UUID,
  p_user_id    UUID,
  p_user_name  TEXT,
  p_user_emoji TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_creator_id UUID;
  v_t1         INT;
  v_t2         INT;
  v_team_num   INT;
  v_new_count  INT;
  v_req_status text;
  v_match_status text;
  v_on_team    INT;
BEGIN
  SELECT status
  INTO v_req_status
  FROM public.match_join_requests
  WHERE id = p_request_id
    AND match_id = p_match_id
    AND user_id = p_user_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_request');
  END IF;

  IF lower(coalesce(v_req_status, '')) <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'request_not_pending');
  END IF;

  SELECT creator_id, lower(coalesce(status, 'open'))
  INTO v_creator_id, v_match_status
  FROM public.matches
  WHERE id = p_match_id
  FOR UPDATE;

  IF v_creator_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;
  IF v_creator_id <> auth.uid() AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_creator');
  END IF;
  -- Man kan ikke lukkes ind i en kamp, der er i gang, spillet eller aflyst.
  IF v_match_status NOT IN ('open', 'full') THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_open');
  END IF;

  IF to_regprocedure('public._rpc_rate_limit_or_raise(text,integer,integer)') IS NOT NULL THEN
    PERFORM public._rpc_rate_limit_or_raise('approve_join', 60, 3600);
  END IF;

  UPDATE match_join_requests
  SET status = 'approved'
  WHERE id = p_request_id
    AND match_id = p_match_id
    AND user_id = p_user_id
    AND lower(coalesce(status, '')) = 'pending';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'request_not_pending');
  END IF;

  SELECT COUNT(*) INTO v_t1 FROM match_players WHERE match_id = p_match_id AND team = 1;
  SELECT COUNT(*) INTO v_t2 FROM match_players WHERE match_id = p_match_id AND team = 2;

  IF v_t1 >= 2 AND v_t2 >= 2 THEN
    UPDATE match_join_requests
    SET status = 'pending'
    WHERE id = p_request_id;
    RETURN jsonb_build_object('success', false, 'error', 'match_full');
  END IF;

  v_team_num := CASE WHEN v_t1 <= v_t2 THEN 1 ELSE 2 END;

  IF (v_team_num = 1 AND v_t1 >= 2) OR (v_team_num = 2 AND v_t2 >= 2) THEN
    v_team_num := CASE WHEN v_team_num = 1 THEN 2 ELSE 1 END;
  END IF;

  IF (v_team_num = 1 AND v_t1 >= 2) OR (v_team_num = 2 AND v_t2 >= 2) THEN
    UPDATE match_join_requests
    SET status = 'pending'
    WHERE id = p_request_id;
    RETURN jsonb_build_object('success', false, 'error', 'team_full', 'team', v_team_num);
  END IF;

  INSERT INTO match_players (match_id, user_id, user_name, user_email, user_emoji, team)
  VALUES (p_match_id, p_user_id, p_user_name, '', COALESCE(p_user_emoji, '🎾'), v_team_num)
  ON CONFLICT DO NOTHING;

  SELECT team INTO v_on_team
  FROM match_players
  WHERE match_id = p_match_id AND user_id = p_user_id;

  IF NOT FOUND THEN
    UPDATE match_join_requests
    SET status = 'pending'
    WHERE id = p_request_id;
    RETURN jsonb_build_object('success', false, 'error', 'insert_failed');
  END IF;

  SELECT COUNT(*) INTO v_t1 FROM match_players WHERE match_id = p_match_id AND team = 1;
  SELECT COUNT(*) INTO v_t2 FROM match_players WHERE match_id = p_match_id AND team = 2;

  IF v_t1 > 2 OR v_t2 > 2 THEN
    DELETE FROM match_players
    WHERE match_id = p_match_id AND user_id = p_user_id;
    UPDATE match_join_requests
    SET status = 'pending'
    WHERE id = p_request_id;
    RETURN jsonb_build_object('success', false, 'error', 'team_full', 'team', v_team_num);
  END IF;

  SELECT COUNT(*) INTO v_new_count FROM match_players WHERE match_id = p_match_id;

  IF v_t1 >= 2 AND v_t2 >= 2 THEN
    UPDATE matches SET status = 'full', current_players = v_new_count, seeking_player = false WHERE id = p_match_id;
  ELSE
    UPDATE matches SET current_players = v_new_count WHERE id = p_match_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'team', v_on_team);
END;
$$;

-- --- 5. Kun for dem, der er logget ind --------------------------------------------
DROP POLICY IF EXISTS "Alle kan se kampe" ON public.matches;
CREATE POLICY "Alle kan se kampe" ON public.matches
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Alle kan se resultater" ON public.match_results;
CREATE POLICY "Alle kan se resultater" ON public.match_results
  FOR SELECT TO authenticated USING (true);

-- --- 6. Udelukkede brugere og chat ------------------------------------------------
DROP POLICY IF EXISTS match_messages_insert_participants ON public.match_messages;
CREATE POLICY match_messages_insert_participants ON public.match_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = (SELECT auth.uid())
    AND char_length(btrim(content)) BETWEEN 1 AND 1000
    AND NOT public.is_banned()
    AND EXISTS (
      SELECT 1 FROM public.match_players mp
      WHERE mp.match_id = match_messages.match_id AND mp.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS league_team_messages_insert ON public.league_team_messages;
CREATE POLICY league_team_messages_insert ON public.league_team_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = (SELECT auth.uid())
    AND char_length(btrim(content)) BETWEEN 1 AND 1000
    AND NOT public.is_banned()
    AND public.is_league_participant(league_id)
  );

-- --- 7. Liga ----------------------------------------------------------------------
DROP POLICY IF EXISTS leagues_insert ON public.leagues;
CREATE POLICY leagues_insert ON public.leagues
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_admin_role()));

DROP POLICY IF EXISTS league_teams_insert ON public.league_teams;
CREATE POLICY league_teams_insert ON public.league_teams
  FOR INSERT TO authenticated
  WITH CHECK (
    player1_id = (SELECT auth.uid())
    AND player2_id <> player1_id
    AND status = 'pending'
    AND NOT public.is_banned()
    AND EXISTS (
      SELECT 1 FROM public.leagues l
      WHERE l.id = league_teams.league_id AND lower(coalesce(l.status, '')) = 'registration'
    )
  );

CREATE OR REPLACE FUNCTION public.guard_league_teams_client_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') OR public.has_admin_role() THEN
    RETURN NEW;
  END IF;
  -- Makkeren kan kun svare ja til invitationen.
  IF (to_jsonb(NEW) - 'status') IS DISTINCT FROM (to_jsonb(OLD) - 'status')
     OR NEW.status IS DISTINCT FROM 'ready' THEN
    RAISE EXCEPTION 'Holdet kan ikke ændres';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_league_teams_client_update ON public.league_teams;
CREATE TRIGGER trg_guard_league_teams_client_update
  BEFORE UPDATE ON public.league_teams
  FOR EACH ROW EXECUTE FUNCTION public.guard_league_teams_client_update();

CREATE OR REPLACE FUNCTION public.guard_league_matches_client_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') OR public.has_admin_role() THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM public.leagues l WHERE l.id = OLD.league_id AND l.created_by = v_uid) THEN
    RETURN NEW;
  END IF;
  IF OLD.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'Resultatet er allerede indberettet';
  END IF;
  IF (to_jsonb(NEW) - ARRAY['winner_id', 'score_text', 'status', 'reported_by'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['winner_id', 'score_text', 'status', 'reported_by'])
     OR NEW.status IS DISTINCT FROM 'reported'
     OR NEW.reported_by IS DISTINCT FROM v_uid
     OR NEW.winner_id IS NULL
     OR (NEW.winner_id IS DISTINCT FROM NEW.team1_id AND NEW.winner_id IS DISTINCT FROM NEW.team2_id) THEN
    RAISE EXCEPTION 'Ugyldig ændring af ligakampen';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_league_matches_client_update ON public.league_matches;
CREATE TRIGGER trg_guard_league_matches_client_update
  BEFORE UPDATE ON public.league_matches
  FOR EACH ROW EXECUTE FUNCTION public.guard_league_matches_client_update();

-- --- 8. Beskyttede profil-tal (og den samme trigger laa to gange) -----------------
CREATE OR REPLACE FUNCTION public.protect_elo_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.role := 'player';
    NEW.elo_rating := 1000;
    NEW.games_played := 0;
    NEW.games_won := 0;
    NEW.americano_elo_rating := 1000;
    NEW.americano_played := 0;
    NEW.games_lost := 0;
    NEW.best_streak := 0;
    NEW.current_streak := 0;
    NEW.americano_wins := 0;
    NEW.americano_losses := 0;
    NEW.americano_draws := 0;
    NEW.is_banned := false;
    NEW.ban_reason := NULL;
    NEW.phone_verification_exempt := false;
    RETURN NEW;
  END IF;

  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  IF
    NEW.elo_rating IS DISTINCT FROM OLD.elo_rating
    OR NEW.games_played IS DISTINCT FROM OLD.games_played
    OR NEW.games_won IS DISTINCT FROM OLD.games_won
    OR NEW.americano_elo_rating IS DISTINCT FROM OLD.americano_elo_rating
    OR NEW.americano_played IS DISTINCT FROM OLD.americano_played
    OR NEW.games_lost IS DISTINCT FROM OLD.games_lost
    OR NEW.best_streak IS DISTINCT FROM OLD.best_streak
    OR NEW.current_streak IS DISTINCT FROM OLD.current_streak
    OR NEW.americano_wins IS DISTINCT FROM OLD.americano_wins
    OR NEW.americano_losses IS DISTINCT FROM OLD.americano_losses
    OR NEW.americano_draws IS DISTINCT FROM OLD.americano_draws
    OR NEW.role IS DISTINCT FROM OLD.role
    OR NEW.is_banned IS DISTINCT FROM OLD.is_banned
    OR NEW.ban_reason IS DISTINCT FROM OLD.ban_reason
    OR NEW.phone_verification_exempt IS DISTINCT FROM OLD.phone_verification_exempt
  THEN
    RAISE EXCEPTION 'Protected profile fields cannot be changed directly';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_protect_elo_fields ON public.profiles;

-- --- 9. Admin sletter en bruger ---------------------------------------------------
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
  IF to_regclass('public.matches') IS NOT NULL THEN EXECUTE 'UPDATE public.matches SET started_by = NULL WHERE started_by = $1' USING p_user_id; END IF;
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
  IF to_regclass('public.bookings') IS NOT NULL THEN EXECUTE 'DELETE FROM public.bookings WHERE user_id = $1' USING p_user_id; END IF;
  IF to_regclass('public.court_slots') IS NOT NULL THEN EXECUTE 'UPDATE public.court_slots SET booked_by = NULL WHERE booked_by = $1' USING p_user_id; END IF;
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

-- --- Rettigheder ------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.guard_match_result_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_league_teams_client_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_league_matches_client_update() FROM PUBLIC, anon, authenticated;
