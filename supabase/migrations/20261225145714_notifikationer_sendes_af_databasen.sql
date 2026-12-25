-- Notifikationer til telefonen sendes af serveren (25. dec. 2026).
--
-- Før skrev databasen beskeden i appen, og bagefter bad AFSENDERENS app serveren om at sende den til
-- modtagerens telefon. Lukkede afsenderen appen, eller glemte koden det kald, kom der ingenting: beskeder
-- mellem to spillere, "vil gerne være med" og svar på kampforslag ringede aldrig.
--
-- Nu lægger databasen selv hver ny besked i en kø (push_outbox), og funktionen dispatch-push sender den.
-- Køen er også loggen: man kan se, om en besked blev sendt, venter til i morgen eller blev sprunget over.

-- ── Køen ────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.push_outbox (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type            text        NOT NULL,
  -- Teksten står kun ét sted (notifications eller messages). Slettes den, bliver der ikke sendt noget.
  notification_id uuid        REFERENCES public.notifications(id) ON DELETE SET NULL,
  message_id      uuid        REFERENCES public.messages(id) ON DELETE SET NULL,
  state           text        NOT NULL DEFAULT 'waiting'
                              CHECK (state IN ('waiting', 'sending', 'sent', 'skipped', 'failed')),
  -- Hvorfor den venter, blev sprunget over eller fejlede, fx 'quiet_hours', 'read', 'user_prefs'.
  reason          text,
  tag             text,
  devices         integer     NOT NULL DEFAULT 0,
  attempts        integer     NOT NULL DEFAULT 0,
  send_after      timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_outbox_due ON public.push_outbox (send_after) WHERE state IN ('waiting', 'sending');
CREATE INDEX IF NOT EXISTS idx_push_outbox_user ON public.push_outbox (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_push_outbox_notification ON public.push_outbox (notification_id) WHERE notification_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_push_outbox_message ON public.push_outbox (message_id) WHERE message_id IS NOT NULL;

ALTER TABLE public.push_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_outbox FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.push_outbox TO authenticated;
GRANT ALL ON public.push_outbox TO service_role;

-- "Test"-knappen læser, hvordan det gik. Man kan kun se sine egne.
DROP POLICY IF EXISTS push_outbox_select_own ON public.push_outbox;
CREATE POLICY push_outbox_select_own ON public.push_outbox
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- ── Bank på hos dispatch-push ───────────────────────────────────────────────────────────────────────
-- Højst én gang pr. transaktion: funktionen tager alt, der ligger klar. pg_net sender først kaldet, når
-- transaktionen er gemt, så rækkerne er der altid.
CREATE OR REPLACE FUNCTION public.push_outbox_kick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_tx text := pg_current_xact_id()::text;
  v_secret text;
  v_anon_key text;
BEGIN
  IF current_setting('pm.push_kicked', true) = v_tx THEN
    RETURN;
  END IF;

  SELECT value INTO v_secret FROM public.app_config WHERE key = 'reminder_cron_secret';
  SELECT value INTO v_anon_key FROM public.app_config WHERE key = 'anon_key';
  IF coalesce(length(v_secret), 0) < 16 OR coalesce(length(v_anon_key), 0) < 32 THEN
    RAISE WARNING 'push_outbox_kick: app_config mangler reminder_cron_secret eller anon_key';
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := 'https://hzmrsqrerkoftcppfklu.supabase.co/functions/v1/dispatch-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_anon_key,
      'apikey', v_anon_key,
      'x-cron-secret', v_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  PERFORM set_config('pm.push_kicked', v_tx, true);
END;
$function$;

-- ── Hvad kommer i køen ──────────────────────────────────────────────────────────────────────────────
-- Kun til dem, der har en telefon tilmeldt. En fejl her må aldrig vælte det, brugeren er i gang med.
CREATE OR REPLACE FUNCTION public.trg_push_outbox_notification_added()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_added integer;
BEGIN
  INSERT INTO public.push_outbox (user_id, type, notification_id)
  SELECT n.user_id, n.type, n.id
  FROM new_rows n
  WHERE n.read IS NOT TRUE
    AND EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = n.user_id);
  GET DIAGNOSTICS v_added = ROW_COUNT;
  IF v_added > 0 THEN
    PERFORM public.push_outbox_kick();
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'push_outbox (ny besked): %', SQLERRM;
  RETURN NULL;
END;
$function$;

-- "To spillere er med i din kamp" er den samme besked, der bliver skrevet om og får ny tid.
CREATE OR REPLACE FUNCTION public.trg_push_outbox_notification_renewed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_added integer;
BEGIN
  INSERT INTO public.push_outbox (user_id, type, notification_id)
  SELECT n.user_id, n.type, n.id
  FROM new_rows n
  JOIN old_rows o ON o.id = n.id
  WHERE n.created_at > o.created_at
    AND n.read IS NOT TRUE
    AND EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = n.user_id);
  GET DIAGNOSTICS v_added = ROW_COUNT;
  IF v_added > 0 THEN
    PERFORM public.push_outbox_kick();
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'push_outbox (fornyet besked): %', SQLERRM;
  RETURN NULL;
