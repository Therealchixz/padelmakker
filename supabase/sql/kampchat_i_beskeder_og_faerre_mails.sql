-- Ejeren 24. dec. 2026: "Kun notifikationer, og byg alle tre forslag".
--
--  1. Afbud, "Kampen er nu din", ledig plads på ventelisten og "Du er fjernet fra kampen" giver
--     kun en besked i appen og på telefonen, ikke også en mail. Aflyst, ændret, dagen før,
--     invitationer og en ny spillers første besked mailes som før.
--  2. my_group_chats(): kampenes og turneringernes chat står nu under Beskeder. Funktionen giver
--     hver samtale med den nyeste besked og antal ulæste, så listen og tallet på Beskeder-knappen
--     altid passer sammen.

-- --- 1. Kun notifikation ------------------------------------------------------
-- Uændret bortset fra emailed_at.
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
  -- emailed_at udfyldt = ingen mail om den her (se get_due_match_emails).
  INSERT INTO public.notifications (user_id, type, title, body, match_id, read, emailed_at)
  VALUES (p_user_id, 'match_updated', p_title, p_body, p_match_id, false, now());
  RETURN jsonb_build_array(jsonb_build_object(
    'user_id', p_user_id, 'type', 'match_updated', 'title', p_title, 'body', p_body
  ));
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
  -- emailed_at udfyldt = ingen mail om den her (se get_due_match_emails).
  INSERT INTO public.notifications (user_id, type, title, body, match_id, read, emailed_at)
  VALUES (p_target_user_id, 'match_cancelled', v_title, v_body, p_match_id, false, now());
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

-- --- 2. Samtalerne om mine kampe, turneringer og hold ---------------------------
-- Kører med spillerens egne rettigheder: man får kun det, man i forvejen må læse, og kun kampe og
-- turneringer, man selv er med i (en admin får altså ikke andres). Kun chats, hvor der er skrevet
-- noget, og kun de seneste 60 dage.
--
-- 'hold' er liga-holdenes chats. Listen over dem hentes et andet sted; her er kun den, der er noget
-- ulæst i. Beskeden peger på ligaen, så det er holdet, som en anden sidst har skrevet til.
CREATE OR REPLACE FUNCTION public.my_group_chats()
 RETURNS TABLE (
   kind text, id uuid, name text, format text, day date, start_time text, court_name text,
   last_message jsonb, unread integer
 )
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

COMMENT ON FUNCTION public.my_group_chats() IS
  'Beskeder: samtalerne i mine kampe og turneringer med nyeste besked og antal ulæste, og de liga-hold, der er noget ulæst fra.';
REVOKE ALL ON FUNCTION public.my_group_chats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_group_chats() TO authenticated;
