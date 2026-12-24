-- Americano/Mexicano, der ikke kan gå i stå på banen (ejeren 24. dec. 2026):
--
-- 1. Databasen laver selv den næste Mexicano-runde, når det sidste resultat i runden er skrevet
--    ind. Før skete det kun, når den, der havde oprettet turneringen, havde siden åben.
--    De bedste mødes på bane 1, ingen sidder over to gange i træk, når det kan undgås, og man
--    får en ny makker, når man lige har spillet med den samme.
-- 2. Turneringen starter i ét hug, også når der er kommet færre, end der er pladser til.
--    Er intet resultat skrevet ind, kan starten fortrydes.
-- 3. Løber tiden ud, kan turneringen slutte før den sidste runde. Har alle ikke spillet lige
--    mange kampe, afgøres den på point pr. kamp.
-- 4. Må en spiller stoppe, bliver resten af runderne lagt om til dem, der er tilbage.
-- 5. Er ingen på banen på appen, kan en anden, der er med, skrive resultatet ind. Når alt er
--    spillet, kan alle, der er med, afslutte turneringen.

ALTER TABLE public.americano_tournaments ADD COLUMN IF NOT EXISTS ended_early boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.americano_tournaments.ended_early IS 'Sluttede, før alle runder var spillet (tiden løb ud).';

ALTER TABLE public.americano_tournaments ADD COLUMN IF NOT EXISTS before_start jsonb;
COMMENT ON COLUMN public.americano_tournaments.before_start IS 'Pladser, baner og runder, som de var før start, så starten kan fortrydes.';

ALTER TABLE public.americano_participants ADD COLUMN IF NOT EXISTS stopped boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.americano_participants.stopped IS 'Måtte stoppe undervejs og er ikke med i de næste runder.';

-- ── Hjælpere ────────────────────────────────────────────────────────────────────────────

