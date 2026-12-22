-- =============================================================================
-- Gaest paa en kamp (ejeren 22. dec. 2026, punkt 2)
-- =============================================================================
-- "Jeg har en fjerde mand, men han er ikke paa appen." Foer kunne kampen saa
-- hverken blive fuld eller faa et resultat. Nu kan en spiller paa kampen saette
-- en gaest paa med navn.
--
--  * En gaest er en raekke i match_players uden user_id (is_guest = true).
--  * Kampen kan blive fuld og faa et resultat, men tæller ikke i ELO: gaesten har
--    ingen rating. Det gaelder for alle fire paa kampen.
--  * Er begge modstandere gaester, er der ingen til at bekraefte. Saa gaelder
--    resultatet med det samme.
--  * Afmelder man sig, gaar ens egne gaester med ud.
-- =============================================================================

ALTER TABLE public.match_players ADD COLUMN IF NOT EXISTS is_guest boolean NOT NULL DEFAULT false;
ALTER TABLE public.match_players ADD COLUMN IF NOT EXISTS added_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.match_players DROP CONSTRAINT IF EXISTS match_players_guest_check;
ALTER TABLE public.match_players ADD CONSTRAINT match_players_guest_check
  CHECK (NOT is_guest OR (user_id IS NULL AND length(btrim(coalesce(user_name, ''))) BETWEEN 1 AND 40));

-- match_players har kolonne-rettigheder (user_email er lukket), saa nye kolonner
-- skal aabnes en for en.
GRANT SELECT (is_guest, added_by) ON public.match_players TO authenticated;

CREATE INDEX IF NOT EXISTS match_players_added_by_idx ON public.match_players (added_by) WHERE added_by IS NOT NULL;

-- --- Saet en gaest paa ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.add_match_guest(p_match_id uuid, p_name text, p_team integer DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_match public.matches%ROWTYPE;
  v_name text := left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 40);
  v_t1 int;
  v_t2 int;
  v_team int;
  v_id uuid;
  v_adder text;
  v_full boolean;
  v_uid uuid;
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF public.is_banned() THEN
    RETURN jsonb_build_object('success', false, 'error', 'banned');
  END IF;
  IF v_name = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'missing_name');
  END IF;
  PERFORM public._rpc_rate_limit_or_raise('add_match_guest', 20, 3600);

  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;
  IF lower(coalesce(v_match.status, 'open')) <> 'open' THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_open');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.match_players mp WHERE mp.match_id = p_match_id AND mp.user_id = v_caller
  ) AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_match');
  END IF;
  -- I en lukket kamp bestemmer opretteren, hvem der er med.
  IF lower(coalesce(v_match.match_type, 'open')) = 'closed'
     AND v_match.creator_id IS DISTINCT FROM v_caller AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_creator');
  END IF;

  SELECT count(*) FILTER (WHERE team = 1), count(*) FILTER (WHERE team = 2)
  INTO v_t1, v_t2 FROM public.match_players WHERE match_id = p_match_id;
  v_team := CASE
    WHEN p_team IN (1, 2) THEN p_team
    WHEN v_t1 <= v_t2 THEN 1
    ELSE 2
  END;
  IF (v_team = 1 AND v_t1 >= 2) OR (v_team = 2 AND v_t2 >= 2) THEN
    v_team := 3 - v_team;
  END IF;
  IF (v_team = 1 AND v_t1 >= 2) OR (v_team = 2 AND v_t2 >= 2) THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_full');
  END IF;

  INSERT INTO public.match_players (match_id, user_id, user_name, user_emoji, team, is_guest, added_by)
  VALUES (p_match_id, NULL, v_name, NULL, v_team, true, v_caller)
  RETURNING id INTO v_id;

  IF v_team = 1 THEN v_t1 := v_t1 + 1; ELSE v_t2 := v_t2 + 1; END IF;
  v_full := v_t1 >= 2 AND v_t2 >= 2;
  UPDATE public.matches
  SET status = CASE WHEN v_full THEN 'full' ELSE 'open' END,
      current_players = v_t1 + v_t2,
      seeking_player = CASE WHEN v_full THEN false ELSE seeking_player END
  WHERE id = p_match_id;

  SELECT coalesce(nullif(split_part(btrim(coalesce(full_name, name, '')), ' ', 1), ''), 'En spiller')
  INTO v_adder FROM public.profiles WHERE id = v_caller;

  FOR v_uid IN
    SELECT mp.user_id FROM public.match_players mp
    WHERE mp.match_id = p_match_id AND mp.user_id IS NOT NULL AND mp.user_id <> v_caller
  LOOP
    IF v_full THEN
      PERFORM public._insert_system_notification(
        v_uid, 'match_full', 'Kampen er fuld',
        v_adder || ' har sat ' || v_name || ' på som gæst, så nu er I fire.', p_match_id);
    ELSIF v_uid = v_match.creator_id THEN
      PERFORM public._insert_system_notification(
        v_uid, 'match_join', 'Der er sat en gæst på din kamp',
        v_adder || ' har sat ' || v_name || ' på som gæst.', p_match_id);
    END IF;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'id', v_id, 'team', v_team, 'is_full', v_full,
                            'current_players', v_t1 + v_t2);
