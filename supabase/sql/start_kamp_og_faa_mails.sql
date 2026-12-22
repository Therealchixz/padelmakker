-- =============================================================================
-- "Start kamp" er tilbage, og kun de vigtigste mails (ejeren 22. dec. 2026)
-- =============================================================================
--  1. start_full_match(): alle fire spillere kan starte kampen, fra en time foer.
--     Kampen gaar ikke laengere i gang af sig selv (auto_start_full_matches vaek).
--  2. En fuld kamp aflyses ikke, fordi ingen trykkede. Resultatet kan tastes i to
--     doegn efter kampen; saa lukkes den (expire_abandoned_in_progress_matches).
--  3. mark_match_not_played(): "Kampen blev ikke spillet" lukker kampen og siger det
--     til de andre.
--  4. get_due_match_emails(): kun mail, naar en kamp er aflyst eller aendret, og
--     dagen foer man skal spille. Alt andet er kun en notifikation.
-- =============================================================================

-- --- 1. Start kamp --------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.start_full_match(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_match public.matches%ROWTYPE;
  v_status text;
  v_start timestamptz;
  v_end timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.match_players mp WHERE mp.match_id = p_match_id AND mp.user_id = v_uid
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_match');
  END IF;

  v_status := lower(coalesce(v_match.status, 'open'));
  -- To, der trykker samtidig, skal ikke give en fejl.
  IF v_status = 'in_progress' THEN
    RETURN jsonb_build_object('success', true, 'already_started', true);
  END IF;
  IF v_status NOT IN ('open', 'full') THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_locked');
  END IF;

  IF (SELECT count(*) FROM public.match_players mp WHERE mp.match_id = p_match_id AND mp.team = 1) <> 2
     OR (SELECT count(*) FROM public.match_players mp WHERE mp.match_id = p_match_id AND mp.team = 2) <> 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_full');
  END IF;

  v_start := public.match_start_at(v_match.date, v_match.time);
  v_end := public.match_end_at(v_match.date, v_match.time, v_match.time_end);
  IF v_start IS NOT NULL AND now() < v_start - interval '1 hour' THEN
    RETURN jsonb_build_object('success', false, 'error', 'too_early');
  END IF;

  UPDATE public.matches
  SET status = 'in_progress',
      started_by = v_uid,
      -- Startes den foerst, naar resultatet tastes, passer det aftalte tidspunkt bedst.
      started_at = CASE WHEN v_end IS NOT NULL AND now() > v_end THEN v_start ELSE now() END,
      seeking_player = false,
      current_players = 4
  WHERE id = p_match_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- --- 3. Kampen blev ikke spillet ------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_match_not_played(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_match public.matches%ROWTYPE;
  v_status text;
  v_name text;
  v_other uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.match_players mp WHERE mp.match_id = p_match_id AND mp.user_id = v_uid
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_match');
  END IF;

  v_status := lower(coalesce(v_match.status, 'open'));
  IF v_status = 'cancelled' THEN
    RETURN jsonb_build_object('success', true, 'already_closed', true);
  END IF;
  IF v_status NOT IN ('open', 'full', 'in_progress') THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_locked');
  END IF;

  -- Foer kampen melder man sig fra eller sletter den i stedet.
  IF public.match_start_at(v_match.date, v_match.time) > now() THEN
    RETURN jsonb_build_object('success', false, 'error', 'too_early');
  END IF;

  IF EXISTS (SELECT 1 FROM public.match_results r WHERE r.match_id = p_match_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'has_result');
  END IF;

  UPDATE public.matches
  SET status = 'cancelled', seeking_player = false
  WHERE id = p_match_id;

  SELECT coalesce(nullif(split_part(btrim(coalesce(full_name, name, '')), ' ', 1), ''), 'En spiller')
  INTO v_name FROM public.profiles WHERE id = v_uid;

  FOR v_other IN
    SELECT mp.user_id FROM public.match_players mp
    WHERE mp.match_id = p_match_id AND mp.user_id IS NOT NULL AND mp.user_id <> v_uid
  LOOP
    PERFORM public._insert_system_notification(
      v_other, 'match_cancelled', 'Kampen er lukket',
      coalesce(v_name, 'En spiller') || ' har meldt, at jeres kamp'
        || CASE WHEN btrim(coalesce(v_match.court_name, '')) <> '' THEN ' på ' || btrim(v_match.court_name) ELSE '' END
        || ' ikke blev spillet. Den tæller ikke med nogen steder.',
      p_match_id);
  END LOOP;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- --- 2. Oprydning uden automatisk start ------------------------------------------
CREATE OR REPLACE FUNCTION public.expire_unstarted_matches_notify()
RETURNS TABLE (
  kind text, entity_type text, entity_id uuid, user_id uuid,
  match_id uuid, label text, fmt text, start_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH expired AS (
    UPDATE public.matches mt
    SET status = 'cancelled',
        seeking_player = false,
        current_players = 0
    WHERE mt.status IN ('open', 'full')
      AND mt.started_at IS NULL
      AND public.match_end_at(mt.date, mt.time, mt.time_end) < now()
      -- En fuld kamp aflyses ikke, fordi ingen trykkede "Start kamp".
      AND NOT (SELECT count(*) FROM public.match_players mp WHERE mp.match_id = mt.id) >= 4
      AND NOT EXISTS (SELECT 1 FROM public.match_results r WHERE r.match_id = mt.id)
    RETURNING mt.id, mt.creator_id, mt.court_name, public.match_start_at(mt.date, mt.time) AS s_at
  ),
  people AS (
    SELECT e.id, e.court_name, e.s_at, mp.user_id AS uid
    FROM expired e JOIN public.match_players mp ON mp.match_id = e.id
    WHERE mp.user_id IS NOT NULL
    UNION
    SELECT e.id, e.court_name, e.s_at, e.creator_id
    FROM expired e WHERE e.creator_id IS NOT NULL
  )
  SELECT 'match_expired'::text, 'match'::text, p.id, p.uid, p.id,
         p.court_name, NULL::text, p.s_at
  FROM people p
  -- En gammel kamp, der foerst ryddes op nu, skal ikke give en besked.
  WHERE p.s_at > now() - interval '24 hours';
END;
$$;

CREATE OR REPLACE FUNCTION public.expire_unstarted_matches()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  UPDATE public.matches mt
  SET status = 'cancelled',
      seeking_player = false,
      current_players = 0
  WHERE mt.status IN ('open', 'full')
    AND mt.started_at IS NULL
    AND public.match_end_at(mt.date, mt.time, mt.time_end) < now()
    AND NOT (SELECT count(*) FROM public.match_players mp WHERE mp.match_id = mt.id) >= 4
    AND NOT EXISTS (SELECT 1 FROM public.match_results r WHERE r.match_id = mt.id);

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

DROP FUNCTION IF EXISTS public.auto_start_full_matches();

-- Kampe med fire spillere, hvor hverken resultat eller "blev ikke spillet" er meldt,
-- lukkes to doegn efter slut. Gaelder nu ogsaa, naar ingen trykkede "Start kamp".
CREATE OR REPLACE FUNCTION public.expire_abandoned_in_progress_matches()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  UPDATE public.matches mt
  SET status = 'cancelled',
      seeking_player = false
  WHERE (mt.status = 'in_progress' OR (mt.status IN ('open', 'full') AND (SELECT count(*) FROM public.match_players mp WHERE mp.match_id = mt.id) >= 4))
    AND public.match_end_at(mt.date, mt.time, mt.time_end) < now() - interval '48 hours'
    AND NOT EXISTS (SELECT 1 FROM public.match_results r WHERE r.match_id = mt.id);

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_due_reminders()
RETURNS TABLE (
  kind text, entity_type text, entity_id uuid, user_id uuid,
  match_id uuid, label text, fmt text, start_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  with m as (
    select mt.id, mt.court_name, mt.creator_id, mt.status,
      public.match_start_at(mt.date, mt.time) as start_at,
      public.match_end_at(mt.date, mt.time, mt.time_end) as end_at,
      (select count(*) from match_players mp where mp.match_id = mt.id) as player_count
    from matches mt
    where mt.status in ('open','full','in_progress') and mt.time ~ '^\d{1,2}:\d{2}'
  ),
  match_reminders as (
    select k.kind, 'match'::text as entity_type, m.id as entity_id, mp.user_id,
           m.id as match_id, m.court_name as label, null::text as fmt, m.start_at
    from m
    join match_players mp on mp.match_id = m.id
    cross join lateral (values
      ('reminder_24h', m.start_at between now()+interval '23 hours 45 minutes' and now()+interval '24 hours 15 minutes'),
      ('reminder_1h',  m.start_at between now()+interval '45 minutes' and now()+interval '75 minutes')
    ) as k(kind, due)
    where k.due
      and m.player_count >= 4
  ),
  -- Mangler der stadig spillere, siger vi til, mens man kan naa at goere noget.
  -- fmt baerer antallet, der mangler.
  need_players as (
    select k.kind, 'match'::text as entity_type, m.id as entity_id, mp.user_id,
           m.id as match_id, m.court_name as label, (4 - m.player_count)::text as fmt, m.start_at
    from m
    join match_players mp on mp.match_id = m.id
    cross join lateral (values
      ('need_players_24h', m.start_at between now()+interval '23 hours 45 minutes' and now()+interval '24 hours 15 minutes'),
      ('need_players_3h',  m.start_at between now()+interval '2 hours 45 minutes' and now()+interval '3 hours 15 minutes')
    ) as k(kind, due)
    where k.due
      and m.status in ('open','full')
      and m.player_count between 1 and 3
  ),
  -- Alle fire maa taste resultatet, saa alle fire faar beskeden.
  result_nudges as (
    select k.kind, 'match'::text as entity_type, m.id as entity_id,
           mp.user_id, m.id as match_id, m.court_name as label, null::text as fmt, m.start_at
    from m
    join match_players mp on mp.match_id = m.id
    cross join lateral (values
      ('result_nudge', m.end_at between now()-interval '2 hours 30 minutes' and now()-interval '1 hour 30 minutes'),
      ('result_nudge_late', m.end_at between now()-interval '24 hours 30 minutes' and now()-interval '23 hours 30 minutes')
    ) as k(kind, due)
    where k.due
      -- Ogsaa naar ingen har trykket "Start kamp": resultatet kan stadig tastes.
      and m.status in ('open','full','in_progress')
      and m.player_count >= 4
      and not exists (select 1 from match_results r where r.match_id = m.id)
  ),
  am as (
    select t.id, t.name, t.format, t.player_slots,
      ((t.tournament_date::text || ' ' || substring(t.time_slot from '^\d{1,2}:\d{2}'))::timestamp
        at time zone 'Europe/Copenhagen') as start_at,
      (select count(*) from americano_participants ap where ap.tournament_id = t.id) as participant_count
    from americano_tournaments t
    where t.status not in ('completed','cancelled') and t.time_slot ~ '^\d{1,2}:\d{2}'
  ),
  am_reminders as (
    select k.kind, 'americano'::text as entity_type, am.id as entity_id, ap.user_id,
           null::uuid as match_id, am.name as label, am.format as fmt, am.start_at
    from am
    join americano_participants ap on ap.tournament_id = am.id
    cross join lateral (values
      ('reminder_24h', am.start_at between now()+interval '23 hours 45 minutes' and now()+interval '24 hours 15 minutes'),
      ('reminder_1h',  am.start_at between now()+interval '45 minutes' and now()+interval '75 minutes')
    ) as k(kind, due)
    where k.due
      and am.participant_count >= coalesce(am.player_slots, 4)
  ),
  proposal_deadlines as (
    select 'proposal_deadline'::text as kind,
           'match_proposal'::text as entity_type,
           pr.id as entity_id,
           mem.user_id,
           null::uuid as match_id,
           to_char(pr.play_date, 'DD/MM') || ' kl. ' || to_char(pr.start_time, 'HH24:MI') as label,
           null::text as fmt,
           pr.expires_at as start_at
    from match_proposals pr
    join match_proposal_members mem on mem.proposal_id = pr.id
    where pr.status = 'pending'
      and mem.response = 'pending'
      and pr.expires_at between now() + interval '20 minutes' and now() + interval '3 hours'
      and pr.created_at <= now() - interval '45 minutes'
      and (select count(*) from match_proposal_members mem_all where mem_all.proposal_id = pr.id) >= 4
  ),
  all_due as (
    select * from match_reminders
    union all select * from need_players
    union all select * from result_nudges
    union all select * from am_reminders
    union all select * from proposal_deadlines
  )
  select d.kind, d.entity_type, d.entity_id, d.user_id, d.match_id, d.label, d.fmt, d.start_at
  from all_due d
  where d.user_id is not null
    and not exists (
      select 1 from reminder_log rl
      where rl.entity_type = d.entity_type and rl.entity_id = d.entity_id
        and rl.kind = d.kind and rl.user_id = d.user_id
    );
$$;

-- --- 4. Kun de vigtigste mails ---------------------------------------------------
-- Aflyst, aendret (dag, tid eller bane) og dagen foer. Beskeder, tilmeldinger,
-- afbud, invitationer, resultater og paamindelser samme dag er kun notifikationer.
--
--  * Beskeden skal have ligget ulaest i 3 minutter (30, hvis personen har push).
--  * Er personen inde i appen lige nu, venter mailen.
--  * Er kampen begyndt, sendes ingen mail om den.
--  * verified = false: e-mailen er skrevet ved oprettelsen, men aldrig bekraeftet.
--    Saa sender funktionen en neutral mail uden navne.
DROP FUNCTION IF EXISTS public.get_due_match_emails();
CREATE FUNCTION public.get_due_match_emails()
RETURNS TABLE (
  user_id uuid, email text, verified boolean, first_name text, items jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
SET row_security = off
AS $$
  WITH people AS (
    SELECT p.id,
           coalesce(nullif(btrim(u.email), ''), nullif(btrim(u.email_change), '')) AS email,
           (nullif(btrim(u.email), '') IS NOT NULL AND u.email_confirmed_at IS NOT NULL) AS verified,
           split_part(btrim(coalesce(nullif(btrim(p.full_name), ''), p.name, '')), ' ', 1) AS first_name,
           (p.last_active_at IS NULL OR p.last_active_at < now() - interval '4 minutes') AS away,
           EXISTS (SELECT 1 FROM public.push_subscriptions ps WHERE ps.user_id = p.id) AS has_push
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
    WHERE coalesce(p.is_banned, false) = false
      AND coalesce(p.notification_prefs -> 'email' ->> 'kampe', 'true') <> 'false'
  )
  SELECT pe.id, pe.email, pe.verified, pe.first_name,
         jsonb_agg(jsonb_build_object(
           'id', n.id, 'type', n.type, 'title', n.title, 'body', n.body,
           'match_id', n.match_id, 'entity_type', n.entity_type, 'entity_id', n.entity_id,
           'created_at', n.created_at,
           'match_date', m.date, 'match_time', m.time, 'court_name', m.court_name
         ) ORDER BY n.created_at)
  FROM public.notifications n
  JOIN people pe ON pe.id = n.user_id
  LEFT JOIN public.matches m ON m.id = n.match_id
  WHERE pe.email IS NOT NULL
    AND n.read = false
    AND n.emailed_at IS NULL
    AND n.created_at > now() - interval '12 hours'
    AND n.created_at <= now() - (CASE WHEN pe.has_push THEN interval '30 minutes' ELSE interval '3 minutes' END)
    AND (pe.away OR n.created_at < now() - interval '30 minutes')
    AND (
      n.type IN ('match_cancelled', 'match_updated', 'americano_cancelled', 'league_cancelled')
      -- Paamindelser: kun dagen foer ("i morgen"), ikke 3 timer og 1 time foer.
      OR (n.type IN ('match_reminder', 'tournament_reminder')
          AND (coalesce(n.title, '') || ' ' || coalesce(n.body, '')) LIKE '%i morgen%')
    )
    AND NOT (m.id IS NOT NULL AND coalesce(public.match_start_at(m.date, m.time) < now(), false))
    AND NOT (n.type = 'match_reminder' AND coalesce(m.status, '') = 'cancelled')
  GROUP BY pe.id, pe.email, pe.verified, pe.first_name;
$$;

-- --- Rettigheder ------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.start_full_match(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_match_not_played(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_full_match(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_match_not_played(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.expire_unstarted_matches_notify() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_unstarted_matches() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_abandoned_in_progress_matches() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_due_reminders() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_due_match_emails() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_unstarted_matches_notify() TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_unstarted_matches() TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_abandoned_in_progress_matches() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_due_reminders() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_due_match_emails() TO service_role;