END;
$function$;

-- Beskeder mellem to spillere. De gav før kun en mail, og kun allerførste gang.
CREATE OR REPLACE FUNCTION public.trg_push_outbox_message_added()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
BEGIN
  IF NEW.receiver_id IS NULL OR NEW.receiver_id = NEW.sender_id OR NEW.is_read IS TRUE
     OR NOT EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = NEW.receiver_id) THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.push_outbox (user_id, type, message_id)
  VALUES (NEW.receiver_id, 'direct_message', NEW.id);
  PERFORM public.push_outbox_kick();
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'push_outbox (besked mellem spillere): %', SQLERRM;
  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS notifications_dispatch_match_proposal ON public.notifications;
DROP FUNCTION IF EXISTS public.notifications_dispatch_match_proposal();
DROP FUNCTION IF EXISTS public.dispatch_push_to_user(uuid, text, text, text, text, uuid);

DROP TRIGGER IF EXISTS trg_push_outbox_notification_added ON public.notifications;
CREATE TRIGGER trg_push_outbox_notification_added
  AFTER INSERT ON public.notifications
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.trg_push_outbox_notification_added();

DROP TRIGGER IF EXISTS trg_push_outbox_notification_renewed ON public.notifications;
CREATE TRIGGER trg_push_outbox_notification_renewed
  AFTER UPDATE ON public.notifications
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.trg_push_outbox_notification_renewed();

DROP TRIGGER IF EXISTS trg_push_outbox_message_added ON public.messages;
CREATE TRIGGER trg_push_outbox_message_added
  AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.trg_push_outbox_message_added();

