-- =============================================================================
-- Admin kan rette et liga-resultat med flere sæt (ejeren 23. dec. 2026).
-- Før tog funktionen kun imod ét sæt ("6-4"), selv om en ligakamp spilles bedst af tre.
-- Scoren skrives som i appen: "6-4, 3-6, 7-6 (TB 7-5)". Ét sæt er stadig lovligt,
-- fordi de første ligaer blev spillet sådan.
-- =============================================================================

-- Fejltekst på dansk, eller NULL når scoren er i orden.
CREATE OR REPLACE FUNCTION public._league_score_error(p_score text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_sets text[] := regexp_split_to_array(btrim(p_score), '\s*,\s*');
  v_count int := COALESCE(array_length(v_sets, 1), 0);
  v_m text[];
  v_a int;
  v_b int;
  v_tb_a int;
  v_tb_b int;
  v_won_a int := 0;
  v_won_b int := 0;
BEGIN
  IF v_count > 3 THEN
    RETURN 'En kamp har højst tre sæt';
  END IF;

  FOR i IN 1..v_count LOOP
    IF GREATEST(v_won_a, v_won_b) = 2 THEN
      RETURN 'Kampen var afgjort efter to sæt, så der kan ikke være et tredje';
    END IF;

    v_m := regexp_match(v_sets[i], '^(\d{1,2})-(\d{1,2})(?: \(TB (\d{1,2})-(\d{1,2})\))?$');
    IF v_m IS NULL THEN
      RETURN 'Scoren skal skrives som 6-4, 3-6, 7-5';
    END IF;
    v_a := v_m[1]::int;
    v_b := v_m[2]::int;
    v_tb_a := v_m[3]::int;
    v_tb_b := v_m[4]::int;

    IF NOT (
      (GREATEST(v_a, v_b) = 6 AND LEAST(v_a, v_b) <= 4)
      OR (GREATEST(v_a, v_b) = 7 AND LEAST(v_a, v_b) IN (5, 6))
    ) THEN
      RETURN 'Ugyldigt sæt. Et sæt slutter 6-0 til 6-4, 7-5 eller 7-6';
    END IF;

    IF v_tb_a IS NOT NULL AND NOT (
      LEAST(v_a, v_b) = 6
      AND GREATEST(v_tb_a, v_tb_b) >= 7
      AND abs(v_tb_a - v_tb_b) >= 2
      AND (v_tb_a > v_tb_b) = (v_a > v_b)
    ) THEN
      RETURN 'Ugyldig tiebreak. Den hører til 7-6 og vindes med mindst 7 point og 2 points forspring';
    END IF;

    IF v_a > v_b THEN
      v_won_a := v_won_a + 1;
    ELSE
      v_won_b := v_won_b + 1;
    END IF;
  END LOOP;

  IF v_count > 1 AND GREATEST(v_won_a, v_won_b) < 2 THEN
    RETURN 'Ved 1-1 i sæt skal det tredje sæt med';
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public._league_score_error(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_correct_league_match(
  p_match_id uuid,
  p_winner_id uuid,
  p_score_text text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_admin uuid := auth.uid();
  v_m public.league_matches%ROWTYPE;
  v_score text;
  v_error text;
BEGIN
  IF v_admin IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ikke logget ind');
  END IF;
  IF public.is_admin() IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Kun admin kan rette liga-resultater');
  END IF;
  IF p_match_id IS NULL OR p_winner_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Manglende kamp eller vinder');
  END IF;

  SELECT * INTO v_m
  FROM public.league_matches
  WHERE id = p_match_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Kamp ikke fundet');
  END IF;

  IF v_m.status <> 'reported' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Kun rapporterede kampe kan rettes her');
  END IF;

  IF p_winner_id NOT IN (v_m.team1_id, v_m.team2_id) AND NOT (v_m.team2_id IS NULL AND p_winner_id = v_m.team1_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vinder skal være et af holdene i kampen');
  END IF;

  v_score := nullif(btrim(p_score_text), '');
  IF v_score IS NOT NULL THEN
    v_error := public._league_score_error(v_score);
    IF v_error IS NOT NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', v_error);
    END IF;
  END IF;

  UPDATE public.league_matches
  SET
    winner_id = p_winner_id,
    score_text = v_score,
    status = 'reported',
    reported_by = COALESCE(v_m.reported_by, v_admin)
  WHERE id = p_match_id;

  RETURN jsonb_build_object(
    'ok', true,
    'match_id', p_match_id,
    'league_id', v_m.league_id,
    'winner_id', p_winner_id,
    'score_text', v_score
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_correct_league_match(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_correct_league_match(uuid, uuid, text) TO authenticated;
