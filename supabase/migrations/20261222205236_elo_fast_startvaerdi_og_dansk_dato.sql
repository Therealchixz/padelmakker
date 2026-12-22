-- ELO regnes altid fra den faste startværdi 1000 (gennemgang, runde 2, dec. 2026)
--
-- Fejlen: startværdien blev taget fra "den første" kamp, sorteret efter dato og
-- derefter kampens tilfældige id. Spillede man sine to første kampe samme dag,
-- kunne kamp nr. 2 blive læst som den første, og så blev den første kamps point
-- talt med to gange (en spiller stod med 1039 i stedet for 1005). Af samme grund
-- fik det ingen virkning på ELO, når en spillers første kamp blev slettet eller rettet.
--
-- Alle spillere starter på 1000 (protect_elo_fields tvinger det ved oprettelse), og
-- alle ændringer, også admins justeringer, står som rækker i elo_history. Derfor er
-- ELO altid 1000 + summen af ændringerne, uanset rækkefølge.

CREATE OR REPLACE FUNCTION public.recalc_profile_stats_from_elo_history(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_delta numeric;
  v_games int;
  v_wins  int;
BEGIN
  SELECT
    COALESCE(SUM(CASE
      WHEN change IS NOT NULL THEN change::numeric
      WHEN new_rating IS NOT NULL AND old_rating IS NOT NULL THEN (new_rating - old_rating)::numeric
      ELSE 0 END), 0),
    COUNT(*) FILTER (WHERE match_id IS NOT NULL)::int,
    COUNT(*) FILTER (WHERE match_id IS NOT NULL AND result = 'win')::int
  INTO v_delta, v_games, v_wins
  FROM public.elo_history
  WHERE user_id = p_user_id;

  -- Bypass protect_elo_fields triggeren (transaction-scoped, nulstilles automatisk)
  PERFORM set_config('app.bypass_elo_protection', 'true', true);

  UPDATE public.profiles SET
    elo_rating   = GREATEST(100, ROUND(1000 + v_delta)::int),
    games_played = v_games,
    games_won    = v_wins
  WHERE id = p_user_id;
END;
$function$;

-- Datoen på en kamp skal være den danske dato. Serveren regner i UTC, så en kamp
-- afsluttet lige efter midnat kom til at stå på dagen før (og i forrige uge/måned).
ALTER TABLE public.elo_history
  ALTER COLUMN date SET DEFAULT ((now() AT TIME ZONE 'Europe/Copenhagen')::date);

-- Admins ELO-justering: samme mindstekrav som for Turnerings-ELO, og den skrives i
-- admin-loggen (det gjorde den ikke før).
CREATE OR REPLACE FUNCTION public.admin_adjust_elo(p_user_id uuid, p_new_elo integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_current_elo int;
  v_diff int;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Kun admins kan dette.';
  END IF;
  IF p_new_elo IS NULL OR p_new_elo < 100 THEN
    RAISE EXCEPTION 'Ugyldig ELO-værdi (min 100).';
  END IF;

  SELECT elo_rating INTO v_current_elo FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Brugerprofil ikke fundet';
  END IF;

  v_current_elo := COALESCE(v_current_elo, 1000);
  v_diff := p_new_elo - v_current_elo;
  IF v_diff <> 0 THEN
    INSERT INTO public.elo_history (user_id, old_rating, new_rating, change, result, match_id)
    VALUES (p_user_id, v_current_elo, p_new_elo, v_diff, 'adjustment', NULL);

    PERFORM public._admin_audit_log(
      'adjust_elo',
      p_user_id,
      jsonb_build_object('new_elo', p_new_elo, 'previous_elo', v_current_elo)
    );
  END IF;

  PERFORM set_config('app.bypass_elo_protection', 'true', true);
  PERFORM public.recalc_profile_stats_from_elo_history(p_user_id);
  SELECT elo_rating INTO v_current_elo FROM public.profiles WHERE id = p_user_id;
  RETURN v_current_elo;
END;
$function$;

-- Regn alle spillere med historik igennem én gang.
DO $$
DECLARE
  v_uid uuid;
BEGIN
  FOR v_uid IN SELECT DISTINCT user_id FROM public.elo_history WHERE user_id IS NOT NULL LOOP
    PERFORM public.recalc_profile_stats_from_elo_history(v_uid);
  END LOOP;
END;
$$;