-- ── dispatch-push henter det, der skal sendes ───────────────────────────────────────────────────────
-- Tager rækkerne, så to kørsler på samme tid aldrig sender den samme besked, og lægger alt det ved,
-- som reglerne i pushRules.js skal bruge.
CREATE OR REPLACE FUNCTION public.claim_push_outbox(p_limit integer DEFAULT 200)
 RETURNS TABLE(
   id uuid, user_id uuid, type text, attempts integer, created_at timestamptz,
   gone boolean, is_read boolean, title text, body text,
   match_id uuid, entity_type text, entity_id uuid, sender_id uuid, same_unread integer,
   prefs jsonb, unread integer,
   starts_at timestamptz, still_open boolean, is_full boolean, has_result boolean
 )
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT o.id FROM public.push_outbox o
    WHERE o.state = 'waiting' AND o.send_after <= now()
    ORDER BY o.created_at
    LIMIT greatest(1, least(coalesce(p_limit, 200), 500))
    FOR UPDATE SKIP LOCKED
  ),
  got AS (
    UPDATE public.push_outbox o
    SET state = 'sending', attempts = o.attempts + 1, updated_at = now()
    FROM due WHERE o.id = due.id
    RETURNING o.*
  )
  SELECT g.id, g.user_id, g.type, g.attempts, g.created_at,
         (g.type <> 'push_test' AND n.id IS NULL AND msg.id IS NULL),
         coalesce(n.read, msg.is_read, false),
         CASE WHEN msg.id IS NOT NULL
              THEN coalesce(nullif(btrim(s.full_name), ''), nullif(btrim(s.name), ''), 'Ny besked')
              ELSE n.title END,
         left(coalesce(msg.content, n.body, ''), 300),
         n.match_id, n.entity_type, n.entity_id, msg.sender_id,
         CASE
           WHEN msg.id IS NOT NULL THEN (
             SELECT count(*)::integer FROM public.messages x
             WHERE x.receiver_id = g.user_id AND x.sender_id = msg.sender_id AND x.is_read = false)
           WHEN g.type = 'match_chat' THEN (
             SELECT count(*)::integer FROM public.notifications x
             WHERE x.user_id = g.user_id AND x.type = 'match_chat' AND x.read = false
               AND x.match_id IS NOT DISTINCT FROM n.match_id AND x.entity_id IS NOT DISTINCT FROM n.entity_id)
           ELSE 0
         END,
         p.notification_prefs,
         (SELECT count(*)::integer FROM public.notifications x WHERE x.user_id = g.user_id AND x.read = false)
           + (SELECT count(*)::integer FROM public.messages x WHERE x.receiver_id = g.user_id AND x.is_read = false),
         coalesce(public.match_start_at(m.date, m.time), public.match_start_at(t.tournament_date, t.time_slot), pr.expires_at),
         CASE
           WHEN m.id IS NOT NULL THEN lower(coalesce(m.status, 'open')) IN ('open', 'full')
           WHEN t.id IS NOT NULL THEN t.status = 'registration'
           WHEN pr.id IS NOT NULL THEN pr.status = 'pending'
         END,
         CASE WHEN m.id IS NOT NULL THEN
           (SELECT count(*) FROM public.match_players mp WHERE mp.match_id = m.id) >= coalesce(m.max_players, 4)
         END,
         CASE WHEN m.id IS NOT NULL THEN
           EXISTS (SELECT 1 FROM public.match_results r WHERE r.match_id = m.id)
         END
  FROM got g
  LEFT JOIN public.notifications n ON n.id = g.notification_id
  LEFT JOIN public.messages msg ON msg.id = g.message_id
  LEFT JOIN public.profiles s ON s.id = msg.sender_id
  LEFT JOIN public.profiles p ON p.id = g.user_id
  LEFT JOIN public.matches m ON m.id = n.match_id
  LEFT JOIN public.americano_tournaments t ON n.entity_type = 'americano' AND t.id = n.entity_id
  LEFT JOIN public.match_proposals pr ON n.entity_type = 'match_proposal' AND pr.id = n.entity_id
  ORDER BY g.created_at;
END;
$function$;

-- Hvert 5. minut: prøv igen, hvis noget gik i stå, send det, der ventede på morgenen, og ryd loggen op.
CREATE OR REPLACE FUNCTION public.push_outbox_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
BEGIN
  UPDATE public.push_outbox
  SET state = CASE WHEN attempts >= 5 THEN 'failed' ELSE 'waiting' END,
      reason = 'stalled', send_after = now(), updated_at = now()
  WHERE state = 'sending' AND updated_at < now() - interval '10 minutes';

  DELETE FROM public.push_outbox WHERE created_at < now() - interval '30 days';

  IF EXISTS (SELECT 1 FROM public.push_outbox WHERE state = 'waiting' AND send_after <= now()) THEN
    PERFORM public.push_outbox_kick();
  END IF;
END;
$function$;

