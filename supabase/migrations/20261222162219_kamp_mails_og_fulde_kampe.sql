-- =============================================================================
-- Kampe skal blive til noget (ejeren 22. dec. 2026, punkt 1, 3 og 4)
-- =============================================================================
-- Maalt 22. dec. 2026: 26 kampe oprettet, 3 spillet faerdig, alle siden 17. maj
-- aflyst. Tilmeldinger, kamp-chat, paamindelser og aflysninger kom kun i appen og
-- som push, og kun 4 af 155 brugere har push.
--
--  1. get_due_match_emails(): hvem skal have en mail om deres egne kampe nu?
--     Sendes af edge-funktionen send-match-emails hvert 5. minut.
--  2. auto_start_full_matches(): en kamp med fire spillere gaar selv i gang ved
--     starttidspunktet. Foer blev ogsaa en fuld kamp aflyst, hvis opretteren
--     glemte "Start kamp", og saa kunne resultatet aldrig tastes.
--  3. expire_unstarted_matches_notify(): aflyser stadig kampe, der ikke blev
--     fyldt, men returnerer hvem der skal have det at vide.
--  4. get_due_reminders(): siger til 24 timer og 3 timer foer, hvis der mangler
--     spillere, og minder alle fire (ikke kun opretteren) om resultatet.
--  5. email_unsubscribe_by_token(): kan nu ogsaa slaa kamp-mails fra for sig.
-- =============================================================================

-- --- Hjaelpere: start og slut paa en kamp i dansk tid --------------------------
CREATE OR REPLACE FUNCTION public.match_start_at(p_date date, p_time text)
RETURNS timestamptz
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_date IS NULL OR coalesce(p_time, '') !~ '^\d{1,2}:\d{2}' THEN NULL
    ELSE ((p_date::text || ' ' || substring(p_time from '^\d{1,2}:\d{2}'))::timestamp
          AT TIME ZONE 'Europe/Copenhagen')
  END;
$$;

CREATE OR REPLACE FUNCTION public.match_end_at(p_date date, p_time text, p_time_end text)
RETURNS timestamptz
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN public.match_start_at(p_date, p_time) IS NULL THEN NULL
    WHEN coalesce(p_time_end, '') ~ '^\d{1,2}:\d{2}' THEN
      -- Slutter kampen efter midnat (22:30-00:30), hoerer slutningen til dagen efter.
      CASE
        WHEN public.match_start_at(p_date, p_time_end) > public.match_start_at(p_date, p_time)
          THEN public.match_start_at(p_date, p_time_end)
        ELSE public.match_start_at(p_date + 1, p_time_end)
      END
    ELSE public.match_start_at(p_date, p_time) + interval '90 minutes'
  END;
$$;

