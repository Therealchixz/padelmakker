-- 2v2: gem hvert sæt, når det er slut (ejeren 25. dec. 2026).
--
--   * Sættene gemmes på kampen (matches.live_sets), mens der spilles, så alle fire kan se
--     stillingen. Først når én trykker "Afslut kampen" og sender, bliver det til et resultat.
--   * save_match_set(): gemmer, retter eller sletter ét sæt. To, der gemmer det samme sæt
--     samtidig, skriver ikke oven i hinanden: den første gælder, og den anden får den at se.
--   * mark_match_not_played(): kampen kan også være stoppet undervejs, så beskeden til de andre
--     siger "lukket uden resultat" i stedet for "blev ikke spillet".
--   * get_due_reminders(): er der gemt sæt, mangler de kun at afslutte kampen, og så siger
--     beskeden det.
--
-- mark_match_not_played, undo_match_start, get_due_reminders og guard_matches_client_update er
-- uændrede bortset fra linjerne om sæt og ordlyden. Rettighederne følger med (CREATE OR REPLACE).

ALTER TABLE public.matches
  ADD COLUMN live_sets jsonb NOT NULL DEFAULT '[]'::jsonb
  CONSTRAINT matches_live_sets_check CHECK (
    CASE WHEN jsonb_typeof(live_sets) = 'array' THEN jsonb_array_length(live_sets) <= 3 ELSE false END
  );

COMMENT ON COLUMN public.matches.live_sets IS
  'Sæt, der er gemt, mens kampen spilles: [{"team1":6,"team2":3,"tb1":null,"tb2":null}]. Skrives kun af save_match_set().';

-- --- Er sættet spillet færdigt? Samme regel som padelSetError i src/lib/padelSetRules.js. ---
CREATE FUNCTION public._padel_set_finished(p_team1 integer, p_team2 integer, p_tb1 integer, p_tb2 integer)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(
    p_team1 >= 0 AND p_team2 >= 0
    AND CASE
      WHEN greatest(p_team1, p_team2) = 7 AND least(p_team1, p_team2) = 6 THEN
        (p_tb1 IS NULL AND p_tb2 IS NULL)
        OR coalesce(
          least(p_tb1, p_tb2) >= 0 AND greatest(p_tb1, p_tb2) >= 7 AND abs(p_tb1 - p_tb2) >= 2
          AND p_tb1 IS NOT NULL AND p_tb2 IS NOT NULL
          AND (p_team1 > p_team2) = (p_tb1 > p_tb2), false)
      WHEN greatest(p_team1, p_team2) = 6 THEN least(p_team1, p_team2) <= 4 AND p_tb1 IS NULL AND p_tb2 IS NULL
      WHEN greatest(p_team1, p_team2) = 7 THEN least(p_team1, p_team2) = 5 AND p_tb1 IS NULL AND p_tb2 IS NULL
      ELSE false
    END, false);
$function$;