-- ── Telefonens tilmelding ───────────────────────────────────────────────────────────────────────────
-- En telefon hører til den, der sidst slog beskeder til på den. Før kunne nummer to på samme telefon
-- ikke gemme sin tilmelding, og den første fik stadig beskederne.
CREATE OR REPLACE FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Ikke logget ind';
  END IF;
  IF coalesce(p_endpoint, '') !~ '^https://[^/]+\.[^/]+/' OR length(p_endpoint) > 2000
     OR coalesce(length(p_p256dh), 0) NOT BETWEEN 20 AND 200 OR coalesce(length(p_auth), 0) NOT BETWEEN 8 AND 100 THEN
    RAISE EXCEPTION 'Ugyldig tilmelding';
  END IF;

  INSERT INTO public.push_subscriptions AS s (user_id, endpoint, p256dh, auth)
  VALUES (v_uid, p_endpoint, p_p256dh, p_auth)
  ON CONFLICT (endpoint) DO UPDATE
  SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth
  WHERE (s.user_id, s.p256dh, s.auth) IS DISTINCT FROM (excluded.user_id, excluded.p256dh, excluded.auth);

  -- Ti telefoner er rigeligt. De ældste ryger ud.
  DELETE FROM public.push_subscriptions d
  WHERE d.user_id = v_uid AND d.id IN (
    SELECT x.id FROM public.push_subscriptions x
    WHERE x.user_id = v_uid ORDER BY (x.endpoint = p_endpoint) DESC, x.created_at DESC OFFSET 10
  );
END;
$function$;

-- "Test"-knappen: samme vej som alle andre beskeder, så testen siger noget om det rigtige.
CREATE OR REPLACE FUNCTION public.send_test_push()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Ikke logget ind';
  END IF;
  PERFORM public._rpc_rate_limit_or_raise('push_test', 10, 3600);
  INSERT INTO public.push_outbox (user_id, type) VALUES (v_uid, 'push_test') RETURNING id INTO v_id;
  PERFORM public.push_outbox_kick();
  RETURN v_id;
END;
$function$;

-- ── Beskeder, der manglede helt ─────────────────────────────────────────────────────────────────────
-- Opretteren fjerner en spiller fra Americano/Mexicano. Spilleren fik intet at vide.
CREATE OR REPLACE FUNCTION public.trg_notify_americano_player_removed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_t record;
BEGIN
  IF OLD.user_id IS NULL OR v_actor IS NULL OR v_actor = OLD.user_id THEN
    RETURN NULL;
  END IF;
  -- Findes turneringen ikke mere, er den slettet, og så har alle fået den besked.
  SELECT t.name, t.format, t.tournament_date, t.time_slot, coalesce(nullif(btrim(c.name), ''), t.court_name) AS court
  INTO v_t
  FROM public.americano_tournaments t
  LEFT JOIN public.courts c ON c.id = t.court_id
  WHERE t.id = OLD.tournament_id AND t.status = 'registration'
    AND coalesce(public.match_start_at(t.tournament_date, t.time_slot) > now(), true);
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Har man ikke svaret endnu, er invitationen bare trukket tilbage.
  UPDATE public.notifications SET read = true
  WHERE user_id = OLD.user_id AND type = 'americano_invite' AND entity_id = OLD.tournament_id AND read = false;
  IF OLD.accepted THEN
    -- emailed_at udfyldt = ingen mail om den her (se get_due_match_emails).
    INSERT INTO public.notifications (user_id, type, title, body, entity_type, entity_id, read, emailed_at)
    VALUES (
      OLD.user_id, 'americano_cancelled', 'Du er fjernet fra turneringen ❌',
      'Det gælder "' || coalesce(nullif(btrim(v_t.name), ''), CASE v_t.format WHEN 'mexicano' THEN 'Mexicano' ELSE 'Americano' END)
        || '" ' || public._match_when_text(v_t.tournament_date, v_t.time_slot, v_t.court) || '.',
      'americano', OLD.tournament_id, false, now()
    );
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'besked om fjernet spiller: %', SQLERRM;
  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS trg_notify_americano_player_removed ON public.americano_participants;
CREATE TRIGGER trg_notify_americano_player_removed
  AFTER DELETE ON public.americano_participants
  FOR EACH ROW EXECUTE FUNCTION public.trg_notify_americano_player_removed();

-- Et hold ryger ud af en liga, der ikke er begyndt: opretteren fjerner det, eller makkeren melder det fra.
CREATE OR REPLACE FUNCTION public.trg_notify_league_team_removed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_league record;
  v_name text;
  v_is_player boolean := coalesce(v_actor IN (OLD.player1_id, OLD.player2_id), false);