-- --- 2. Fulde kampe gaar selv i gang -------------------------------------------
CREATE OR REPLACE FUNCTION public.auto_start_full_matches()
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
  SET status = 'in_progress',
      started_at = public.match_start_at(mt.date, mt.time),
      seeking_player = false,
      current_players = 4
  WHERE mt.status IN ('open', 'full')
    AND public.match_start_at(mt.date, mt.time) <= now()
    AND (SELECT count(*) FROM public.match_players mp WHERE mp.match_id = mt.id AND mp.team = 1) = 2
    AND (SELECT count(*) FROM public.match_players mp WHERE mp.match_id = mt.id AND mp.team = 2) = 2;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- --- 3. Kampe der ikke blev fyldt ----------------------------------------------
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
  PERFORM public.auto_start_full_matches();

  RETURN QUERY
  WITH expired AS (
    UPDATE public.matches mt
    SET status = 'cancelled',
        seeking_player = false,
        current_players = 0
    WHERE mt.status IN ('open', 'full')
      AND mt.started_at IS NULL
      AND public.match_end_at(mt.date, mt.time, mt.time_end) < now()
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

-- Den gamle funktion beholdes, saa intet kald fejler. Den starter nu ogsaa fulde
-- kampe i stedet for at aflyse dem.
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
  PERFORM public.auto_start_full_matches();

  UPDATE public.matches mt
  SET status = 'cancelled',
      seeking_player = false,
      current_players = 0
  WHERE mt.status IN ('open', 'full')
    AND mt.started_at IS NULL
    AND public.match_end_at(mt.date, mt.time, mt.time_end) < now()
    AND NOT EXISTS (SELECT 1 FROM public.match_results r WHERE r.match_id = mt.id);

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- --- 4. Paamindelser -----------------------------------------------------------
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
      and m.status = 'in_progress'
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

-- --- 1. Mails om ens egne kampe ------------------------------------------------
-- Én raekke pr. person, der skal have en mail nu. Ulaeste nyheder samles, saa tre
-- tilmeldinger og en chatbesked bliver til én mail.
--
--  * Beskeden skal have ligget ulaest i 3 minutter (30, hvis personen har push).
--  * Er personen inde i appen lige nu, venter mailen.
--  * Kamp-chat giver hoejst én mail i timen pr. kamp, private beskeder hoejst én
--    hver anden time.
--  * verified = false: e-mailen er skrevet ved oprettelsen, men aldrig bekraeftet.
--    Saa sender funktionen en neutral mail uden navne og chat-tekst, fordi en
--    tastefejl ellers kunne sende andres beskeder til en fremmed.
CREATE OR REPLACE FUNCTION public.get_due_match_emails()
RETURNS TABLE (
  user_id uuid, email text, verified boolean, first_name text, items jsonb, dms jsonb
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
  ),
  notif AS (
    SELECT n.*, pe.away
    FROM public.notifications n
    JOIN people pe ON pe.id = n.user_id
    LEFT JOIN public.matches m ON m.id = n.match_id
    WHERE n.read = false
      AND n.emailed_at IS NULL
      AND n.created_at > now() - interval '12 hours'
      AND n.created_at <= now() - (CASE WHEN pe.has_push THEN interval '30 minutes' ELSE interval '3 minutes' END)
      AND (pe.away OR n.created_at < now() - interval '30 minutes')
      AND n.type IN (
        'match_join', 'match_full', 'match_chat', 'match_invite', 'match_cancelled',
        'match_updated', 'match_reminder', 'result_submitted', 'result_nudge',
        'match_proposal', 'match_proposal_reminder', 'match_proposal_confirmed',
        'americano_invite', 'americano_cancelled', 'americano_full', 'tournament_reminder',
        'team_invite', 'league_started', 'league_cancelled'
      )
      -- Er kampen allerede gaaet i gang, er tilmeldinger og invitationer ligegyldige.
      AND NOT (
        n.type IN ('match_join', 'match_full', 'match_invite', 'match_reminder', 'match_updated')
        AND m.id IS NOT NULL
        AND public.match_start_at(m.date, m.time) < now()
      )
      AND NOT (n.type = 'match_invite' AND m.id IS NOT NULL AND m.status = 'cancelled')
      AND NOT (
        n.type = 'match_chat'
        AND EXISTS (
          SELECT 1 FROM public.notifications n2
          WHERE n2.user_id = n.user_id AND n2.type = 'match_chat'
            AND n2.match_id IS NOT DISTINCT FROM n.match_id
            AND n2.emailed_at > now() - interval '1 hour'
        )
      )
  ),
  notif_agg AS (
    SELECT n.user_id,
           jsonb_agg(jsonb_build_object(
             'id', n.id, 'type', n.type, 'title', n.title, 'body', n.body,
             'match_id', n.match_id, 'entity_type', n.entity_type, 'entity_id', n.entity_id,
             'created_at', n.created_at,
             'match_date', m.date, 'match_time', m.time, 'court_name', m.court_name
           ) ORDER BY n.created_at) AS items
    FROM notif n
    LEFT JOIN public.matches m ON m.id = n.match_id
    GROUP BY n.user_id
  ),
  dm AS (
    SELECT msg.receiver_id AS user_id, msg.sender_id,
           count(*) AS n,
           (array_agg(msg.content ORDER BY msg.created_at DESC))[1] AS last_text
    FROM public.messages msg
    JOIN people pe ON pe.id = msg.receiver_id
    WHERE coalesce(msg.is_read, false) = false
      AND msg.created_at > now() - interval '12 hours'
      AND msg.created_at <= now() - (CASE WHEN pe.has_push THEN interval '30 minutes' ELSE interval '5 minutes' END)
      AND (pe.away OR msg.created_at < now() - interval '30 minutes')
      AND NOT EXISTS (
        SELECT 1 FROM public.user_blocks b
        WHERE b.blocker_id = msg.receiver_id AND b.blocked_id = msg.sender_id
      )
      -- Hoejst én mail hver anden time, og aldrig to gange om samme besked.
      AND NOT EXISTS (
        SELECT 1 FROM public.email_send_log l
        WHERE l.user_id = msg.receiver_id AND l.kind = 'dm'
          AND (l.sent_at > now() - interval '2 hours' OR l.sent_at >= msg.created_at)
      )
    GROUP BY msg.receiver_id, msg.sender_id
  ),
  dm_agg AS (
    SELECT dm.user_id,
           jsonb_agg(jsonb_build_object(
             'sender_id', dm.sender_id,
             'sender_name', coalesce(nullif(btrim(s.full_name), ''), nullif(btrim(s.name), ''), 'En spiller'),
             'count', dm.n,
             'text', left(coalesce(dm.last_text, ''), 200)
           )) AS dms
    FROM dm
    LEFT JOIN public.profiles s ON s.id = dm.sender_id
    GROUP BY dm.user_id
  )
  SELECT pe.id, pe.email, pe.verified, pe.first_name,
         coalesce(na.items, '[]'::jsonb), coalesce(da.dms, '[]'::jsonb)
  FROM people pe
  LEFT JOIN notif_agg na ON na.user_id = pe.id
  LEFT JOIN dm_agg da ON da.user_id = pe.id
  WHERE pe.email IS NOT NULL
    AND (na.user_id IS NOT NULL OR da.user_id IS NOT NULL);
$$;

-- --- 5. Afmelding pr. slags mail -----------------------------------------------
DROP FUNCTION IF EXISTS public.email_unsubscribe_by_token(uuid);

CREATE OR REPLACE FUNCTION public.email_unsubscribe_by_token(p_token uuid, p_kind text DEFAULT 'opdagelse')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid;
  v_kind text := CASE WHEN lower(btrim(coalesce(p_kind, ''))) = 'kampe' THEN 'kampe' ELSE 'opdagelse' END;
BEGIN
  IF p_token IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'missing_token');
  END IF;

  SELECT t.user_id INTO v_user
  FROM public.email_unsubscribe_tokens t
  WHERE t.token = p_token;

  IF v_user IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unknown_token');
  END IF;

  UPDATE public.profiles p
  SET notification_prefs = jsonb_set(
        COALESCE(p.notification_prefs, '{}'::jsonb),
        '{email}',
        COALESCE(p.notification_prefs->'email', '{}'::jsonb)
          || jsonb_build_object(v_kind, false, 'afmeldt_at', to_jsonb(now())),
        true
      )
  WHERE p.id = v_user;

  RETURN jsonb_build_object('ok', true, 'kind', v_kind);