-- Opretteren eller en admin.
CREATE OR REPLACE FUNCTION public._americano_is_host(p_creator_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (p_creator_id IS NOT DISTINCT FROM auth.uid() OR coalesce(public.is_admin(), false));
$function$;

-- Så mange runder skal der spilles. En Americano fra før 24. dec. 2026 har ikke noget valgt antal,
-- men alle dens runder ligger der fra starten.
CREATE OR REPLACE FUNCTION public._americano_total_rounds(p_tournament_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
  SELECT CASE
    WHEN t.rounds IS NOT NULL THEN t.rounds
    WHEN t.format = 'mexicano' THEN
      (CASE WHEN p.n % 4 = 0 THEN p.n - 1 ELSE p.n END) * CASE WHEN t.opponent_passes = 2 THEN 2 ELSE 1 END
    ELSE coalesce((SELECT max(m.round_number) FROM public.americano_matches m WHERE m.tournament_id = t.id), 0)
  END
  FROM public.americano_tournaments t
  CROSS JOIN LATERAL (
    SELECT count(*)::int AS n FROM public.americano_participants ap WHERE ap.tournament_id = t.id
  ) p
  WHERE t.id = p_tournament_id;
$function$;

-- Kampe, point og seneste runde for hver spiller, ud fra de resultater, der er skrevet ind.
CREATE OR REPLACE FUNCTION public._americano_standing(p_tournament_id uuid)
 RETURNS TABLE(participant_id uuid, games integer, points integer, last_round integer, draw text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
  SELECT ap.id, count(g.score)::int, coalesce(sum(g.score), 0)::int, coalesce(max(g.round_number), 0)::int,
    md5(ap.tournament_id::text || ap.id::text)
  FROM public.americano_participants ap
  LEFT JOIN (
    SELECT s.player_id, s.score, m.round_number
    FROM public.americano_matches m
    CROSS JOIN LATERAL (VALUES
      (m.team_a_p1, m.team_a_score), (m.team_a_p2, m.team_a_score),
      (m.team_b_p1, m.team_b_score), (m.team_b_p2, m.team_b_score)
    ) AS s(player_id, score)
    WHERE m.tournament_id = p_tournament_id AND m.team_a_score IS NOT NULL AND m.team_b_score IS NOT NULL
  ) g ON g.player_id = ap.id
  WHERE ap.tournament_id = p_tournament_id
  GROUP BY ap.id, ap.tournament_id;
$function$;

-- Passer en plan fra appen? Rigtige runder og baner, kun spillere fra p_players, og ingen to steder
-- på én gang. Er p_everyone sand, skal alle med mindst én gang.
CREATE OR REPLACE FUNCTION public._americano_plan_ok(
  p_matches jsonb, p_players uuid[], p_from integer, p_to integer, p_courts integer, p_everyone boolean)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  WITH rows AS (
    SELECT r.round_number, r.court_index, ARRAY[r.team_a_p1, r.team_a_p2, r.team_b_p1, r.team_b_p2] AS players
    FROM jsonb_to_recordset(CASE WHEN jsonb_typeof(p_matches) = 'array' THEN p_matches ELSE '[]'::jsonb END)
      AS r(round_number int, court_index int, team_a_p1 uuid, team_a_p2 uuid, team_b_p1 uuid, team_b_p2 uuid)
  ), seats AS (
    SELECT r.round_number, u.player_id FROM rows r CROSS JOIN LATERAL unnest(r.players) AS u(player_id)
  )
  SELECT (SELECT count(*) FROM rows) = (p_to - p_from + 1) * p_courts
    AND (SELECT count(DISTINCT (round_number, court_index)) FROM rows) = (p_to - p_from + 1) * p_courts
    AND NOT EXISTS (
      SELECT 1 FROM rows
      WHERE round_number IS NULL OR round_number NOT BETWEEN p_from AND p_to
         OR court_index IS NULL OR court_index NOT BETWEEN 0 AND p_courts - 1
    )
    AND NOT EXISTS (SELECT 1 FROM seats WHERE player_id IS NULL OR NOT player_id = ANY (p_players))
    AND (SELECT count(*) = count(DISTINCT (round_number, player_id)) FROM seats)
    AND (NOT p_everyone OR (SELECT count(DISTINCT player_id) FROM seats) = cardinality(p_players));
$function$;

CREATE OR REPLACE FUNCTION public._americano_insert_plan(p_tournament_id uuid, p_matches jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
  INSERT INTO public.americano_matches (tournament_id, round_number, court_index, team_a_p1, team_a_p2, team_b_p1, team_b_p2)
  SELECT p_tournament_id, r.round_number, r.court_index, r.team_a_p1, r.team_a_p2, r.team_b_p1, r.team_b_p2
  FROM jsonb_to_recordset(p_matches)
    AS r(round_number int, court_index int, team_a_p1 uuid, team_a_p2 uuid, team_b_p1 uuid, team_b_p2 uuid);
$function$;

-- ── Mexicano: næste runde ───────────────────────────────────────────────────────────────

-- Lav næste runde, hvis alle kampe har et resultat. Turneringen låses, så to baner, der bliver
-- færdige i samme øjeblik, ikke begge tror, at den anden mangler.
CREATE OR REPLACE FUNCTION public._americano_next_round(p_tournament_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_t public.americano_tournaments%ROWTYPE;
  v_round integer;
  v_players integer;
  v_courts integer;
  v_order uuid[];
  v_four uuid[];
  v_first integer;
  v_second integer;
BEGIN
  SELECT * INTO v_t FROM public.americano_tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND OR v_t.format <> 'mexicano' OR v_t.status <> 'playing' THEN
    RETURN 0;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.americano_matches m
    WHERE m.tournament_id = p_tournament_id AND (NOT m.results_locked OR m.team_a_score IS NULL OR m.team_b_score IS NULL)
  ) THEN
    RETURN 0;
  END IF;

  SELECT coalesce(max(m.round_number), 0) + 1 INTO v_round FROM public.americano_matches m WHERE m.tournament_id = p_tournament_id;
  SELECT count(*) INTO v_players FROM public.americano_participants ap WHERE ap.tournament_id = p_tournament_id AND NOT ap.stopped;
  IF v_players < 4 OR v_round > public._americano_total_rounds(p_tournament_id) THEN
    RETURN 0;
  END IF;
  v_courts := least(greatest(coalesce(v_t.courts_per_round, 1), 1), v_players / 4);

  -- På banen: dem med færrest kampe, så dem, der har ventet længst, så dem med flest point.
  -- Fordelt på banerne efter point pr. kamp, så de bedste mødes på bane 1.
  WITH chosen AS (
    SELECT s.participant_id, s.points, s.points::numeric / greatest(s.games, 1) AS per_game, s.draw
    FROM public._americano_standing(p_tournament_id) s
    JOIN public.americano_participants ap ON ap.id = s.participant_id AND NOT ap.stopped
    ORDER BY s.games, s.last_round, s.points DESC, s.draw
    LIMIT 4 * v_courts
  )
  SELECT array_agg(c.participant_id ORDER BY c.per_game DESC, c.points DESC, c.draw) INTO v_order FROM chosen c;

  FOR c IN 0 .. v_courts - 1 LOOP
    v_four := v_order[c * 4 + 1 : c * 4 + 4];
    -- Nr. 1 og 4 mod nr. 2 og 3. Har de spillet mere sammen end 1 og 3 / 2 og 4, byttes der.
    SELECT
      count(*) FILTER (WHERE (p.a = v_four[1] AND p.b = v_four[4]) OR (p.a = v_four[4] AND p.b = v_four[1])
        OR (p.a = v_four[2] AND p.b = v_four[3]) OR (p.a = v_four[3] AND p.b = v_four[2])),
      count(*) FILTER (WHERE (p.a = v_four[1] AND p.b = v_four[3]) OR (p.a = v_four[3] AND p.b = v_four[1])
        OR (p.a = v_four[2] AND p.b = v_four[4]) OR (p.a = v_four[4] AND p.b = v_four[2]))
    INTO v_first, v_second
    FROM public.americano_matches m
    CROSS JOIN LATERAL (VALUES (m.team_a_p1, m.team_a_p2), (m.team_b_p1, m.team_b_p2)) AS p(a, b)
    WHERE m.tournament_id = p_tournament_id AND m.round_number < v_round;

    INSERT INTO public.americano_matches (tournament_id, round_number, court_index, team_a_p1, team_a_p2, team_b_p1, team_b_p2)
    VALUES (
      p_tournament_id, v_round, c, v_four[1],
      CASE WHEN v_first <= v_second THEN v_four[4] ELSE v_four[3] END,
      v_four[2],
      CASE WHEN v_first <= v_second THEN v_four[3] ELSE v_four[4] END
    );
  END LOOP;
  RETURN v_round;
END;
$function$;

CREATE OR REPLACE FUNCTION public.trg_americano_next_round()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public._americano_next_round(NEW.tournament_id);
  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS trg_americano_matches_next_round ON public.americano_matches;
CREATE TRIGGER trg_americano_matches_next_round
  AFTER UPDATE OF team_a_score, team_b_score, results_locked ON public.americano_matches
  FOR EACH ROW WHEN (NEW.results_locked) EXECUTE FUNCTION public.trg_americano_next_round();

-- ── Point på profilen ───────────────────────────────────────────────────────────────────

-- Samme tal som før, men talt ud fra spillerens egne kampe i stedet for alle kampe i databasen.
-- Der gemmes kun, når tallene er ændret.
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
  WHERE ap.user_id = p_user_id;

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

-- Kun spillerne i de kampe, der er ændret, og altid i samme rækkefølge. Ellers kan to baner, der
-- gemmer i samme øjeblik, komme til at vente på hinanden, og så afviser databasen det ene resultat.
CREATE OR REPLACE FUNCTION public.trg_americano_match_recalc_stats()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE uid uuid;
BEGIN
  FOR uid IN
    SELECT DISTINCT ap.user_id
    FROM changed_rows c
    JOIN public.americano_participants ap ON ap.id IN (c.team_a_p1, c.team_a_p2, c.team_b_p1, c.team_b_p2)
    WHERE ap.user_id IS NOT NULL AND (TG_OP = 'UPDATE' OR c.team_a_score IS NOT NULL)
    ORDER BY ap.user_id
  LOOP PERFORM public.recalc_americano_profile_stats(uid); END LOOP;
  RETURN NULL;
END;
$function$;

-- ── Start og fortryd start ──────────────────────────────────────────────────────────────

-- p_matches er planen for en Americano, lagt af appen. En Mexicano får sin første runde her.
CREATE OR REPLACE FUNCTION public.start_americano_tournament(p_tournament_id uuid, p_rounds integer, p_matches jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_t public.americano_tournaments%ROWTYPE;
  v_players uuid[];
  v_waiting integer;
  v_n integer;
BEGIN
  SELECT * INTO v_t FROM public.americano_tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_not_found');
  END IF;
  IF NOT public._americano_is_host(v_t.creator_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_creator');
  END IF;
  -- To tryk, eller et svar, der blev væk på dårligt net: den er i gang, som den skal være.
  IF v_t.status = 'playing' THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  IF v_t.status <> 'registration' THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_completed');
  END IF;

  SELECT array_agg(ap.id), count(*) FILTER (WHERE NOT ap.accepted), count(*)
  INTO v_players, v_waiting, v_n
  FROM public.americano_participants ap WHERE ap.tournament_id = p_tournament_id;
  IF v_waiting > 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'players_not_answered');
  END IF;
  IF v_n NOT BETWEEN 4 AND 16 THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_player_count');
  END IF;
  IF p_rounds IS NULL OR p_rounds NOT BETWEEN 3 AND 64 THEN
    RETURN jsonb_build_object('success', false, 'error', 'bad_plan');
  END IF;
  -- Er der kommet eller gået nogen, siden appen lagde planen, skal den lægges igen.
  IF v_t.format <> 'mexicano' AND NOT public._americano_plan_ok(p_matches, v_players, 1, p_rounds, v_n / 4, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'players_changed');
  END IF;

  DELETE FROM public.americano_matches WHERE tournament_id = p_tournament_id;
  UPDATE public.americano_tournaments
  SET status = 'playing', player_slots = v_n, courts_per_round = v_n / 4, rounds = p_rounds, updated_at = now(),
      before_start = jsonb_build_object('player_slots', player_slots, 'courts_per_round', courts_per_round, 'rounds', rounds)
  WHERE id = p_tournament_id;
  IF v_t.format = 'mexicano' THEN
    PERFORM public._americano_next_round(p_tournament_id);
  ELSE
    PERFORM public._americano_insert_plan(p_tournament_id, p_matches);
  END IF;
  RETURN jsonb_build_object('success', true, 'players', v_n, 'rounds', p_rounds);
END;
$function$;

CREATE OR REPLACE FUNCTION public.undo_americano_start(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_t public.americano_tournaments%ROWTYPE;
BEGIN
  SELECT * INTO v_t FROM public.americano_tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_not_found');
  END IF;
  IF NOT public._americano_is_host(v_t.creator_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_creator');
  END IF;
  IF v_t.status = 'registration' THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  IF v_t.status <> 'playing' THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_completed');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.americano_matches m
    WHERE m.tournament_id = p_tournament_id AND (m.team_a_score IS NOT NULL OR m.team_b_score IS NOT NULL)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'has_results');
  END IF;
  DELETE FROM public.americano_matches WHERE tournament_id = p_tournament_id;
  UPDATE public.americano_participants SET stopped = false WHERE tournament_id = p_tournament_id AND stopped;
  UPDATE public.americano_tournaments
  SET status = 'registration', updated_at = now(), before_start = NULL,
      player_slots = coalesce((v_t.before_start ->> 'player_slots')::integer, player_slots),
      courts_per_round = coalesce((v_t.before_start ->> 'courts_per_round')::integer, courts_per_round),
      rounds = CASE WHEN v_t.before_start IS NULL THEN rounds ELSE (v_t.before_start ->> 'rounds')::integer END
  WHERE id = p_tournament_id;
  RETURN jsonb_build_object('success', true);
END;
$function$;

-- ── En spiller må stoppe ────────────────────────────────────────────────────────────────

-- Er spilleren på banen nu, hopper en, der sidder over, ind i kampen. Er der ingen, falder kampen
-- væk. De andre baner spiller videre. p_matches er de næste runder for dem, der er tilbage
-- (kun Americano), lagt fra runde p_from_round.
CREATE OR REPLACE FUNCTION public.stop_americano_player(
  p_tournament_id uuid, p_participant_id uuid, p_from_round integer, p_matches jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_t public.americano_tournaments%ROWTYPE;
  v_stopped boolean;
  v_left uuid[];
  v_now integer;
  v_total integer;
  v_match public.americano_matches%ROWTYPE;
  v_sub uuid;
BEGIN
  SELECT * INTO v_t FROM public.americano_tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_not_found');
  END IF;
  IF NOT public._americano_is_host(v_t.creator_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_creator');
  END IF;
  IF v_t.status <> 'playing' THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_not_playing');
  END IF;
  SELECT ap.stopped INTO v_stopped FROM public.americano_participants ap
  WHERE ap.id = p_participant_id AND ap.tournament_id = p_tournament_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_tournament');
  END IF;
  IF v_stopped THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  SELECT coalesce(array_agg(ap.id), '{}') INTO v_left FROM public.americano_participants ap
  WHERE ap.tournament_id = p_tournament_id AND NOT ap.stopped AND ap.id <> p_participant_id;
  IF cardinality(v_left) < 4 THEN
    RETURN jsonb_build_object('success', false, 'error', 'too_few_left');
  END IF;

  SELECT min(m.round_number) INTO v_now FROM public.americano_matches m
  WHERE m.tournament_id = p_tournament_id AND (NOT m.results_locked OR m.team_a_score IS NULL OR m.team_b_score IS NULL);
  IF v_now IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'all_played');
  END IF;
  v_total := public._americano_total_rounds(p_tournament_id);
  IF p_from_round IS DISTINCT FROM v_now + 1 OR (
    v_t.format <> 'mexicano'
    AND NOT public._americano_plan_ok(p_matches, v_left, v_now + 1, v_total, cardinality(v_left) / 4, false)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'round_changed');
  END IF;

  UPDATE public.americano_participants SET stopped = true WHERE id = p_participant_id;

  SELECT * INTO v_match FROM public.americano_matches m
  WHERE m.tournament_id = p_tournament_id AND m.round_number = v_now
    AND (NOT m.results_locked OR m.team_a_score IS NULL OR m.team_b_score IS NULL)
    AND p_participant_id IN (m.team_a_p1, m.team_a_p2, m.team_b_p1, m.team_b_p2);
  IF FOUND THEN
    SELECT s.participant_id INTO v_sub FROM public._americano_standing(p_tournament_id) s
    WHERE s.participant_id = ANY (v_left) AND NOT EXISTS (
      SELECT 1 FROM public.americano_matches m
      WHERE m.tournament_id = p_tournament_id AND m.round_number = v_now
        AND s.participant_id IN (m.team_a_p1, m.team_a_p2, m.team_b_p1, m.team_b_p2)
    )
    ORDER BY s.games, s.last_round, s.draw LIMIT 1;
    IF v_sub IS NULL THEN
      DELETE FROM public.americano_matches WHERE id = v_match.id;
    ELSE
      UPDATE public.americano_matches SET
        team_a_p1 = CASE WHEN team_a_p1 = p_participant_id THEN v_sub ELSE team_a_p1 END,
        team_a_p2 = CASE WHEN team_a_p2 = p_participant_id THEN v_sub ELSE team_a_p2 END,
        team_b_p1 = CASE WHEN team_b_p1 = p_participant_id THEN v_sub ELSE team_b_p1 END,
        team_b_p2 = CASE WHEN team_b_p2 = p_participant_id THEN v_sub ELSE team_b_p2 END,
        updated_at = now()
      WHERE id = v_match.id;
    END IF;
  END IF;

  IF v_t.format = 'mexicano' THEN
    PERFORM public._americano_next_round(p_tournament_id);
  ELSE
    DELETE FROM public.americano_matches WHERE tournament_id = p_tournament_id AND round_number > v_now;
    PERFORM public._americano_insert_plan(p_tournament_id, p_matches);
  END IF;
  RETURN jsonb_build_object('success', true, 'substitute', v_sub);
END;
$function$;

-- ── Resultater ──────────────────────────────────────────────────────────────────────────

-- Spillerne på banen skriver resultatet ind, og opretteren kan skrive og rette alle. Er ingen på
-- banen på appen, kan en anden, der er med, gøre det. Skriver to det samme, er begge glade.
CREATE OR REPLACE FUNCTION public.report_americano_match_score(p_match_id uuid, p_score_a integer, p_score_b integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tournament_id uuid;
  v_t public.americano_tournaments%ROWTYPE;
  v_match public.americano_matches%ROWTYPE;
  v_host boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  SELECT m.tournament_id INTO v_tournament_id FROM public.americano_matches m WHERE m.id = p_match_id;
  -- Turneringen låses før kampen, i samme rækkefølge som alle andre ændringer.
  SELECT * INTO v_t FROM public.americano_tournaments WHERE id = v_tournament_id FOR UPDATE;
  SELECT * INTO v_match FROM public.americano_matches WHERE id = p_match_id FOR UPDATE;
  IF v_match.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;
  v_host := public._americano_is_host(v_t.creator_id);

  IF v_match.results_locked AND v_match.team_a_score = p_score_a AND v_match.team_b_score = p_score_b THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  IF v_t.status <> 'playing' THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_not_playing');
  END IF;
  IF NOT v_host AND NOT EXISTS (
    SELECT 1 FROM public.americano_participants ap
    WHERE ap.tournament_id = v_t.id AND ap.user_id = v_uid AND (
      ap.id IN (v_match.team_a_p1, v_match.team_a_p2, v_match.team_b_p1, v_match.team_b_p2)
      OR NOT EXISTS (
        SELECT 1 FROM public.americano_participants c
        WHERE c.id IN (v_match.team_a_p1, v_match.team_a_p2, v_match.team_b_p1, v_match.team_b_p2) AND c.user_id IS NOT NULL
      )
    )
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_on_court');
  END IF;
  IF v_match.results_locked AND NOT v_host THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_locked');
  END IF;
  IF NOT v_match.results_locked AND EXISTS (
    SELECT 1 FROM public.americano_matches am
    WHERE am.tournament_id = v_t.id AND am.round_number < v_match.round_number AND NOT am.results_locked
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'earlier_round_open');
  END IF;
  IF p_score_a IS NULL OR p_score_b IS NULL OR p_score_a < 0 OR p_score_b < 0 OR (p_score_a + p_score_b) <> v_t.points_per_match THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_score');
  END IF;
  UPDATE public.americano_matches
  SET team_a_score = p_score_a, team_b_score = p_score_b, results_locked = true, updated_at = now()
  WHERE id = p_match_id;
  RETURN jsonb_build_object('success', true);
END;
$function$;

-- ── Afslut ──────────────────────────────────────────────────────────────────────────────

-- p_early: tiden er gået. Kampe uden resultat falder væk, og resten tæller.
DROP FUNCTION IF EXISTS public.complete_americano_tournament(uuid);
CREATE OR REPLACE FUNCTION public.complete_americano_tournament(p_tournament_id uuid, p_early boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_t public.americano_tournaments%ROWTYPE;
  v_host boolean;
  v_open integer;
  v_last integer;
  v_early boolean := false;
  v_apply jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Ikke logget ind';
  END IF;
  SELECT * INTO v_t FROM public.americano_tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Turnering ikke fundet';
  END IF;
  v_host := public._americano_is_host(v_t.creator_id);
  IF NOT v_host AND NOT public.americano_is_participant(p_tournament_id, v_uid) THEN
    RAISE EXCEPTION 'Kun dem, der er med, kan afslutte turneringen';
  END IF;
  -- Spillernes profiler låses i samme rækkefølge som i trg_americano_match_recalc_stats.
  PERFORM 1 FROM public.profiles p
  WHERE p.id IN (SELECT ap.user_id FROM public.americano_participants ap WHERE ap.tournament_id = p_tournament_id)
  ORDER BY p.id FOR UPDATE;

  IF v_t.status = 'playing' THEN
    SELECT count(*) FILTER (WHERE NOT m.results_locked OR m.team_a_score IS NULL OR m.team_b_score IS NULL), coalesce(max(m.round_number), 0)
    INTO v_open, v_last
    FROM public.americano_matches m WHERE m.tournament_id = p_tournament_id;
    IF v_open > 0 OR v_last < public._americano_total_rounds(p_tournament_id) THEN
      IF NOT p_early THEN
        RAISE EXCEPTION 'Der mangler resultater';
      END IF;
      IF NOT v_host THEN
        RAISE EXCEPTION 'Kun opretteren kan slutte turneringen før tid';
      END IF;
      DELETE FROM public.americano_matches m
      WHERE m.tournament_id = p_tournament_id AND (NOT m.results_locked OR m.team_a_score IS NULL OR m.team_b_score IS NULL);
      v_early := true;
    END IF;
  ELSIF v_t.status <> 'completed' THEN
    RAISE EXCEPTION 'Turneringen er ikke startet';
  END IF;

  IF v_t.status <> 'completed' THEN
    UPDATE public.americano_tournaments
    SET status = 'completed', ended_early = v_early, updated_at = now(), completed_at = coalesce(completed_at, now())
    WHERE id = p_tournament_id;
  END IF;

  v_apply := public.apply_americano_elo_for_tournament(p_tournament_id);
  IF v_apply ? 'error' THEN
    RAISE EXCEPTION '%', coalesce(v_apply ->> 'error', 'Ukendt Americano-ELO fejl');
  END IF;
  RETURN v_apply || jsonb_build_object('success', true, 'status_updated', v_t.status <> 'completed');
END;
$function$;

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

CREATE OR REPLACE FUNCTION public.apply_americano_elo_for_tournament(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_actor_id uuid;
  v_creator_id uuid;
  v_status text;
  v_points_per_match integer;
  v_ended_early boolean;
  v_total_matches integer := 0;
  v_valid_matches integer := 0;
  v_player_count integer := 0;
  v_players_updated integer := 0;
  v_total_change integer := 0;
BEGIN
  v_actor_id := auth.uid();

  IF v_actor_id IS NULL THEN
    RETURN jsonb_build_object('error', 'Ikke logget ind');
  END IF;

  IF p_tournament_id IS NULL THEN
    RETURN jsonb_build_object('error', 'Mangler tournament_id');
  END IF;

  SELECT t.creator_id, t.status, t.points_per_match, t.ended_early
    INTO v_creator_id, v_status, v_points_per_match, v_ended_early
  FROM public.americano_tournaments t
  WHERE t.id = p_tournament_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Turnering ikke fundet');
  END IF;

  IF v_actor_id IS DISTINCT FROM v_creator_id AND NOT public.is_user_admin_verified(v_actor_id)
     AND NOT public.americano_is_participant(p_tournament_id, v_actor_id) THEN
    RETURN jsonb_build_object('error', 'Kun dem, der er med, kan beregne Americano-ELO');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.americano_elo_history h
    WHERE h.tournament_id = p_tournament_id
    LIMIT 1
  ) THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_applied', true,
      'players_updated', (
        SELECT COUNT(*)::int FROM public.americano_elo_history h
        WHERE h.tournament_id = p_tournament_id
      )
    );
  END IF;

  IF v_status <> 'completed' THEN
    RETURN jsonb_build_object('error', 'Turneringen skal være afsluttet før Americano-ELO kan beregnes');
  END IF;

  SELECT COUNT(*)::int
    INTO v_total_matches
  FROM public.americano_matches m
  WHERE m.tournament_id = p_tournament_id;

  IF COALESCE(v_total_matches, 0) = 0 THEN
    RETURN jsonb_build_object('error', 'Turneringen har ingen kampe');
  END IF;

  SELECT COUNT(*)::int
    INTO v_valid_matches
  FROM public.americano_matches m
  WHERE m.tournament_id = p_tournament_id
    AND m.team_a_score IS NOT NULL
    AND m.team_b_score IS NOT NULL
    AND (m.team_a_score + m.team_b_score) = v_points_per_match;

  IF COALESCE(v_valid_matches, 0) <> COALESCE(v_total_matches, 0) THEN
    RETURN jsonb_build_object(
      'error',
      format(
        'Alle kampe skal være udfyldt korrekt før ELO-beregning (%s/%s gyldige).',
        COALESCE(v_valid_matches, 0),
        COALESCE(v_total_matches, 0)
      )
    );
  END IF;

  -- En ven uden konto har ingen rating, så turneringen tæller ikke i ELO for nogen
  -- (som en 2v2-kamp med en gæst). Det samme gælder, hvis den sluttede, før tre runder var spillet.
  IF EXISTS (
    SELECT 1 FROM public.americano_participants ap
    WHERE ap.tournament_id = p_tournament_id
      AND ap.is_guest
  ) OR (v_ended_early AND (
    SELECT count(DISTINCT m.round_number) FROM public.americano_matches m WHERE m.tournament_id = p_tournament_id
  ) < 3) THEN
    PERFORM public.recalc_americano_profile_stats(ap.user_id)
    FROM public.americano_participants ap
    WHERE ap.tournament_id = p_tournament_id AND ap.user_id IS NOT NULL;
    RETURN jsonb_build_object('success', true, 'no_elo', true, 'players_updated', 0);
  END IF;

  -- Alle har som regel spillet lige mange kampe. Ellers sammenlignes point pr. kamp.
  WITH participant_points AS (
    SELECT ap.id AS participant_id, ap.user_id, s.points, s.games
    FROM public.americano_participants ap
    JOIN public._americano_standing(p_tournament_id) s ON s.participant_id = ap.id
    WHERE ap.tournament_id = p_tournament_id AND s.games > 0
  ),
  rated AS (
    SELECT
      pp.participant_id,
      pp.user_id,
      pp.points,
      pp.games,
      COALESCE(pr.americano_elo_rating, 1000)::int AS old_rating,
      COALESCE((
        SELECT COUNT(*)::int
        FROM public.americano_elo_history h
        WHERE h.user_id = pp.user_id
      ), 0)::int AS americano_played
    FROM participant_points pp
    JOIN public.profiles pr
      ON pr.id = pp.user_id
  ),
  pairwise AS (
    SELECT
      a.user_id,
      a.participant_id,
      a.points,
      a.games,
      a.old_rating,
      a.americano_played,
      SUM(
        CASE
          WHEN a.points * b.games > b.points * a.games THEN 1::numeric
          WHEN a.points * b.games = b.points * a.games THEN 0.5::numeric
          ELSE 0::numeric
        END
      ) AS actual_sum,
      SUM(
        1::numeric / (1::numeric + power(10::numeric, (b.old_rating - a.old_rating)::numeric / 400::numeric))
      ) AS expected_sum
    FROM rated a
    JOIN rated b
      ON b.user_id <> a.user_id
    GROUP BY a.user_id, a.participant_id, a.points, a.games, a.old_rating, a.americano_played
  ),
  deltas_raw AS (
    SELECT
      p.*,
      COUNT(*) OVER ()::int AS participant_count,
      CASE
        WHEN COALESCE(p.americano_played, 0) < 5 THEN 72::numeric
        WHEN COALESCE(p.americano_played, 0) < 20 THEN 56::numeric
        ELSE 40::numeric
      END AS k_value,
      (
        (
          CASE
            WHEN COALESCE(p.americano_played, 0) < 5 THEN 72::numeric
            WHEN COALESCE(p.americano_played, 0) < 20 THEN 56::numeric
            ELSE 40::numeric
          END
        ) * (p.actual_sum - p.expected_sum) / GREATEST(1, COUNT(*) OVER () - 1)::numeric
      ) AS delta_raw
    FROM pairwise p
  ),
  deltas_centered AS (
    SELECT
      d.*,
      (d.delta_raw - AVG(d.delta_raw) OVER ()) AS delta_raw_centered
    FROM deltas_raw d
  ),
  rounded AS (
    SELECT
      d.*,
      round(d.delta_raw_centered)::int AS delta_rounded
    FROM deltas_centered d
  ),
  rounded_total AS (
    SELECT COALESCE(SUM(delta_rounded), 0)::int AS total_delta
    FROM rounded
  ),
  correction_rank AS (
    SELECT
      r.*,
      (r.delta_rounded::numeric - r.delta_raw_centered) AS rounding_residual,
      rt.total_delta,
      CASE
        WHEN rt.total_delta > 0 THEN row_number() OVER (
          ORDER BY (r.delta_rounded::numeric - r.delta_raw_centered) DESC, r.delta_rounded DESC, r.user_id
        )
        WHEN rt.total_delta < 0 THEN row_number() OVER (
          ORDER BY (r.delta_rounded::numeric - r.delta_raw_centered) ASC, r.delta_rounded ASC, r.user_id
        )
        ELSE 0
      END AS correction_order
    FROM rounded r
    CROSS JOIN rounded_total rt
  ),
  final_deltas AS (
    SELECT
      c.user_id,
      c.participant_id,
      c.points,
      c.games,
      c.old_rating,
      c.americano_played,
      c.participant_count,
      (
        c.delta_rounded
        + CASE
            WHEN c.total_delta > 0 AND c.correction_order <= c.total_delta THEN -1
            WHEN c.total_delta < 0 AND c.correction_order <= abs(c.total_delta) THEN 1
            ELSE 0
          END
      )::int AS delta
    FROM correction_rank c
  ),
  ranked AS (
    SELECT
      f.*,
      rank() OVER (ORDER BY round(f.points::numeric / f.games, 6) DESC) AS placement
    FROM final_deltas f
  ),
  capped AS (
    SELECT
      r.*,
      (100 - r.old_rating)::int AS min_delta,
      GREATEST(r.delta, (100 - r.old_rating))::int AS delta_capped
    FROM ranked r
  ),
  cap_totals AS (
    SELECT
      COALESCE(SUM(delta_capped - delta), 0)::int AS overflow_total
    FROM capped
  ),
  cap_order AS (
    SELECT
      c.*,
      GREATEST(c.delta_capped - c.min_delta, 0)::int AS give_back_capacity,
      row_number() OVER (ORDER BY c.delta_capped DESC, c.user_id) AS cap_order
    FROM capped c
  ),
  cap_alloc AS (
    SELECT
      co.*,
      ct.overflow_total,
      COALESCE(
        SUM(co.give_back_capacity) OVER (
          ORDER BY co.cap_order
          ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
        ),
        0
      )::int AS capacity_before
    FROM cap_order co
    CROSS JOIN cap_totals ct
  ),
  final_applied AS (
    SELECT
      ca.user_id,
      ca.participant_id,
      ca.points,
      ca.old_rating,
      ca.americano_played,
      ca.participant_count,
      ca.placement,
      (
        ca.delta_capped
        - LEAST(
            ca.give_back_capacity,
            GREATEST(ca.overflow_total - ca.capacity_before, 0)
          )
      )::int AS delta
    FROM cap_alloc ca
  ),
  updated_profiles AS (
    UPDATE public.profiles p
    SET
      americano_elo_rating = GREATEST(100, COALESCE(p.americano_elo_rating, 1000) + r.delta),
      americano_played = GREATEST(COALESCE(p.americano_played, 0), COALESCE(r.americano_played, 0) + 1)
    FROM final_applied r
    WHERE p.id = r.user_id
    RETURNING p.id, p.americano_elo_rating, p.americano_played
  ),
  inserted_history AS (
    INSERT INTO public.americano_elo_history (
      tournament_id,
      user_id,
      old_rating,
      new_rating,
      change,
      points,
      placement,
      participant_count
    )
    SELECT
      p_tournament_id,
      r.user_id,
      r.old_rating,
      GREATEST(100, r.old_rating + r.delta),
      r.delta,
      r.points,
      r.placement,
      r.participant_count
    FROM final_applied r
    RETURNING id, user_id, change
  )
  SELECT
    COALESCE((SELECT COUNT(*)::int FROM inserted_history), 0),
    COALESCE((SELECT SUM(change)::int FROM inserted_history), 0),
    COALESCE((SELECT MAX(participant_count) FROM ranked), 0)
  INTO v_players_updated, v_total_change, v_player_count;

  RETURN jsonb_build_object(
    'success', true,
    'players_updated', COALESCE(v_players_updated, 0),
    'participant_count', COALESCE(v_player_count, 0),
    'total_change', COALESCE(v_total_change, 0)
  );
END;
$function$;

-- ── Tilmelding og ret ───────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.guard_americano_participant_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status text;
  v_slots integer;
  v_date date;
  v_count integer;
BEGIN
  SELECT t.status, t.player_slots, t.tournament_date
    INTO v_status, v_slots, v_date
  FROM public.americano_tournaments t
  WHERE t.id = NEW.tournament_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'tournament_not_found';
  END IF;

  IF lower(coalesce(v_status, '')) <> 'registration'
     OR v_date < (timezone('Europe/Copenhagen', now()))::date THEN
    RAISE EXCEPTION 'tournament_not_open';
  END IF;

  SELECT count(*)::integer
    INTO v_count
  FROM public.americano_participants
  WHERE tournament_id = NEW.tournament_id;

  IF v_slots IS NOT NULL AND v_count >= v_slots THEN
    RAISE EXCEPTION 'tournament_full';
  END IF;

  NEW.stopped := false;

  -- Den, der melder sig selv til, har svaret ja. Kun add_americano_players sætter andre på.
  IF NEW.user_id = auth.uid() THEN
    NEW.is_guest := false;
    NEW.accepted := true;
    NEW.added_by := NULL;
  END IF;

  RETURN NEW;
END;
$function$;

-- Antallet af spillere kan også rettes: der kom en mere, eller der kommer færre.
DROP FUNCTION IF EXISTS public.update_americano_details(uuid, date, text, integer, uuid, text);
CREATE OR REPLACE FUNCTION public.update_americano_details(p_tournament_id uuid, p_date date, p_time_slot text, p_duration_minutes integer, p_court_id uuid, p_court_name text,
  p_player_slots integer DEFAULT NULL, p_rounds integer DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_t public.americano_tournaments%ROWTYPE;
  v_court text := nullif(left(btrim(regexp_replace(COALESCE(p_court_name, ''), '\s+', ' ', 'g')), 60), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Du skal være logget ind';
  END IF;

  SELECT * INTO v_t FROM public.americano_tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Turneringen findes ikke';
  END IF;
  IF v_t.creator_id IS DISTINCT FROM v_uid AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Kun opretteren kan rette turneringen';
  END IF;
  IF COALESCE(v_t.status, '') <> 'registration' THEN
    RAISE EXCEPTION 'Turneringen kan kun rettes, før den er startet';
  END IF;

  IF p_date IS NULL OR COALESCE(p_time_slot, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
    RAISE EXCEPTION 'Ugyldig dato eller tid';
  END IF;
  IF p_duration_minutes IS NULL OR p_duration_minutes < 30 OR p_duration_minutes > 480 THEN
    RAISE EXCEPTION 'Ugyldig varighed';
  END IF;
  -- Står man på banen og retter antallet eller banen, er tidspunktet lige passeret, og det er fint.
  IF (p_date IS DISTINCT FROM v_t.tournament_date OR p_time_slot IS DISTINCT FROM v_t.time_slot)
     AND ((p_date + p_time_slot::time) AT TIME ZONE 'Europe/Copenhagen') < now() THEN
    RAISE EXCEPTION 'Tidspunktet er allerede passeret';
  END IF;
  IF p_court_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.courts c WHERE c.id = p_court_id) THEN
    RAISE EXCEPTION 'Ukendt bane';
  END IF;

  IF p_player_slots IS NOT NULL AND (p_player_slots NOT BETWEEN 4 AND 16 OR p_player_slots < (
    SELECT count(*) FROM public.americano_participants ap WHERE ap.tournament_id = p_tournament_id
  )) THEN
    RAISE EXCEPTION 'Der er allerede flere spillere på';
  END IF;
  IF p_rounds IS NOT NULL AND p_rounds NOT BETWEEN 3 AND 64 THEN
    RAISE EXCEPTION 'Ugyldigt antal runder';
  END IF;

  UPDATE public.americano_tournaments
     SET tournament_date = p_date,
         time_slot = p_time_slot,
         duration_minutes = p_duration_minutes,
         court_id = p_court_id,
         court_name = v_court,
         player_slots = coalesce(p_player_slots, player_slots),
         courts_per_round = CASE WHEN p_player_slots IS NULL THEN courts_per_round ELSE p_player_slots / 4 END,
         rounds = coalesce(p_rounds, rounds),
         updated_at = now()
   WHERE id = p_tournament_id;

  RETURN jsonb_build_object('ok', true);
END;
$function$;

-- ── Hvem må hvad ────────────────────────────────────────────────────────────────────────

REVOKE ALL ON FUNCTION public._americano_is_host(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._americano_total_rounds(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._americano_standing(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._americano_plan_ok(jsonb, uuid[], integer, integer, integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._americano_insert_plan(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._americano_next_round(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_americano_next_round() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.start_americano_tournament(uuid, integer, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.undo_americano_start(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.stop_americano_player(uuid, uuid, integer, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.report_americano_match_score(uuid, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_americano_tournament(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_americano_details(uuid, date, text, integer, uuid, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_americano_tournament(uuid, integer, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.undo_americano_start(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.stop_americano_player(uuid, uuid, integer, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.report_americano_match_score(uuid, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.complete_americano_tournament(uuid, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_americano_details(uuid, date, text, integer, uuid, text, integer, integer) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