-- --- Gem, ret eller slet ét sæt -------------------------------------------------------------
CREATE FUNCTION public.save_match_set(
  p_match_id uuid,
  p_set integer,
  p_team1 integer DEFAULT NULL,
  p_team2 integer DEFAULT NULL,
  p_tb1 integer DEFAULT NULL,
  p_tb2 integer DEFAULT NULL,
  p_replace boolean DEFAULT false
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_match public.matches%ROWTYPE;
  v_started jsonb;
  v_sets jsonb;
  v_count integer;
  v_decided boolean;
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
  IF EXISTS (SELECT 1 FROM public.match_results r WHERE r.match_id = p_match_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'has_result');
  END IF;

  IF v_match.status NOT IN ('open', 'full', 'in_progress') THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_locked');
  END IF;

  v_sets := v_match.live_sets;
  v_count := jsonb_array_length(v_sets);
  IF p_set IS NULL OR p_set < 1 OR p_set > 3 OR p_set > v_count + 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'set_order', 'sets', v_sets);
  END IF;

  IF p_team1 IS NULL AND p_team2 IS NULL THEN
    -- Slet: sættet og dem efter.
    SELECT coalesce(jsonb_agg(x.e ORDER BY x.i), '[]'::jsonb) INTO v_sets
    FROM jsonb_array_elements(v_match.live_sets) WITH ORDINALITY AS x(e, i)
    WHERE x.i < p_set;
  ELSE
    -- En anden var hurtigere: vis deres i stedet for at skrive oven i.
    IF p_set <= v_count AND NOT coalesce(p_replace, false) THEN
      RETURN jsonb_build_object('success', true, 'already', true, 'sets', v_sets);
    END IF;
    IF NOT public._padel_set_finished(p_team1, p_team2, p_tb1, p_tb2) THEN
      RETURN jsonb_build_object('success', false, 'error', 'bad_set', 'sets', v_sets);
    END IF;

    -- Glemte alle at trykke "Start kamp", startes den her.
    IF v_match.status <> 'in_progress' THEN
      v_started := public.start_full_match(p_match_id);
      IF NOT coalesce((v_started ->> 'success')::boolean, false) THEN
        RETURN v_started;
      END IF;
    END IF;

    SELECT coalesce(jsonb_agg(x.e ORDER BY x.i), '[]'::jsonb) INTO v_sets
    FROM (
      SELECT o.e, o.i FROM jsonb_array_elements(v_match.live_sets) WITH ORDINALITY AS o(e, i) WHERE o.i <> p_set
      UNION ALL
      SELECT jsonb_build_object('team1', p_team1, 'team2', p_team2, 'tb1', p_tb1, 'tb2', p_tb2), p_set
    ) AS x(e, i);

    -- Vandt det samme hold de to første, er kampen afgjort, og så er der ikke noget tredje sæt.
    v_decided := jsonb_array_length(v_sets) >= 2
      AND ((v_sets -> 0 ->> 'team1')::int > (v_sets -> 0 ->> 'team2')::int)
        = ((v_sets -> 1 ->> 'team1')::int > (v_sets -> 1 ->> 'team2')::int);
    IF v_decided AND jsonb_array_length(v_sets) = 3 THEN
      IF p_set = 3 THEN
        RETURN jsonb_build_object('success', false, 'error', 'decided', 'sets', v_match.live_sets);
      END IF;
      v_sets := v_sets - 2;
    END IF;
  END IF;

  UPDATE public.matches SET live_sets = v_sets WHERE id = p_match_id;
  RETURN jsonb_build_object('success', true, 'sets', v_sets);
END;
$function$;

-- --- "Luk kampen uden resultat": beskeden til de andre ----------------------------------------
CREATE OR REPLACE FUNCTION public.mark_match_not_played(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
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
      coalesce(v_name, 'En spiller') || ' har lukket jeres kamp'
        || CASE WHEN btrim(coalesce(v_match.court_name, '')) <> '' THEN ' på ' || btrim(v_match.court_name) ELSE '' END
        || ' uden resultat. Den tæller ikke med nogen steder.',
      p_match_id);
  END LOOP;

  RETURN jsonb_build_object('success', true);
END;
$function$;

