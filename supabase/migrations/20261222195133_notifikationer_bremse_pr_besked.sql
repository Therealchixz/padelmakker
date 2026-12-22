-- =============================================================================
-- Notifikationer: bremsen taeller pr. besked, ikke pr. modtager (dec. 2026)
-- =============================================================================
-- Foer kaldte create_notifications_for_users() enkelt-funktionen en gang pr. modtager,
-- og hver gang talte med i graensen paa 40 i timen. I en kamp med fire spillere stoppede
-- alle notifikationer derfor efter ca. 13 chatbeskeder, og i en stor Americano efter et par.
-- En enkelt modtager, der havde forladt kampen, stoppede ogsaa beskeden til de andre.
--
-- "Mangler 1 spiller" virkede slet ikke: appen saetter seeking_player_notified_at, FOER den
-- sender, og pausen paa 30 minutter blev maalt paa netop det felt. Alle kald blev afvist
-- (sidste besked er fra maj 2026). Pausen maales nu paa de beskeder, der faktisk er sendt.
--
--   _create_notification_core()       tjekker adgang og opretter en besked. Kun internt.
--   _notification_call_guard()        bremsen: en gang pr. kald. Kun internt.
--   create_notification_for_user()    en modtager.
--   create_notifications_for_users()  flere modtagere; dem man ikke maa skrive til, springes over.
-- =============================================================================

CREATE OR REPLACE FUNCTION public._create_notification_core(
  p_user_id uuid,
  p_type text,
  p_title text,
  p_body text,
  p_match_id uuid DEFAULT NULL,
  p_entity_type text DEFAULT NULL,
  p_entity_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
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
    IF public._skip_duplicate_entity_notification(p_user_id, p_type, v_et, p_entity_id, 24) THEN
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
$$;

CREATE OR REPLACE FUNCTION public._notification_call_guard(p_type text, p_match_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
BEGIN
  IF p_type = 'seeking_player' THEN
    IF p_match_id IS NULL THEN
      RAISE EXCEPTION 'Manglende match_id';
    END IF;
    -- Laas kampen, saa to samtidige tryk ikke begge kommer igennem.
    PERFORM 1 FROM public.matches m WHERE m.id = p_match_id FOR UPDATE;
    IF EXISTS (
      SELECT 1 FROM public.notifications n
      WHERE n.match_id = p_match_id
        AND n.type = 'seeking_player'
        AND n.created_at > now() - interval '30 minutes'
    ) THEN
      RAISE EXCEPTION 'Vent 30 min. før du råber op igen';
    END IF;
    PERFORM public._rpc_rate_limit_or_raise('seeking_player', 3, 3600);
    RETURN;
  END IF;
  PERFORM public._rpc_rate_limit_or_raise('notification', 60, 3600);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_notification_for_user(
  p_user_id uuid,
  p_type text,
  p_title text,
  p_body text,
  p_match_id uuid DEFAULT NULL,
  p_entity_type text DEFAULT NULL,
  p_entity_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Ikke logget ind';
  END IF;
  PERFORM public._notification_call_guard(p_type, p_match_id);
  PERFORM public._create_notification_core(p_user_id, p_type, p_title, p_body, p_match_id, p_entity_type, p_entity_id);
  IF p_type = 'seeking_player' THEN
    UPDATE public.matches SET seeking_player_notified_at = now() WHERE id = p_match_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_notifications_for_users(
  p_user_ids uuid[],
  p_type text,
  p_title text,
  p_body text,
  p_match_id uuid DEFAULT NULL,
  p_entity_type text DEFAULT NULL,
  p_entity_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_ids uuid[];
  v_uid uuid;
  v_count integer := 0;
  v_last_error text;
  -- Disse kan sendes til folk uden for kampen, saa her taeller hver modtager med.
  v_per_recipient boolean := p_type IN ('match_invite', 'americano_invite');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Ikke logget ind';
  END IF;

  SELECT array_agg(DISTINCT x) INTO v_ids
  FROM unnest(coalesce(p_user_ids, '{}'::uuid[])) AS x
  WHERE x IS NOT NULL;
  IF v_ids IS NULL THEN
    RETURN 0;
  END IF;
  IF cardinality(v_ids) > 200 THEN
    RAISE EXCEPTION 'For mange modtagere';
  END IF;
  IF p_type = 'seeking_player' AND cardinality(v_ids) > 20 THEN
    RAISE EXCEPTION 'For mange modtagere';
  END IF;

  IF NOT v_per_recipient THEN
    PERFORM public._notification_call_guard(p_type, p_match_id);
  END IF;

  FOREACH v_uid IN ARRAY v_ids LOOP
    BEGIN
      IF v_per_recipient THEN
        PERFORM public._notification_call_guard(p_type, p_match_id);
      END IF;
      PERFORM public._create_notification_core(v_uid, p_type, p_title, p_body, p_match_id, p_entity_type, p_entity_id);
      v_count := v_count + 1;
    EXCEPTION WHEN OTHERS THEN
      -- Spring denne modtager over (fx en, der har forladt kampen); de andre skal have besked.
      v_last_error := SQLERRM;
    END;
  END LOOP;

  IF v_count = 0 THEN
    RAISE EXCEPTION '%', coalesce(v_last_error, 'Kunne ikke sende notifikationen');
  END IF;

  IF p_type = 'seeking_player' THEN
    UPDATE public.matches SET seeking_player_notified_at = now() WHERE id = p_match_id;
  END IF;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public._create_notification_core(uuid, text, text, text, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._notification_call_guard(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._create_notification_core(uuid, text, text, text, uuid, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public._notification_call_guard(text, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.create_notification_for_user(uuid, text, text, text, uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_notifications_for_users(uuid[], text, text, text, uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_notification_for_user(uuid, text, text, text, uuid, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_notifications_for_users(uuid[], text, text, text, uuid, text, uuid) TO authenticated, service_role;
