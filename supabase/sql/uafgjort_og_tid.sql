-- 2v2: en kamp må gerne ende uafgjort, og tiden gør den aldrig ugyldig (ejeren 25. dec. 2026).
--
--   * Et resultat kan være uafgjort (match_winner = 'draw'), fx 1-1 i sæt, når tiden på banen er gået.
--   * ELO ved uafgjort: hold mod hold. Favoritterne mister lidt, det andet hold får lidt, og er
--     holdene lige stærke, flytter den sig næsten ikke. Den tæller som en kamp, ikke som en sejr.
--   * En spillet kamp uden resultat bliver stående i to uger (før to døgn), så man kan nå at
--     skrive resultatet. Var man længere tid om at spille end aftalt, betyder det ingenting.
--
-- Funktionerne er uændrede bortset fra linjerne om uafgjort og de to uger. Rettighederne følger med,
-- fordi funktionerne erstattes (CREATE OR REPLACE).

ALTER TABLE public.match_results DROP CONSTRAINT match_results_match_winner_check;
ALTER TABLE public.match_results ADD CONSTRAINT match_results_match_winner_check
  CHECK (match_winner = ANY (ARRAY['team1'::text, 'team2'::text, 'draw'::text]));

-- --- ELO 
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
  v_draw boolean;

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

  IF v_mr.match_winner IS NULL OR v_mr.match_winner NOT IN ('team1', 'team2', 'draw') THEN
    RETURN jsonb_build_object('error', 'Match must have an outcome (team1, team2 or draw) for ELO to apply');
  END IF;

  v_draw := (v_mr.match_winner = 'draw');
  v_t1_won := (v_mr.match_winner = 'team1');

  v_t1_games :=
    COALESCE(v_mr.set1_team1, 0) + COALESCE(v_mr.set2_team1, 0) + COALESCE(v_mr.set3_team1, 0);
  v_t2_games :=
    COALESCE(v_mr.set1_team2, 0) + COALESCE(v_mr.set2_team2, 0) + COALESCE(v_mr.set3_team2, 0);
  v_margin := abs(v_t1_games - v_t2_games);

  v_margin_mult := CASE
    WHEN v_draw THEN 1.0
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
      -- Uafgjort måles hold mod hold, så makkere altid går samme vej: favoritterne lidt ned,
      -- de andre lidt op. Ellers måles hver spiller mod modstandernes snit.
      CASE
        WHEN NOT v_draw THEN p.old_rating
        WHEN p.team = 1 THEN t1.avg_rating
        ELSE t2.avg_rating
      END AS own_strength,
      CASE
        WHEN v_draw THEN 0.5::numeric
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
      (1::numeric / (1::numeric + power(10::numeric, (b.opp_avg - b.own_strength) / 400::numeric))) AS expected,
      (
        b.k_value
        * (
            b.outcome
            - (1::numeric / (1::numeric + power(10::numeric, (b.opp_avg - b.own_strength) / 400::numeric)))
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
      CASE WHEN v_draw THEN 'draw' WHEN f.outcome = 1 THEN 'win' ELSE 'loss' END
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

-- --- Glicko (skygge-beregningen ved siden af)
CREATE OR REPLACE FUNCTION public.apply_glicko2_shadow_for_match(p_match_result_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_mr match_results%ROWTYPE;
  v_count_p integer;
  v_distinct_players integer;
  v_t1_count integer;
  v_t2_count integer;
  v_t1_won boolean;
  v_updated integer := 0;
BEGIN
  IF p_match_result_id IS NULL THEN
    RETURN jsonb_build_object('error', 'Missing match_result_id');
  END IF;

  SELECT * INTO v_mr
  FROM public.match_results
  WHERE id = p_match_result_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Match result not found');
  END IF;

  IF v_mr.match_winner IS NULL OR v_mr.match_winner NOT IN ('team1', 'team2', 'draw') THEN
    RETURN jsonb_build_object('error', 'Match must have winner team1/team2 or draw');
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.glicko2_shadow_history h
    WHERE h.match_id = v_mr.match_id
    LIMIT 1
  ) THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_applied', true,
      'players_updated', (
        SELECT COUNT(*)::int
        FROM public.glicko2_shadow_history h
        WHERE h.match_id = v_mr.match_id
      )
    );
  END IF;

  SELECT
    COUNT(*)::int,
    COUNT(DISTINCT user_id)::int,
    COUNT(*) FILTER (WHERE team = 1)::int,
    COUNT(*) FILTER (WHERE team = 2)::int
  INTO v_count_p, v_distinct_players, v_t1_count, v_t2_count
  FROM public.match_players
  WHERE match_id = v_mr.match_id;

  IF v_count_p <> 4 OR v_distinct_players <> 4 OR v_t1_count <> 2 OR v_t2_count <> 2 THEN
    RETURN jsonb_build_object('error', 'Glicko shadow requires exactly 2 unique players on each team');
  END IF;

  v_t1_won := (v_mr.match_winner = 'team1');

  INSERT INTO public.glicko2_shadow_ratings (user_id)
  SELECT DISTINCT mp.user_id
  FROM public.match_players mp
  WHERE mp.match_id = v_mr.match_id
  ON CONFLICT (user_id) DO NOTHING;

  WITH participants AS (
    SELECT
      mp.user_id,
      mp.team,
      sr.rating,
      sr.rd,
      sr.volatility
    FROM public.match_players mp
    JOIN public.glicko2_shadow_ratings sr ON sr.user_id = mp.user_id
    WHERE mp.match_id = v_mr.match_id
  ),
  team_stats AS (
    SELECT
      team,
      AVG(rating)::numeric AS avg_rating,
      sqrt(AVG(power(rd::numeric, 2)))::numeric AS rms_rd
    FROM participants
    GROUP BY team
  ),
  prepared AS (
    SELECT
      p.user_id,
      p.team,
      p.rating AS old_rating,
      p.rd AS old_rd,
      p.volatility AS old_volatility,
      CASE WHEN p.team = 1 THEN t2.avg_rating ELSE t1.avg_rating END AS opp_rating,
      CASE WHEN p.team = 1 THEN t2.rms_rd ELSE t1.rms_rd END AS opp_rd,
      CASE
        WHEN v_mr.match_winner = 'draw' THEN 0.5::numeric
        WHEN (p.team = 1 AND v_t1_won) OR (p.team = 2 AND NOT v_t1_won) THEN 1::numeric
        ELSE 0::numeric
      END AS outcome
    FROM participants p
    CROSS JOIN (SELECT avg_rating, rms_rd FROM team_stats WHERE team = 1) t1
    CROSS JOIN (SELECT avg_rating, rms_rd FROM team_stats WHERE team = 2) t2
  ),
  computed AS (
    SELECT
      pr.*,
      upd.new_rating,
      upd.new_rd,
      upd.new_volatility,
      upd.expected
    FROM prepared pr
    CROSS JOIN LATERAL public.glicko2_shadow_update_one(
      pr.old_rating,
      pr.old_rd,
      pr.old_volatility,
      pr.opp_rating,
      pr.opp_rd,
      pr.outcome,
      0.5,
      0.000001
    ) upd
  ),
  updated AS (
    UPDATE public.glicko2_shadow_ratings sr
    SET
      rating = c.new_rating,
      rd = c.new_rd,
      volatility = c.new_volatility,
      games_played = COALESCE(sr.games_played, 0) + 1,
      last_match_at = now(),
      updated_at = now()
    FROM computed c
    WHERE sr.user_id = c.user_id
    RETURNING sr.user_id
  ),
  inserted_history AS (
    INSERT INTO public.glicko2_shadow_history (
      match_id,
      user_id,
      old_rating,
      new_rating,
      old_rd,
      new_rd,
      old_volatility,
      new_volatility,
      expected,
      outcome
    )
    SELECT
      v_mr.match_id,
      c.user_id,
      c.old_rating,
      c.new_rating,
      c.old_rd,
      c.new_rd,
      c.old_volatility,
      c.new_volatility,
      c.expected,
      c.outcome
    FROM computed c
    ON CONFLICT (match_id, user_id) DO NOTHING
    RETURNING id
  )
  SELECT COUNT(*)::int
  INTO v_updated
  FROM inserted_history;

  RETURN jsonb_build_object(
    'success', true,
    'players_updated', COALESCE(v_updated, 0)
  );
END;
$function$;

-- --- Admin retter et resultat
CREATE OR REPLACE FUNCTION public.admin_correct_match_result_and_recalc_elo(p_match_result_id uuid, p_result jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_admin uuid := auth.uid();
  v_mr public.match_results%ROWTYPE;
  v_match_id uuid;
  v_player_id uuid;
  v_winner text;
  v_score_display text;
  v_elo jsonb;
BEGIN
  IF v_admin IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ikke logget ind');
  END IF;
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Kun admin kan rette kampresultater');
  END IF;
  IF p_match_result_id IS NULL OR p_result IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Manglende data');
  END IF;

  v_winner := nullif(trim(p_result->>'match_winner'), '');
  IF v_winner IS NULL OR v_winner NOT IN ('team1', 'team2', 'draw') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ugyldig vinder (team1, team2 eller draw)');
  END IF;

  v_score_display := nullif(trim(p_result->>'score_display'), '');
  IF v_score_display IS NULL OR length(v_score_display) < 1 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Manglende score_display');
  END IF;

  SELECT * INTO v_mr
  FROM public.match_results
  WHERE id = p_match_result_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Resultat ikke fundet');
  END IF;

  IF v_mr.confirmed IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Kun bekræftede resultater kan rettes her');
  END IF;

  v_match_id := v_mr.match_id;

  DELETE FROM public.elo_history WHERE match_id = v_match_id;

  IF to_regclass('public.glicko2_shadow_history') IS NOT NULL THEN
    DELETE FROM public.glicko2_shadow_history WHERE match_id = v_match_id;
  END IF;

  FOR v_player_id IN
    SELECT mp.user_id
    FROM public.match_players mp
    WHERE mp.match_id = v_match_id
  LOOP
    PERFORM public.recalc_profile_stats_from_elo_history(v_player_id);
  END LOOP;

  UPDATE public.matches
  SET status = 'in_progress', completed_at = NULL
  WHERE id = v_match_id;

  UPDATE public.match_results
  SET
    set1_team1 = nullif(p_result->>'set1_team1', '')::int,
    set1_team2 = nullif(p_result->>'set1_team2', '')::int,
    set1_tb1 = nullif(p_result->>'set1_tb1', '')::int,
    set1_tb2 = nullif(p_result->>'set1_tb2', '')::int,
    set2_team1 = nullif(p_result->>'set2_team1', '')::int,
    set2_team2 = nullif(p_result->>'set2_team2', '')::int,
    set2_tb1 = nullif(p_result->>'set2_tb1', '')::int,
    set2_tb2 = nullif(p_result->>'set2_tb2', '')::int,
    set3_team1 = nullif(p_result->>'set3_team1', '')::int,
    set3_team2 = nullif(p_result->>'set3_team2', '')::int,
    set3_tb1 = nullif(p_result->>'set3_tb1', '')::int,
    set3_tb2 = nullif(p_result->>'set3_tb2', '')::int,
    sets_won_team1 = nullif(p_result->>'sets_won_team1', '')::int,
    sets_won_team2 = nullif(p_result->>'sets_won_team2', '')::int,
    match_winner = v_winner,
    score_display = v_score_display,
    confirmed = true
  WHERE id = p_match_result_id;

  v_elo := public.apply_elo_for_match_core(p_match_result_id, v_admin, true);

  IF COALESCE(v_elo->>'success', 'false')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION '%', coalesce(v_elo->>'error', 'ELO kunne ikke genberegnes')
      USING DETAIL = coalesce(v_elo::text, '');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'match_id', v_match_id,
    'score_display', v_score_display,
    'elo', v_elo
  );
END;
$function$;

-- --- Kampe, hvor resultatet aldrig kom
CREATE OR REPLACE FUNCTION public.expire_abandoned_in_progress_matches()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_count integer := 0;
BEGIN
  UPDATE public.matches mt
  SET status = 'cancelled',
      seeking_player = false
  WHERE (mt.status = 'in_progress' OR (mt.status IN ('open', 'full') AND (SELECT count(*) FROM public.match_players mp WHERE mp.match_id = mt.id) >= 4))
    -- At tiden er gået, gør ikke en kamp ugyldig (ejeren 25. dec. 2026): den bliver stående i to
    -- uger fra kampen, eller fra resultatet sidst blev afvist, så man kan nå at skrive resultatet.
    AND greatest(public.match_end_at(mt.date, mt.time, mt.time_end), mt.result_rejected_at) < now() - interval '14 days'
    AND NOT EXISTS (SELECT 1 FROM public.match_results r WHERE r.match_id = mt.id);

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;