END;
$$;

-- --- Fjern en gaest igen -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.remove_match_guest(p_player_row_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_row public.match_players%ROWTYPE;
  v_match public.matches%ROWTYPE;
  v_count int;
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  SELECT * INTO v_row FROM public.match_players WHERE id = p_player_row_id AND is_guest;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'guest_not_found');
  END IF;
  SELECT * INTO v_match FROM public.matches WHERE id = v_row.match_id FOR UPDATE;
  IF lower(coalesce(v_match.status, 'open')) NOT IN ('open', 'full') THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_locked');
  END IF;
  IF v_row.added_by IS DISTINCT FROM v_caller
     AND v_match.creator_id IS DISTINCT FROM v_caller
     AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  DELETE FROM public.match_players WHERE id = p_player_row_id;
  SELECT count(*) INTO v_count FROM public.match_players WHERE match_id = v_row.match_id;
  UPDATE public.matches SET status = 'open', current_players = v_count WHERE id = v_row.match_id;
  RETURN jsonb_build_object('success', true, 'current_players', v_count);
END;
$$;

-- --- Ingen rigtige modstandere: resultatet gaelder med det samme ---------------
CREATE OR REPLACE FUNCTION public.match_results_settle_guest_opponents()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_team int;
BEGIN
  IF NEW.confirmed IS TRUE OR NEW.submitted_by IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT mp.team INTO v_team FROM public.match_players mp
  WHERE mp.match_id = NEW.match_id AND mp.user_id = NEW.submitted_by;
  IF v_team IS NULL THEN
    RETURN NEW;
  END IF;
  IF (SELECT count(*) FROM public.match_players mp
      WHERE mp.match_id = NEW.match_id AND mp.team = 3 - v_team AND mp.is_guest) = 2 THEN
    UPDATE public.match_results SET confirmed = true, confirmed_by = NEW.submitted_by WHERE id = NEW.id;
    UPDATE public.matches SET status = 'completed', completed_at = now()
    WHERE id = NEW.match_id AND status <> 'completed';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_match_results_settle_guest_opponents ON public.match_results;
CREATE TRIGGER trg_match_results_settle_guest_opponents
  AFTER INSERT ON public.match_results
  FOR EACH ROW EXECUTE FUNCTION public.match_results_settle_guest_opponents();