END;
$$;

-- --- Rettigheder: kun serveren selv --------------------------------------------
REVOKE ALL ON FUNCTION public.auto_start_full_matches() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_unstarted_matches_notify() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_unstarted_matches() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_due_reminders() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_due_match_emails() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_start_full_matches() TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_unstarted_matches_notify() TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_unstarted_matches() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_due_reminders() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_due_match_emails() TO service_role;

REVOKE ALL ON FUNCTION public.email_unsubscribe_by_token(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.email_unsubscribe_by_token(uuid, text) FROM anon;
REVOKE ALL ON FUNCTION public.email_unsubscribe_by_token(uuid, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.email_unsubscribe_by_token(uuid, text) TO service_role;
REVOKE ALL ON FUNCTION public.email_unsub_token_for(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.email_unsub_token_for(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.email_unsub_token_for(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.email_unsub_token_for(uuid) TO service_role;

REVOKE ALL ON public.app_config FROM anon;
REVOKE ALL ON public.app_config FROM authenticated;

-- --- Tidsplan: hvert 5. minut --------------------------------------------------
-- Planlæg kun, når konfigurationen findes (se 20260921081354): på en
-- preview-branch uden data ville jobbet ellers kalde produktionen.
DO $guard$
DECLARE
  v_secret text;
  v_anon   text;
BEGIN
  SELECT value INTO v_secret FROM public.app_config WHERE key = 'reminder_cron_secret';
  SELECT value INTO v_anon   FROM public.app_config WHERE key = 'anon_key';
  IF coalesce(length(v_secret), 0) < 16 OR coalesce(length(v_anon), 0) < 32 THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'send-match-emails') THEN
      PERFORM cron.unschedule('send-match-emails');
    END IF;
    RAISE WARNING 'cron: send-match-emails blev IKKE planlagt - app_config mangler reminder_cron_secret/anon_key. Forventet paa preview-branches og friske databaser; i produktionen betyder det at app_config skal fyldes og denne migration koeres igen.';
    RETURN;
  END IF;
  PERFORM cron.schedule(
    'send-match-emails',
    '*/5 * * * *',
    $job$
      select net.http_post(
        url := 'https://hzmrsqrerkoftcppfklu.supabase.co/functions/v1/send-match-emails',
        headers := jsonb_build_object(
          'Content-Type','application/json',
          'Authorization','Bearer ' || (select value from public.app_config where key='anon_key'),
          'apikey', (select value from public.app_config where key='anon_key'),
          'x-cron-secret', (select value from public.app_config where key='reminder_cron_secret')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 60000
      );
    $job$
  );
  RAISE NOTICE 'cron: send-match-emails planlagt (hvert 5. minut)';
END
$guard$;