BEGIN
  IF v_actor IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT l.id, coalesce(nullif(btrim(l.name), ''), 'ligaen') AS name, l.created_by INTO v_league
  FROM public.leagues l
  WHERE l.id = OLD.league_id AND lower(coalesce(l.status, '')) = 'registration';
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.notifications SET read = true
  WHERE user_id = OLD.player2_id AND type = 'team_invite' AND entity_id = OLD.league_id AND read = false;

  IF v_is_player THEN
    -- Siger makkeren nej til invitationen, har holdets opretter fået "Invitation afvist".
    IF OLD.status <> 'ready' THEN
      RETURN NULL;
    END IF;
    v_name := CASE WHEN v_actor = OLD.player1_id THEN OLD.player1_name ELSE OLD.player2_name END;
    v_name := coalesce(nullif(split_part(btrim(coalesce(v_name, '')), ' ', 1), ''), 'En spiller');
  END IF;

  -- emailed_at udfyldt = ingen mail. Kontoen kan være ved at blive slettet, derfor opslaget i auth.users.
  INSERT INTO public.notifications (user_id, type, title, body, entity_type, entity_id, read, emailed_at)
  SELECT x.uid, x.type, x.title, x.body, 'league', OLD.league_id, false, now()
  FROM (
    SELECT u.uid, 'league_cancelled' AS type,
           CASE WHEN v_is_player THEN v_name || ' har meldt jeres hold fra' ELSE 'Jeres hold er fjernet fra ligaen ❌' END AS title,
           'Det gælder holdet "' || OLD.name || '" i ' || v_league.name || '.' AS body
    FROM unnest(ARRAY[OLD.player1_id, OLD.player2_id]) AS u(uid)
    WHERE u.uid <> v_actor AND (u.uid = OLD.player1_id OR OLD.status = 'ready')
    UNION ALL
    SELECT v_league.created_by, 'team_invite_declined', 'Et hold har meldt fra',
           'Holdet "' || OLD.name || '" er ikke længere med i ' || v_league.name || '.'
    WHERE v_is_player AND v_league.created_by IS NOT NULL
      AND v_league.created_by IS DISTINCT FROM OLD.player1_id AND v_league.created_by IS DISTINCT FROM OLD.player2_id
  ) x
  WHERE EXISTS (SELECT 1 FROM auth.users a WHERE a.id = x.uid);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'besked om fjernet hold: %', SQLERRM;
  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS trg_notify_league_team_removed ON public.league_teams;
CREATE TRIGGER trg_notify_league_team_removed
  AFTER DELETE ON public.league_teams
  FOR EACH ROW EXECUTE FUNCTION public.trg_notify_league_team_removed();

-- ── Gamle beskeder tæller ikke som nye ──────────────────────────────────────────────────────────────
-- Tallet på klokken og på appens ikon talte kampe med, der var spillet for længst. Beskederne bliver
-- stående på listen, men de er læst. De nyeste syv dages tilbud røres ikke, for de styrer, hvor mange
-- tilbud man får (notify_match_watchers).
CREATE OR REPLACE FUNCTION public.tidy_old_notifications()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_count integer;
BEGIN
  UPDATE public.notifications n
  SET read = true
  WHERE n.read = false AND (
    n.created_at < now() - interval '30 days'
    OR (n.type IN ('match_watch_match', 'makker_suggestion', 'open_matches_weekly', 'seeking_player')
        AND n.created_at < now() - interval '14 days')
    OR (n.type IN ('match_watch_match', 'seeking_player') AND n.created_at < now() - interval '7 days'
        AND EXISTS (SELECT 1 FROM public.matches m WHERE m.id = n.match_id
                      AND (m.status IN ('cancelled', 'completed') OR public.match_start_at(m.date, m.time) < now())))
    OR (n.type IN ('match_invite', 'match_join', 'match_full', 'match_updated', 'match_reminder')
        AND EXISTS (SELECT 1 FROM public.matches m WHERE m.id = n.match_id
                      AND (m.status IN ('cancelled', 'completed') OR public.match_start_at(m.date, m.time) < now())))
    OR (n.type IN ('result_submitted', 'result_nudge')
        AND EXISTS (SELECT 1 FROM public.matches m WHERE m.id = n.match_id AND m.status IN ('cancelled', 'completed')))
    OR (n.type IN ('americano_invite', 'americano_full', 'americano_spot_open', 'americano_started', 'tournament_reminder')
        AND EXISTS (SELECT 1 FROM public.americano_tournaments t WHERE t.id = n.entity_id
                      AND (t.status = 'completed' OR public.match_start_at(t.tournament_date, t.time_slot) < now() - interval '12 hours')))
    OR (n.type IN ('match_proposal', 'match_proposal_reminder')
        AND EXISTS (SELECT 1 FROM public.match_proposals pr WHERE pr.id = n.entity_id
                      AND (pr.status <> 'pending' OR pr.expires_at < now())))
  );
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;

