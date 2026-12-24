-- Ejeren 24. dec. 2026: "Ja" til, at spillede kampe bliver stående med "Slettet spiller",
-- når nogen sletter sin konto.
--
-- Før slettede delete_my_account alle kampe, man havde oprettet eller spillet i, også for
-- medspillerne, som mistede ELO, kampe og sejre fra dem. Nu bliver det, der er spillet
-- færdigt, stående uden noget om den slettede:
--
--   * 2v2: afsluttede kampe (status 'completed')
--   * Americano/Mexicano: turneringer, der er afsluttet eller i gang (en turnering i gang kan
--     spilles færdig; har den slettede selv oprettet den, slettes den som før)
--   * Liga: hold, der har mindst ét indberettet resultat i en liga, der er gået i gang
--
-- Pladsen får user_id NULL og navnet "Slettet spiller"; mail, emoji og billede ryddes, og navnet
-- ryddes i medspillernes notifikationer om de kampe, der bliver stående.
-- Alt andet (kommende kampe, beskeder, profil, egen ELO-historik) slettes som før.
-- Admins egen sletning (admin_delete_user) er ikke ændret.
--
-- Migrationen sletter ingen data. Den gør fire kolonner valgfri og låser dem samtidig, så
-- de kun kan være tomme for en slettet spiller.

-- --- 1. Pladsen må stå uden konto, men kun som "Slettet spiller" ---------------
ALTER TABLE public.americano_participants ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.americano_tournaments ALTER COLUMN creator_id DROP NOT NULL;
ALTER TABLE public.league_teams ALTER COLUMN player1_id DROP NOT NULL;
ALTER TABLE public.league_teams ALTER COLUMN player2_id DROP NOT NULL;

ALTER TABLE public.americano_participants DROP CONSTRAINT IF EXISTS americano_participants_deleted_player_check;
ALTER TABLE public.americano_participants ADD CONSTRAINT americano_participants_deleted_player_check
  CHECK (user_id IS NOT NULL OR display_name = 'Slettet spiller');

ALTER TABLE public.americano_tournaments DROP CONSTRAINT IF EXISTS americano_tournaments_deleted_creator_check;
ALTER TABLE public.americano_tournaments ADD CONSTRAINT americano_tournaments_deleted_creator_check
  CHECK (creator_id IS NOT NULL OR status = 'completed');

ALTER TABLE public.league_teams DROP CONSTRAINT IF EXISTS league_teams_deleted_player_check;
ALTER TABLE public.league_teams ADD CONSTRAINT league_teams_deleted_player_check
  CHECK (
    (player1_id IS NOT NULL OR player1_name = 'Slettet spiller')
    AND (player2_id IS NOT NULL OR player2_name = 'Slettet spiller')
  );

