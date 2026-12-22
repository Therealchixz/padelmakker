-- Ingen mail, når nogen melder sig til en kamp (ejeren 22. dec. 2026).
-- "En notifikation er fint, men ingen mails." Notifikationen i appen og push er uændret;
-- kun udvælgelsen til mail ændres. Heller ingen mail om, at kampen eller turneringen er
-- fuld, for den kommer af den sidste tilmelding. Resten af funktionen er som i
-- 20261222162219_kamp_mails_og_fulde_kampe.sql.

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
        'match_join', 'match_chat', 'match_invite', 'match_cancelled',
        'match_updated', 'match_reminder', 'result_submitted', 'result_nudge',
        'match_proposal', 'match_proposal_reminder', 'match_proposal_confirmed',
        'americano_invite', 'americano_cancelled', 'tournament_reminder',
        'team_invite', 'league_started', 'league_cancelled'
      )
      -- Ingen mail, naar nogen melder sig til (ejeren 22. dec. 2026): tilmelding, gaest,
      -- anmodning og venteliste staar kun i appen og som push. "match_join" bruges ogsaa,
      -- naar en spiller melder FRA, og som svar til den, der har anmodet om en plads. De to
      -- faar stadig mail. Anmodninger ligger som "match_invite" (notify_creator_join_request).
      AND NOT (
        n.type = 'match_join'
        AND coalesce(n.title, '') NOT LIKE 'Spiller afmeldt%'
        AND coalesce(n.title, '') NOT LIKE 'Anmodning %'
      )
      AND NOT (
        n.type = 'match_invite'
        AND (coalesce(n.title, '') LIKE 'Ny tilmeldingsanmodning%' OR coalesce(n.title, '') LIKE 'Ny på ventelisten%')
      )
      -- Er kampen allerede gaaet i gang, er tilmeldinger og invitationer ligegyldige.
      AND NOT (
        n.type IN ('match_join', 'match_invite', 'match_reminder', 'match_updated')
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

REVOKE ALL ON FUNCTION public.get_due_match_emails() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_due_match_emails() TO service_role;