-- ── Påmindelser: på et fornuftigt tidspunkt, og "i morgen" skal være rigtigt ────────────────────────
-- Dagen før: 24 timer før, men altid mellem kl. 8 og 20. En kamp kl. 22 gav ellers "i morgen" kl. 22, og
-- med "Stille om natten" kom den først næste morgen, hvor den var forkert.
CREATE OR REPLACE FUNCTION public._remind_day_before(p_start timestamptz)
 RETURNS timestamptz
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT least(greatest(l.at - interval '1 day', l.day - interval '16 hours'), l.day - interval '4 hours') AT TIME ZONE 'Europe/Copenhagen'
  FROM (SELECT p_start AT TIME ZONE 'Europe/Copenhagen' AS at,
               date_trunc('day', p_start AT TIME ZONE 'Europe/Copenhagen') AS day) l;
$function$;

-- Et døgn efter kampen, men aldrig om natten: er det efter kl. 20 eller før kl. 8, så kl. 20 aftenen før.
CREATE OR REPLACE FUNCTION public._remind_day_after(p_end timestamptz)
 RETURNS timestamptz
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE
           WHEN l.at::time < time '08:00' THEN date_trunc('day', l.at) - interval '4 hours'
           WHEN l.at::time > time '20:00' THEN date_trunc('day', l.at) + interval '20 hours'
           ELSE l.at
         END AT TIME ZONE 'Europe/Copenhagen'
  FROM (SELECT (p_end AT TIME ZONE 'Europe/Copenhagen') + interval '1 day' AS at) l;
$function$;