-- --- En fornyet besked skal ogsaa kunne sendes paa mail igen -------------------
-- "2 spillere har tilmeldt sig" opdaterer den gamle raekke i stedet for at lave en
-- ny. Uden dette ville kun den FOERSTE tilmelding give en mail.
CREATE OR REPLACE FUNCTION public.notifications_reset_emailed_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.created_at > OLD.created_at AND NEW.emailed_at IS NOT DISTINCT FROM OLD.emailed_at THEN
    NEW.emailed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notifications_reset_emailed_at ON public.notifications;
CREATE TRIGGER trg_notifications_reset_emailed_at
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.notifications_reset_emailed_at();

-- --- Eksisterende funktioner, der nu skal kende gaester ------------------------
-- Uaendrede bortset fra gaeste-linjerne (is_guest / user_id IS NOT NULL).

CREATE OR REPLACE FUNCTION public.apply_elo_for_match_core(p_match_result_id uuid, p_actor_id uuid, p_require_actor boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_can_apply boolean := false;
  v_mr match_results%ROWTYPE;
  v_match matches%ROWTYPE;
  v_t1_won boolean;

  v_t1_games integer;
  v_t2_games integer;
  v_margin integer;
  v_margin_mult numeric;

  v_count_p integer;
  v_distinct_players integer;
  v_t1_count integer;
  v_t2_count integer;

  v_updated_count integer := 0;
  v_zero_sum_residual integer := 0;

  v_t1_changes integer[] := ARRAY[]::integer[];
  v_t2_changes integer[] := ARRAY[]::integer[];

  v_shadow jsonb := '{}'::jsonb;
BEGIN
  IF p_match_result_id IS NULL THEN
    RETURN jsonb_build_object('error', 'Missing match_result_id');
  END IF;

  IF COALESCE(p_require_actor, true) AND p_actor_id IS NULL THEN
    RETURN jsonb_build_object('error', 'Authentication required');
  END IF;

  SELECT * INTO v_mr
  FROM public.match_results
  WHERE id = p_match_result_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Match result not found');
  END IF;

  IF v_mr.confirmed IS NOT TRUE THEN
    RETURN jsonb_build_object('error', 'Match result not confirmed yet');
  END IF;

  IF NOT public.has_valid_match_result_confirmation(v_mr.match_id, v_mr.submitted_by, v_mr.confirmed_by) THEN
    RETURN jsonb_build_object('error', 'Result was not confirmed by an opposing team player or admin');
  END IF;

  IF COALESCE(p_require_actor, true) THEN
    SELECT
      public.is_admin()
      OR EXISTS (
        SELECT 1
        FROM public.match_players mp
        WHERE mp.match_id = v_mr.match_id
          AND mp.user_id = p_actor_id
      )
    INTO v_can_apply;

    IF NOT v_can_apply THEN
      RETURN jsonb_build_object('error', 'Not authorized to apply ELO for this match');
    END IF;
  END IF;

  SELECT * INTO v_match
  FROM public.matches
  WHERE id = v_mr.match_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Match not found');
  END IF;

  IF v_match.status = 'completed' THEN
    RETURN jsonb_build_object('error', 'ELO already calculated for this match');
  END IF;

  SELECT
    COUNT(*)::int,
    COUNT(DISTINCT user_id)::int,
    COUNT(*) FILTER (WHERE team = 1)::int,
    COUNT(*) FILTER (WHERE team = 2)::int
  INTO v_count_p, v_distinct_players, v_t1_count, v_t2_count
  FROM public.match_players
  WHERE match_id = v_mr.match_id;

  -- En kamp med en gaest afsluttes uden ELO: gaesten har ingen rating at spille imod.
  IF v_count_p = 4 AND v_t1_count = 2 AND v_t2_count = 2
     AND EXISTS (SELECT 1 FROM public.match_players g WHERE g.match_id = v_mr.match_id AND g.is_guest) THEN
    UPDATE public.matches
    SET status = 'completed', completed_at = now()
    WHERE id = v_mr.match_id;
    RETURN jsonb_build_object('success', true, 'guest_match', true, 'players_updated', 0, 'winner', v_mr.match_winner);
  END IF;

  IF v_count_p <> 4 OR v_distinct_players <> 4 OR v_t1_count <> 2 OR v_t2_count <> 2 THEN
    RETURN jsonb_build_object('error', 'ELO requires exactly 2 unique players on each team');
  END IF;

  IF v_mr.match_winner <> 'team1' AND v_mr.match_winner <> 'team2' THEN
    RETURN jsonb_build_object('error', 'Match must have a distinct winner (team1 or team2) for ELO to apply');
  END IF;

  v_t1_won := (v_mr.match_winner = 'team1');

  v_t1_games :=
    COALESCE(v_mr.set1_team1, 0) + COALESCE(v_mr.set2_team1, 0) + COALESCE(v_mr.set3_team1, 0);
  v_t2_games :=
    COALESCE(v_mr.set1_team2, 0) + COALESCE(v_mr.set2_team2, 0) + COALESCE(v_mr.set3_team2, 0);
  v_margin := abs(v_t1_games - v_t2_games);

  v_margin_mult := CASE
    WHEN v_margin <= 4 THEN 1.0
    WHEN v_margin <= 9 THEN 1.20
    WHEN v_margin <= 14 THEN 1.40
    ELSE 1.60
  END;

  PERFORM set_config('app.bypass_profile_protection', 'on', true);

  WITH participants AS (
    SELECT
      mp.user_id,
      mp.team,
      COALESCE(p.elo_rating, 1000)::numeric AS old_rating,
      COALESCE(p.games_played, 0)::int AS games_played
    FROM public.match_players mp
    JOIN public.profiles p ON p.id = mp.user_id
    WHERE mp.match_id = v_mr.match_id
  ),
  team_avg AS (
    SELECT
      team,
      AVG(old_rating)::numeric AS avg_rating
    FROM participants
    GROUP BY team
  ),
  base AS (
    SELECT
      p.user_id,
      p.team,
      p.old_rating,
      p.games_played,
      CASE WHEN p.team = 1 THEN t2.avg_rating ELSE t1.avg_rating END AS opp_avg,
      CASE
        WHEN (p.team = 1 AND v_t1_won) OR (p.team = 2 AND NOT v_t1_won) THEN 1::numeric
        ELSE 0::numeric
      END AS outcome,
      CASE
        WHEN p.games_played < 10 THEN 56::numeric
        WHEN p.games_played < 30 THEN 44::numeric
        ELSE 32::numeric
      END AS k_value
    FROM participants p
    CROSS JOIN (SELECT avg_rating FROM team_avg WHERE team = 1) t1
    CROSS JOIN (SELECT avg_rating FROM team_avg WHERE team = 2) t2
  ),
  raw AS (
    SELECT
      b.*,
      (1::numeric / (1::numeric + power(10::numeric, (b.opp_avg - b.old_rating) / 400::numeric))) AS expected,
      (
        b.k_value
        * (
            b.outcome
            - (1::numeric / (1::numeric + power(10::numeric, (b.opp_avg - b.old_rating) / 400::numeric)))
          )
        * v_margin_mult
      ) AS delta_raw
    FROM base b
  ),
  centered AS (
    SELECT
      r.*,
      (r.delta_raw - AVG(r.delta_raw) OVER ()) AS delta_centered
    FROM raw r
  ),
  rounded AS (
    SELECT
      c.*,
      round(c.delta_centered)::int AS delta_rounded
    FROM centered c
  ),
  rounded_total AS (
    SELECT COALESCE(SUM(delta_rounded), 0)::int AS total_delta
    FROM rounded
  ),
  correction_rank AS (
    SELECT
      r.*,
      (r.delta_rounded::numeric - r.delta_centered) AS rounding_residual,
      rt.total_delta,
      CASE
        WHEN rt.total_delta > 0 THEN row_number() OVER (
          ORDER BY (r.delta_rounded::numeric - r.delta_centered) DESC, r.delta_rounded DESC, r.user_id
        )
        WHEN rt.total_delta < 0 THEN row_number() OVER (
          ORDER BY (r.delta_rounded::numeric - r.delta_centered) ASC, r.delta_rounded ASC, r.user_id
        )
        ELSE 0
      END AS correction_order
    FROM rounded r
    CROSS JOIN rounded_total rt
  ),
  deltas_fixed AS (
    SELECT
      c.user_id,
      c.team,
      c.old_rating,
      c.games_played,
      c.outcome,
      c.k_value,
      c.expected,
      c.opp_avg,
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
  capped AS (
    SELECT
      d.*,
      (100 - d.old_rating)::int AS min_delta,
      GREATEST(d.delta, (100 - d.old_rating)::int)::int AS delta_capped
    FROM deltas_fixed d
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
      ca.team,
      ca.old_rating,
      ca.outcome,
      ca.k_value,
      ca.expected,
      ca.opp_avg,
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
      elo_rating = GREATEST(100, ROUND(f.old_rating + f.delta)::int),
      games_played = COALESCE(p.games_played, 0) + 1,
      games_won = COALESCE(p.games_won, 0) + CASE WHEN f.outcome = 1 THEN 1 ELSE 0 END
    FROM final_applied f
    WHERE p.id = f.user_id
    RETURNING p.id
  ),
  inserted_history AS (
    INSERT INTO public.elo_history (
      user_id,
      match_id,
      old_rating,
      new_rating,
      change,
      result
    )
    SELECT
      f.user_id,
      v_mr.match_id,
      f.old_rating,
      GREATEST(100, ROUND(f.old_rating + f.delta)::int),
      f.delta,
      CASE WHEN f.outcome = 1 THEN 'win' ELSE 'loss' END
    FROM final_applied f
    RETURNING id
  ),
  aggregates AS (
    SELECT
      COALESCE((SELECT COUNT(*)::int FROM inserted_history), 0) AS players_updated,
      COALESCE((SELECT SUM(delta)::int FROM final_applied), 0) AS total_delta,
      COALESCE((SELECT array_agg(delta ORDER BY user_id) FILTER (WHERE team = 1) FROM final_applied), ARRAY[]::int[]) AS t1_changes,
      COALESCE((SELECT array_agg(delta ORDER BY user_id) FILTER (WHERE team = 2) FROM final_applied), ARRAY[]::int[]) AS t2_changes
  )
  SELECT
    a.players_updated,
    a.total_delta,
    a.t1_changes,
    a.t2_changes
  INTO v_updated_count, v_zero_sum_residual, v_t1_changes, v_t2_changes
  FROM aggregates a;

  UPDATE public.matches
  SET status = 'completed', completed_at = now()
  WHERE id = v_mr.match_id;

  BEGIN
    v_shadow := public.apply_glicko2_shadow_for_match(p_match_result_id);
  EXCEPTION
    WHEN OTHERS THEN
      v_shadow := jsonb_build_object('success', false, 'error', SQLERRM);
  END;

  RETURN jsonb_build_object(
    'success', true,
    'model', 'elo_v2_individual_expected_zero_sum',
    'players_updated', COALESCE(v_updated_count, 0),
    'winner', v_mr.match_winner,
    'games_team1', v_t1_games,
    'games_team2', v_t2_games,
    'games_margin', v_margin,
    'margin_multiplier', v_margin_mult,
    'team1_player_changes', to_jsonb(v_t1_changes),
    'team2_player_changes', to_jsonb(v_t2_changes),
    'zero_sum_residual', COALESCE(v_zero_sum_residual, 0),
    'shadow', v_shadow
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

  IF v_status IN ('in_progress', 'completed') THEN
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
    ORDER BY mp.user_id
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

  IF v_status IN ('in_progress', 'completed') THEN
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
    ORDER BY mp.user_id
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

CREATE OR REPLACE FUNCTION public.set_match_player_court_side(p_match_id uuid, p_user_id uuid, p_side text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_caller uuid;
  v_creator_id uuid;
  v_status text;
  v_team int;
  v_current text;
  v_side text;
  v_other uuid;
  v_other_row uuid;
BEGIN
  v_caller := auth.uid();
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  v_side := CASE
    WHEN p_side IN ('left', 'right') THEN p_side
    WHEN lower(coalesce(p_side, '')) LIKE '%venstre%' THEN 'left'
    WHEN lower(coalesce(p_side, '')) LIKE '%højre%'
      OR lower(coalesce(p_side, '')) LIKE '%hojre%' THEN 'right'
    ELSE NULL
  END;

  IF v_side IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_side');
  END IF;

  SELECT m.creator_id, lower(coalesce(m.status, 'open'))
  INTO v_creator_id, v_status
  FROM public.matches m
  WHERE m.id = p_match_id
  FOR UPDATE;

  IF v_creator_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  IF v_status NOT IN ('open', 'full', 'in_progress') THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_open');
  END IF;

  IF p_user_id <> v_caller
     AND v_creator_id <> v_caller
     AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  SELECT mp.team, mp.court_side
  INTO v_team, v_current
  FROM public.match_players mp
  WHERE mp.match_id = p_match_id
    AND mp.user_id = p_user_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'player_not_in_match');
  END IF;

  IF v_current = v_side THEN
    RETURN jsonb_build_object('success', true, 'court_side', v_side, 'unchanged', true);
  END IF;

  SELECT mp.user_id, mp.id
  INTO v_other, v_other_row
  FROM public.match_players mp
  WHERE mp.match_id = p_match_id
    AND mp.team = v_team
    AND mp.user_id IS DISTINCT FROM p_user_id
    AND mp.court_side = v_side
  LIMIT 1;

  UPDATE public.match_players
  SET court_side = NULL
  WHERE match_id = p_match_id
    AND user_id = p_user_id;

  -- Makkeren kan vaere en gaest uden bruger-id, saa byt paa raekkens id.
  IF v_other_row IS NOT NULL THEN
    UPDATE public.match_players
    SET court_side = coalesce(v_current, CASE WHEN v_side = 'left' THEN 'right' ELSE 'left' END)
    WHERE id = v_other_row;
  END IF;

  UPDATE public.match_players
  SET court_side = v_side
  WHERE match_id = p_match_id
    AND user_id = p_user_id;

  RETURN jsonb_build_object(
    'success', true,
    'court_side', v_side,
    'swapped_user_id', v_other
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_auto_confirmed_match_result(p_match_id uuid, p_score_text text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_player_id uuid;
  v_count integer := 0;
  v_body text;
BEGIN
  v_body := coalesce(nullif(trim(p_score_text), ''), 'Resultatet');
  v_body := v_body || ' — automatisk bekræftet efter 24 timer uden svar.';

  FOR v_player_id IN
    SELECT mp.user_id FROM public.match_players mp WHERE mp.match_id = p_match_id AND mp.user_id IS NOT NULL
  LOOP
    IF public._skip_duplicate_match_notification(v_player_id, 'result_confirmed', p_match_id, 24) THEN
      CONTINUE;
    END IF;
    PERFORM public._insert_system_notification(
      v_player_id,
      'result_confirmed',
      'Resultat bekræftet (auto)',
      v_body,
      p_match_id,
      NULL,
      NULL
    );
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$function$;

-- --- Rettigheder ---------------------------------------------------------------
REVOKE ALL ON FUNCTION public.add_match_guest(uuid, text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remove_match_guest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_match_guest(uuid, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_match_guest(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.match_results_settle_guest_opponents() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notifications_reset_emailed_at() FROM PUBLIC, anon, authenticated;