-- --- 2. Holdnavne: "Anna & Bo" må ikke afsløre, hvem der er slettet -------------
CREATE OR REPLACE FUNCTION public._team_name_without_player(p_team_name text, p_full_name text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_full text := btrim(COALESCE(p_full_name, ''));
  v_part text;
  v_out text := p_team_name;
BEGIN
  -- Først hele navnet, så fornavnet alene.
  FOREACH v_part IN ARRAY ARRAY[v_full, split_part(v_full, ' ', 1)] LOOP
    IF length(v_part) >= 2 THEN
      v_out := regexp_replace(
        v_out,
        '(^|[^[:alnum:]])' || regexp_replace(v_part, '([^[:alnum:][:space:]])', '\\\1', 'g') || '(?![[:alnum:]])',
        '\1Slettet spiller',
        'gi'
      );
    END IF;
  END LOOP;
  RETURN v_out;
END;
$$;

REVOKE ALL ON FUNCTION public._team_name_without_player(text, text) FROM PUBLIC, anon, authenticated;

-- --- 3. Slet min konto ----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_my_account(p_confirm text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
SET row_security = off
AS $$
DECLARE
  c_gone constant text := 'Slettet spiller';
  v_uid uuid := auth.uid();
  v_role text;
  v_full_name text;
  v_mids uuid[];
  v_keep uuid[];
  v_deleted_matches integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'Ikke logget ind');
  END IF;
  IF upper(btrim(COALESCE(p_confirm, ''))) <> 'SLET' THEN
    RETURN jsonb_build_object('error', 'Skriv SLET for at bekræfte');
  END IF;
  SELECT p.role, p.full_name INTO v_role, v_full_name FROM public.profiles p WHERE p.id = v_uid;
  IF COALESCE(v_role, '') = 'admin' THEN
    RETURN jsonb_build_object('error', 'Admin-konti kan ikke slettes her');
  END IF;

  UPDATE public.league_matches SET reported_by = NULL WHERE reported_by = v_uid;

  -- 2v2: afsluttede kampe bliver stående for medspillerne, resten slettes.
  SELECT COALESCE(array_agg(m.id) FILTER (WHERE m.status = 'completed'), '{}'),
         COALESCE(array_agg(m.id) FILTER (WHERE m.status IS DISTINCT FROM 'completed'), '{}')
    INTO v_keep, v_mids
  FROM public.matches m
  WHERE m.creator_id = v_uid
     OR EXISTS (SELECT 1 FROM public.match_players mp WHERE mp.match_id = m.id AND mp.user_id = v_uid);

  UPDATE public.match_players
  SET user_id = NULL, user_name = c_gone, user_email = NULL, user_emoji = NULL
  WHERE user_id = v_uid AND match_id = ANY (v_keep);

  UPDATE public.match_results SET
    team1_player1_name  = CASE WHEN team1_player1_id = v_uid THEN c_gone ELSE team1_player1_name END,
    team1_player1_email = CASE WHEN team1_player1_id = v_uid THEN NULL ELSE team1_player1_email END,
    team1_player1_id    = NULLIF(team1_player1_id, v_uid),
    team1_player2_name  = CASE WHEN team1_player2_id = v_uid THEN c_gone ELSE team1_player2_name END,
    team1_player2_email = CASE WHEN team1_player2_id = v_uid THEN NULL ELSE team1_player2_email END,
    team1_player2_id    = NULLIF(team1_player2_id, v_uid),
    team2_player1_name  = CASE WHEN team2_player1_id = v_uid THEN c_gone ELSE team2_player1_name END,
    team2_player1_email = CASE WHEN team2_player1_id = v_uid THEN NULL ELSE team2_player1_email END,
    team2_player1_id    = NULLIF(team2_player1_id, v_uid),
    team2_player2_name  = CASE WHEN team2_player2_id = v_uid THEN c_gone ELSE team2_player2_name END,
    team2_player2_email = CASE WHEN team2_player2_id = v_uid THEN NULL ELSE team2_player2_email END,
    team2_player2_id    = NULLIF(team2_player2_id, v_uid),
    submitted_by_email  = CASE WHEN submitted_by = v_uid THEN NULL ELSE submitted_by_email END,
    submitted_by        = NULLIF(submitted_by, v_uid),
    confirmed_by        = NULLIF(confirmed_by, v_uid)
  WHERE match_id = ANY (v_keep);

  UPDATE public.matches SET creator_id = NULL WHERE creator_id = v_uid AND id = ANY (v_keep);

  IF length(btrim(COALESCE(v_full_name, ''))) >= 2 THEN
    UPDATE public.notifications
    SET title = replace(title, btrim(v_full_name), c_gone), body = replace(body, btrim(v_full_name), c_gone)
    WHERE match_id = ANY (v_keep) AND user_id <> v_uid;
  END IF;

  DELETE FROM public.match_results WHERE match_id = ANY (v_mids);
  DELETE FROM public.match_players WHERE match_id = ANY (v_mids);
  DELETE FROM public.matches WHERE id = ANY (v_mids);
  v_deleted_matches := cardinality(v_mids);

  UPDATE public.matches SET started_by = NULL WHERE started_by = v_uid;
  DELETE FROM public.elo_history WHERE user_id = v_uid;
  DELETE FROM public.notifications WHERE user_id = v_uid;
  DELETE FROM public.messages WHERE sender_id = v_uid OR receiver_id = v_uid;
  DELETE FROM public.user_blocks WHERE blocker_id = v_uid OR blocked_id = v_uid;
  DELETE FROM public.user_reports WHERE reporter_id = v_uid OR reported_id = v_uid OR resolved_by = v_uid;
  DELETE FROM public.push_subscriptions WHERE user_id = v_uid;

  -- Americano/Mexicano: det, der er spillet, bliver stående. Før forsvandt de spillede runder
  -- også for de andre, når en deltager slettede sin konto midt i en turnering.
  DELETE FROM public.americano_tournaments WHERE creator_id = v_uid AND status <> 'completed';
  UPDATE public.americano_tournaments SET creator_id = NULL WHERE creator_id = v_uid;
  UPDATE public.americano_participants ap
  SET user_id = NULL, display_name = c_gone
  FROM public.americano_tournaments t
  WHERE t.id = ap.tournament_id AND t.status IN ('playing', 'completed') AND ap.user_id = v_uid;
  DELETE FROM public.americano_participants WHERE user_id = v_uid;

  -- Liga: hold med spillede kampe bliver stående. Andre hold forsvinder med kontoen som før.
  UPDATE public.league_teams t SET
    name           = public._team_name_without_player(t.name, v_full_name),
    player1_name   = CASE WHEN t.player1_id = v_uid THEN c_gone ELSE t.player1_name END,
    player1_avatar = CASE WHEN t.player1_id = v_uid THEN NULL ELSE t.player1_avatar END,
    player1_id     = NULLIF(t.player1_id, v_uid),
    player2_name   = CASE WHEN t.player2_id = v_uid THEN c_gone ELSE t.player2_name END,
    player2_avatar = CASE WHEN t.player2_id = v_uid THEN NULL ELSE t.player2_avatar END,
    player2_id     = NULLIF(t.player2_id, v_uid)
  WHERE (t.player1_id = v_uid OR t.player2_id = v_uid)
    AND EXISTS (
      SELECT 1 FROM public.league_matches lm
      WHERE (lm.team1_id = t.id OR lm.team2_id = t.id) AND lm.status = 'reported'
    );
  UPDATE public.leagues SET created_by = NULL WHERE created_by = v_uid;

  IF to_regclass('public.league_participants') IS NOT NULL THEN EXECUTE 'DELETE FROM public.league_participants WHERE user_id = $1' USING v_uid; END IF;
  IF to_regclass('public.bookings') IS NOT NULL THEN EXECUTE 'DELETE FROM public.bookings WHERE user_id = $1' USING v_uid; END IF;
  IF to_regclass('public.court_slots') IS NOT NULL THEN EXECUTE 'UPDATE public.court_slots SET booked_by = NULL WHERE booked_by = $1' USING v_uid; END IF;

  -- GDPR: kun hvornår og hvorfor (ingen persondata).
  INSERT INTO public.deleted_players_archive (deleted_by, reason) VALUES (NULL, 'self_delete');

  DELETE FROM public.profiles WHERE id = v_uid;
  DELETE FROM auth.users WHERE id = v_uid;

  RETURN jsonb_build_object('success', true, 'deleted_matches', v_deleted_matches, 'kept_matches', cardinality(v_keep));
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account(text) TO authenticated;

-- --- 4. En turnering med en slettet deltager kan gøres færdig --------------------
-- Uændret bortset fra v_distinct_participants: en slettet spiller har ingen konto at tælle,
-- så pladsens eget id bruges. Uden det ville afslutningen melde "duplikerede brugere".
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
    IF NOT public.americano_match_count_is_valid(v_participants, NEW.opponent_passes, COALESCE(NEW.courts_per_round, 1), v_matches) THEN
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