CREATE OR REPLACE FUNCTION public.get_due_reminders()
 RETURNS TABLE(kind text, entity_type text, entity_id uuid, user_id uuid, match_id uuid, label text, fmt text, start_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with m as (
    select mt.id, mt.court_name, mt.creator_id, mt.status,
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
  result_nudges as (
    select k.kind, 'match'::text as entity_type, m.id as entity_id,
           mp.user_id, m.id as match_id, m.court_name as label, null::text as fmt, m.start_at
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

-- ── Kampforslag, der løber ud ───────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.expire_stale_play_intents()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_proposals integer := 0;
  v_reopened integer := 0;
  v_ghosted integer := 0;
  v_intents integer := 0;
  v_seed uuid;
  v_formed jsonb := NULL;
  v_stale uuid[];
BEGIN
  WITH stale AS (
    UPDATE public.match_proposals
    SET status = 'expired'
    WHERE status = 'pending' AND expires_at <= now()
    RETURNING id
  )
  SELECT COUNT(*), array_agg(id) INTO v_proposals, v_stale FROM stale;

  -- De, der sagde ja, ventede før på en kamp, der aldrig kom, uden at høre noget.
  INSERT INTO public.notifications (user_id, type, title, body, match_id, entity_type, entity_id, read)
  SELECT m.user_id, 'match_proposal_declined', 'Kampen blev ikke til noget',
         'Ikke alle nåede at svare.'
           || CASE WHEN (p.play_date + p.start_time) AT TIME ZONE 'Europe/Copenhagen' > now()
                   THEN ' Vi leder videre efter makkere til dig.' ELSE '' END,
         NULL, 'match_proposal', m.proposal_id, false
  FROM public.match_proposal_members m
  JOIN public.match_proposals p ON p.id = m.proposal_id
  WHERE m.proposal_id = ANY (v_stale) AND m.response = 'accepted';

  -- De der nåede at sige ja er stadig friske og ryger tilbage i puljen.
  WITH back AS (
    UPDATE public.play_intents i
    SET status = 'open', proposal_id = NULL
    FROM public.match_proposal_members m
    JOIN public.match_proposals p ON p.id = m.proposal_id
    WHERE m.intent_id = i.id
      AND i.status = 'proposed'
      AND p.status = 'expired'
      AND m.response = 'accepted'
    RETURNING i.id
  )
  SELECT COUNT(*) INTO v_reopened FROM back;

  -- De der aldrig svarede tages ud. Ellers ville næste kørsel danne præcis
  -- samme døde gruppe igen, inklusive den der ikke reagerede.
  WITH ghosts AS (
    UPDATE public.play_intents i
    SET status = 'cancelled', proposal_id = NULL
    FROM public.match_proposal_members m
    JOIN public.match_proposals p ON p.id = m.proposal_id
    WHERE m.intent_id = i.id
      AND i.status = 'proposed'
      AND p.status = 'expired'
      AND m.response <> 'accepted'
    RETURNING i.id
  )
  SELECT COUNT(*) INTO v_ghosted FROM ghosts;

  WITH gone AS (
    UPDATE public.play_intents
    SET status = 'expired'
    WHERE status IN ('open', 'proposed')
      AND play_date < (now() AT TIME ZONE 'Europe/Copenhagen')::date
    RETURNING id
  )
  SELECT COUNT(*) INTO v_intents FROM gone;

  -- Selvhelbredende: de frigivne skal ikke vente på at en ny bruger dukker op.
  IF v_reopened > 0 THEN
    SELECT id INTO v_seed
    FROM public.play_intents
    WHERE status = 'open'
      AND play_date >= (now() AT TIME ZONE 'Europe/Copenhagen')::date
    ORDER BY created_at
    LIMIT 1;

    IF v_seed IS NOT NULL THEN
      v_formed := public.try_form_match_proposal(v_seed);
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'proposals_expired', v_proposals,
    'intents_reopened', v_reopened,
    'intents_ghosted', v_ghosted,
    'intents_expired', v_intents,
    'reformed', v_formed
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.respond_to_match_proposal(p_proposal_id uuid, p_accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_proposal public.match_proposals%ROWTYPE;
  v_pending integer;
  v_match_id uuid;
  v_row record;
  v_team integer := 1;
  v_seat integer := 0;
  v_title text;
  v_body text;
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ikke logget ind');
  END IF;

  SELECT * INTO v_proposal
  FROM public.match_proposals
  WHERE id = p_proposal_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Forslaget findes ikke');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.match_proposal_members
    WHERE proposal_id = p_proposal_id AND user_id = v_caller
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Du er ikke med i dette forslag');
  END IF;

  IF v_proposal.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', true, 'status', v_proposal.status, 'match_id', v_proposal.match_id);
  END IF;

  IF v_proposal.expires_at <= now() THEN
    -- Samme oprydning som hvert kvarter: de, der sagde ja, får besked og ryger tilbage i puljen.
    PERFORM public.expire_stale_play_intents();
    RETURN jsonb_build_object('ok', true, 'status', 'expired');
  END IF;

  UPDATE public.match_proposal_members
  SET response = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
      responded_at = now()
  WHERE proposal_id = p_proposal_id AND user_id = v_caller;

  IF NOT p_accept THEN
    UPDATE public.match_proposals SET status = 'declined' WHERE id = p_proposal_id;

    UPDATE public.play_intents SET status = 'cancelled', proposal_id = NULL
    WHERE proposal_id = p_proposal_id AND user_id = v_caller;

    UPDATE public.play_intents SET status = 'open', proposal_id = NULL
    WHERE proposal_id = p_proposal_id AND status = 'proposed';

    INSERT INTO public.notifications
      (user_id, type, title, body, match_id, entity_type, entity_id, read)
    SELECT m.user_id,
           'match_proposal_declined',
           'Kampen blev ikke til noget',
           'En spiller kunne ikke alligevel. Du står stadig klar i puljen.',
           NULL, 'match_proposal', p_proposal_id, false
    FROM public.match_proposal_members m
    WHERE m.proposal_id = p_proposal_id AND m.user_id <> v_caller;

    RETURN jsonb_build_object('ok', true, 'status', 'declined');
  END IF;

  SELECT COUNT(*) INTO v_pending
  FROM public.match_proposal_members
  WHERE proposal_id = p_proposal_id AND response <> 'accepted';

  IF v_pending > 0 THEN
    RETURN jsonb_build_object('ok', true, 'status', 'pending', 'awaiting', v_pending);
  END IF;

  INSERT INTO public.matches (creator_id, date, "time", time_end, status, max_players, current_players, description)
  VALUES (
    (SELECT user_id FROM public.match_proposal_members
      WHERE proposal_id = p_proposal_id ORDER BY responded_at NULLS LAST LIMIT 1),
    v_proposal.play_date,
    to_char(v_proposal.start_time, 'HH24:MI'),
    to_char(v_proposal.end_time, 'HH24:MI'),
    'full',
    4,
    4,
    'Samlet automatisk af PadelMakker — husk at booke bane'
  )
  RETURNING id INTO v_match_id;

  FOR v_row IN
    SELECT m.user_id,
           COALESCE(NULLIF(btrim(p.full_name), ''), NULLIF(btrim(p.name), ''), 'Spiller') AS navn,
           COALESCE(NULLIF(btrim(p.avatar_emoji), ''), '🎾') AS emoji
    FROM public.match_proposal_members m
    JOIN public.profiles p ON p.id = m.user_id
    WHERE m.proposal_id = p_proposal_id
    ORDER BY m.responded_at NULLS LAST, m.user_id
  LOOP
    v_team := CASE WHEN v_seat < 2 THEN 1 ELSE 2 END;
    INSERT INTO public.match_players (match_id, user_id, user_name, user_emoji, team)
    VALUES (v_match_id, v_row.user_id, v_row.navn, v_row.emoji, v_team);
    v_seat := v_seat + 1;
  END LOOP;

  UPDATE public.match_proposals
  SET status = 'confirmed', match_id = v_match_id
  WHERE id = p_proposal_id;

  UPDATE public.play_intents SET status = 'matched'
  WHERE proposal_id = p_proposal_id;

  v_title := 'Kampen er booket ind';
  v_body := format(
    'Alle fire har bekræftet %s kl. %s. Aftal bane i chatten.',
    to_char(v_proposal.play_date, 'DD/MM'),
    to_char(v_proposal.start_time, 'HH24:MI')
  );

  INSERT INTO public.notifications
    (user_id, type, title, body, match_id, entity_type, entity_id, read)
  SELECT m.user_id, 'match_proposal_confirmed', v_title, v_body, v_match_id, 'match', v_match_id, false
  FROM public.match_proposal_members m
  WHERE m.proposal_id = p_proposal_id;

  RETURN jsonb_build_object('ok', true, 'status', 'confirmed', 'match_id', v_match_id);
END;
$function$;

-- ── Rettigheder ─────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.push_outbox_kick() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_push_outbox_notification_added() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_push_outbox_notification_renewed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_push_outbox_message_added() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_push_outbox(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.push_outbox_tick() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_notify_americano_player_removed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_notify_league_team_removed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tidy_old_notifications() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._remind_day_before(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._remind_day_after(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_push_subscription(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.send_test_push() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_push_outbox(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.save_push_subscription(text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.send_test_push() TO authenticated, service_role;

-- ── Faste kørsler ───────────────────────────────────────────────────────────────────────────────────
SELECT cron.schedule('push-outbox', '*/5 * * * *', 'SELECT public.push_outbox_tick()');
SELECT cron.schedule('tidy-old-notifications', '7 * * * *', 'SELECT public.tidy_old_notifications()');

NOTIFY pgrst, 'reload schema';