-- --- "Fortryd start": så er der heller ingen sæt ------------------------------------------------
CREATE OR REPLACE FUNCTION public.undo_match_start(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_match public.matches%ROWTYPE;
  v_players integer;
BEGIN
  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;
  IF v_uid IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.match_players mp WHERE mp.match_id = p_match_id AND mp.user_id = v_uid
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_match');
  END IF;
  IF v_match.status IN ('open', 'full') THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  IF v_match.status <> 'in_progress' OR EXISTS (SELECT 1 FROM public.match_results r WHERE r.match_id = p_match_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'has_result');
  END IF;
  SELECT count(*) INTO v_players FROM public.match_players mp WHERE mp.match_id = p_match_id;
  UPDATE public.matches
  SET status = CASE WHEN v_players >= coalesce(max_players, 4) THEN 'full' ELSE 'open' END,
      started_by = NULL, started_at = NULL, current_players = v_players, live_sets = '[]'::jsonb
  WHERE id = p_match_id;
  RETURN jsonb_build_object('success', true);
END;
$function$;

-- --- Påmindelser ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_due_reminders()
 RETURNS TABLE(kind text, entity_type text, entity_id uuid, user_id uuid, match_id uuid, label text, fmt text, start_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with m as (
    select mt.id, mt.court_name, mt.creator_id, mt.status, jsonb_array_length(mt.live_sets) as saved_sets,
      public.match_start_at(mt.date, mt.time) as start_at,
      public.match_end_at(mt.date, mt.time, mt.time_end) as end_at,
      (select count(*) from match_players mp where mp.match_id = mt.id) as player_count
    from matches mt
    where mt.status in ('open','full','in_progress') and mt.time ~ '^\d{1,2}:\d{2}'
      and mt.date between (now() at time zone 'Europe/Copenhagen')::date - 3 and (now() at time zone 'Europe/Copenhagen')::date + 3
  ),
  match_reminders as (
    select k.kind, 'match'::text as entity_type, m.id as entity_id, mp.user_id,
           m.id as match_id, m.court_name as label, null::text as fmt, m.start_at
    from m
    join match_players mp on mp.match_id = m.id
    cross join lateral (values
      -- En time at give af: bliver kampen fuld imens, når den sidste også at få den.
      ('reminder_24h', now() >= public._remind_day_before(m.start_at) and now() < public._remind_day_before(m.start_at) + interval '1 hour'),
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
    cross join lateral (
      -- 3 timer før, men ikke før kl. 7. Er der under en time til, er det for sent at finde nogen.
      select greatest(
        m.start_at - interval '3 hours 15 minutes',
        (date_trunc('day', m.start_at at time zone 'Europe/Copenhagen') + interval '7 hours') at time zone 'Europe/Copenhagen'
      ) as late_from
    ) w
    cross join lateral (values
      ('need_players_24h', now() >= public._remind_day_before(m.start_at) and now() < public._remind_day_before(m.start_at) + interval '1 hour'),
      ('need_players_3h',  now() >= w.late_from and now() < w.late_from + interval '30 minutes' and m.start_at > now() + interval '1 hour')
    ) as k(kind, due)
    where k.due
      and m.status in ('open','full')
      and m.player_count between 1 and 3
  ),
  -- Alle fire maa taste resultatet, saa alle fire faar beskeden.
  -- fmt baerer antallet af saet, der er gemt: saa mangler de kun at afslutte kampen.
  result_nudges as (
    select k.kind, 'match'::text as entity_type, m.id as entity_id,
           mp.user_id, m.id as match_id, m.court_name as label, nullif(m.saved_sets, 0)::text as fmt, m.start_at
    from m
    join match_players mp on mp.match_id = m.id
    cross join lateral (values
      ('result_nudge', m.end_at between now()-interval '2 hours 30 minutes' and now()-interval '1 hour 30 minutes'),
      ('result_nudge_late', now() >= public._remind_day_after(m.end_at) and now() < public._remind_day_after(m.end_at) + interval '1 hour')
    ) as k(kind, due)
    where k.due
      -- Ogsaa naar ingen har trykket "Start kamp": resultatet kan stadig tastes.
      and m.status in ('open','full','in_progress')
      and m.player_count >= 4
      and not exists (select 1 from match_results r where r.match_id = m.id)
  ),
  am as (
    select t.id, t.name, t.format, t.player_slots,
      public.match_start_at(t.tournament_date, t.time_slot) as start_at,
      (select count(*) from americano_participants ap where ap.tournament_id = t.id) as participant_count
    from americano_tournaments t
    where t.status not in ('completed','cancelled') and t.time_slot ~ '^\d{1,2}:\d{2}'
      and t.tournament_date between (now() at time zone 'Europe/Copenhagen')::date - 1 and (now() at time zone 'Europe/Copenhagen')::date + 3
  ),
  am_reminders as (
    select k.kind, 'americano'::text as entity_type, am.id as entity_id, ap.user_id,
           null::uuid as match_id, am.name as label, am.format as fmt, am.start_at
    from am
    join americano_participants ap on ap.tournament_id = am.id
    cross join lateral (values
      ('reminder_24h', now() >= public._remind_day_before(am.start_at) and now() < public._remind_day_before(am.start_at) + interval '1 hour'),
      ('reminder_1h',  am.start_at between now()+interval '45 minutes' and now()+interval '75 minutes')
    ) as k(kind, due)
    where k.due
      and am.participant_count >= coalesce(am.player_slots, 4)
      and ap.accepted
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
$function$;

-- --- Sættene kan ikke skrives uden om save_match_set() ----------------------------------------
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

  -- Sættene gemmes kun gennem save_match_set, som tjekker dem.
  IF NEW.live_sets IS DISTINCT FROM OLD.live_sets THEN
    RAISE EXCEPTION 'Sættene gemmes ét ad gangen fra kampens side';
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

  -- Heller ikke åbnes igen (så kunne en gæst byttes ud og give ELO) eller lukkes uden om resultatet.
  IF NEW.status IS DISTINCT FROM OLD.status
     AND EXISTS (SELECT 1 FROM public.match_results r WHERE r.match_id = OLD.id) THEN
    RAISE EXCEPTION 'Kampen har et resultat og kan ikke ændres';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public._padel_set_finished(integer, integer, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_match_set(uuid, integer, integer, integer, integer, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_match_set(uuid, integer, integer, integer, integer, integer, boolean) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
