-- =============================================================================
-- To mails mere: "I er 4 - bekraeft jeres kamp" og "vil gerne vaere med i din kamp"
-- (ejeren 25. dec. 2026)
-- =============================================================================
-- Begge venter paa et svar, og uden push opdager man dem kun, hvis man selv aabner
-- appen. Samme koersel, samme afmelding ("kampe") og samme regler som i
-- mail_ved_invitation.sql:
--
--  1. proposals: appen har fundet fire spillere til en kamp. Kun til dem, der ikke har
--     svaret, og kun mens der stadig er tid til det. Én mail pr. forslag. Loeber fristen
--     ud foer kl. 8, maa mailen ogsaa sendes mellem kl. 22 og midnat.
--  2. asks: en spiller beder om en plads i ens egen kamp, hvor man selv siger ja eller
--     nej (match_type = closed), og der er en ledig plads. Ventelisten til en fuld kamp
--     giver ingen mail. Hoejst én mail i timen og tre pr. kamp: man kan traekke sit
--     oenske tilbage og sende det igen, og det maa ikke kunne fylde en indbakke.
--
-- Navnene kommer fra profilerne og ikke fra notifikationens tekst, som afsenderens egen
-- app har lavet.
-- =============================================================================

--  * Nyheden skal have ligget ulaest i 3 minutter (30, hvis personen har push).
--  * Er personen inde i appen lige nu, venter mailen.
--  * Er kampen begyndt, sendes ingen mail om den.
--  * verified = false: e-mailen er skrevet ved oprettelsen, men aldrig bekraeftet.
--    Saa sender funktionen en neutral mail uden navne.
DROP FUNCTION IF EXISTS public.get_due_match_emails();
CREATE FUNCTION public.get_due_match_emails()
RETURNS TABLE (
  user_id uuid, email text, verified boolean, first_name text,
  items jsonb, invites jsonb, dms jsonb, proposals jsonb, asks jsonb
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
           now() - (CASE WHEN EXISTS (SELECT 1 FROM public.push_subscriptions ps WHERE ps.user_id = p.id)
                         THEN interval '30 minutes' ELSE interval '3 minutes' END) AS ready_before
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
    WHERE coalesce(p.is_banned, false) = false
      AND coalesce(p.notification_prefs -> 'email' ->> 'kampe', 'true') <> 'false'
  ),
  daytime AS (
    SELECT extract(hour FROM l.at) BETWEEN 8 AND 21 AS ok,
           extract(hour FROM l.at) >= 22 AS late,
           (date_trunc('day', l.at) + interval '1 day 8 hours') AT TIME ZONE 'Europe/Copenhagen' AS tomorrow_8
    FROM (SELECT now() AT TIME ZONE 'Europe/Copenhagen' AS at) l
  ),
  waiting AS (
    SELECT n.*, m.date AS match_date, m.time AS match_time, m.court_name, m.status AS match_status
    FROM public.notifications n
    JOIN people pe ON pe.id = n.user_id
    LEFT JOIN public.matches m ON m.id = n.match_id
    WHERE n.read = false
      AND n.emailed_at IS NULL
      AND n.created_at > now() - interval '12 hours'
      AND n.created_at <= pe.ready_before
      AND (pe.away OR n.created_at < now() - interval '30 minutes')
      AND NOT (m.id IS NOT NULL AND coalesce(public.match_start_at(m.date, m.time) < now(), false))
  ),
  item_agg AS (
    SELECT n.user_id, jsonb_agg(jsonb_build_object(
             'id', n.id, 'type', n.type, 'title', n.title, 'body', n.body,
             'match_id', n.match_id, 'entity_type', n.entity_type, 'entity_id', n.entity_id,
             'created_at', n.created_at,
             'match_date', n.match_date, 'match_time', n.match_time, 'court_name', n.court_name
           ) ORDER BY n.created_at) AS items
    FROM waiting n
    WHERE (
        n.type IN ('match_cancelled', 'match_updated', 'americano_cancelled', 'league_cancelled')
        -- Paamindelser: kun dagen foer ("i morgen"), ikke 3 timer og 1 time foer.
        OR (n.type IN ('match_reminder', 'tournament_reminder')
            AND (coalesce(n.title, '') || ' ' || coalesce(n.body, '')) LIKE '%i morgen%')
      )
      AND NOT (n.type = 'match_reminder' AND coalesce(n.match_status, '') = 'cancelled')
    GROUP BY n.user_id
  ),
  -- Deltagerne og opretteren. Navnet kommer herfra og ikke fra invitationens tekst.
  roster AS (
    SELECT r.match_id, r.user_id, coalesce(nullif(btrim(p.full_name), ''), btrim(p.name)) AS name
    FROM (
      SELECT mp.match_id, mp.user_id FROM public.match_players mp WHERE mp.user_id IS NOT NULL
      UNION
      SELECT m.id, m.creator_id FROM public.matches m WHERE m.creator_id IS NOT NULL
    ) r
    JOIN public.profiles p ON p.id = r.user_id
    WHERE r.match_id IN (SELECT w.match_id FROM waiting w WHERE w.type = 'match_invite')
  ),
  invited AS (
    SELECT n.user_id, n.match_id,
           jsonb_agg(n.id ORDER BY n.created_at) AS ids,
           min(n.created_at) AS created_at,
           (array_agg(r.name ORDER BY n.created_at) FILTER (WHERE r.name IS NOT NULL))[1] AS from_name
    FROM waiting n
    CROSS JOIN daytime d
    LEFT JOIN roster r ON r.match_id = n.match_id AND r.name <> ''
                      AND starts_with(coalesce(n.title, ''), r.name || ' inviterer dig')
    WHERE d.ok
      AND n.type = 'match_invite'
      AND n.match_status = 'open'
      -- Samme type bruges til "vil gerne vaere med" til opretteren. Det er ingen invitation.
      AND NOT EXISTS (SELECT 1 FROM roster x WHERE x.match_id = n.match_id AND x.user_id = n.user_id)
      AND NOT EXISTS (
        SELECT 1 FROM roster x WHERE x.match_id = n.match_id AND public.dm_users_blocked(n.user_id, x.user_id)
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.notifications o
        WHERE o.user_id = n.user_id AND o.type = 'match_invite' AND o.match_id = n.match_id
          AND o.emailed_at IS NOT NULL
      )
      AND (
        SELECT count(DISTINCT o.user_id) FROM public.notifications o
        WHERE o.type = 'match_invite' AND o.match_id = n.match_id AND o.user_id <> n.user_id
          AND (o.created_at, o.id) < (n.created_at, n.id)
      ) < 20
    GROUP BY n.user_id, n.match_id
  ),
  invite_agg AS (
    SELECT i.user_id, jsonb_agg(jsonb_build_object(
             'ids', i.ids, 'match_id', i.match_id, 'from_name', i.from_name,
             'match_date', m.date, 'match_time', m.time, 'court_name', m.court_name,
             'level_range', m.level_range, 'free', s.free
           ) ORDER BY i.created_at) AS invites
    FROM invited i
    JOIN public.matches m ON m.id = i.match_id
    CROSS JOIN LATERAL (
      SELECT coalesce(m.max_players, 4) - count(*) AS free
      FROM public.match_players mp WHERE mp.match_id = m.id
    ) s
    WHERE s.free > 0
    GROUP BY i.user_id
  ),
  proposal_agg AS (
    SELECT n.user_id, jsonb_agg(jsonb_build_object(
             'ids', jsonb_build_array(n.id), 'proposal_id', pr.id,
             'play_date', pr.play_date, 'start_time', pr.start_time, 'end_time', pr.end_time,
             'region', pr.region,
             'answer_date', to_char(pr.expires_at AT TIME ZONE 'Europe/Copenhagen', 'YYYY-MM-DD'),
             'answer_time', to_char(pr.expires_at AT TIME ZONE 'Europe/Copenhagen', 'HH24:MI'),
             'accepted', (SELECT count(*) FROM public.match_proposal_members y
                          WHERE y.proposal_id = pr.id AND y.response = 'accepted')
           ) ORDER BY pr.play_date, pr.start_time) AS proposals
    FROM waiting n
    CROSS JOIN daytime d
    JOIN public.match_proposals pr ON pr.id = n.entity_id
    JOIN public.match_proposal_members me ON me.proposal_id = pr.id AND me.user_id = n.user_id
    WHERE n.type = 'match_proposal'
      AND pr.status = 'pending'
      AND me.response = 'pending'
      AND pr.expires_at > now() + interval '10 minutes'
      AND (d.ok OR (d.late AND pr.expires_at < d.tomorrow_8))
    GROUP BY n.user_id
  ),
  -- "Vil gerne vaere med" har samme type som en invitation, men gaar til opretteren selv.
  asked AS (
    SELECT n.user_id, n.match_id,
           jsonb_agg(n.id ORDER BY n.created_at) AS ids,
           min(n.created_at) AS created_at
    FROM waiting n
    CROSS JOIN daytime d
    JOIN public.matches m ON m.id = n.match_id AND m.creator_id = n.user_id
    WHERE d.ok
      AND n.type = 'match_invite'
      AND m.status = 'open'
      AND m.match_type = 'closed'
      AND (
        SELECT count(DISTINCT o.emailed_at) < 3
               AND coalesce(max(o.emailed_at) < now() - interval '1 hour', true)
        FROM public.notifications o
        WHERE o.user_id = n.user_id AND o.type = 'match_invite' AND o.match_id = n.match_id
          AND o.emailed_at IS NOT NULL
      )
    GROUP BY n.user_id, n.match_id
  ),
  ask_agg AS (
    SELECT a.user_id, jsonb_agg(jsonb_build_object(
             'ids', a.ids, 'match_id', a.match_id, 'names', w.names,
             'match_date', m.date, 'match_time', m.time, 'court_name', m.court_name, 'free', s.free
           ) ORDER BY a.created_at) AS asks
    FROM asked a
    JOIN public.matches m ON m.id = a.match_id
    CROSS JOIN LATERAL (
      SELECT coalesce(m.max_players, 4) - count(*) AS free
      FROM public.match_players mp WHERE mp.match_id = m.id
    ) s
    -- Dem, der stadig venter paa svar. Har de selv trukket sig, er der intet at sende.
    CROSS JOIN LATERAL (
      SELECT jsonb_agg(coalesce(nullif(btrim(p.full_name), ''), btrim(p.name), '') ORDER BY r.created_at) AS names
      FROM public.match_join_requests r
      JOIN public.profiles p ON p.id = r.user_id AND coalesce(p.is_banned, false) = false
      WHERE r.match_id = a.match_id
        AND r.status = 'pending'
        AND r.created_at >= a.created_at - interval '2 minutes'
        AND NOT public.dm_users_blocked(a.user_id, r.user_id)
    ) w
    WHERE s.free > 0 AND w.names IS NOT NULL
    GROUP BY a.user_id
  ),
  dm_agg AS (
    SELECT msg.receiver_id AS user_id, jsonb_agg(jsonb_build_object(
             'sender_id', msg.sender_id,
             'sender_name', coalesce(nullif(btrim(s.full_name), ''), btrim(s.name))
           ) ORDER BY msg.created_at) AS dms
    FROM public.messages msg
    JOIN people pe ON pe.id = msg.receiver_id
    JOIN public.profiles s ON s.id = msg.sender_id AND coalesce(s.is_banned, false) = false
    CROSS JOIN daytime d
    WHERE d.ok
      AND coalesce(msg.is_read, false) = false
      AND msg.sender_id <> msg.receiver_id
      AND msg.created_at > now() - interval '12 hours'
      AND msg.created_at <= pe.ready_before
      AND (pe.away OR msg.created_at < now() - interval '30 minutes')
      -- Den foerste nogensinde mellem de to, uanset hvem der skrev.
      AND NOT EXISTS (
        SELECT 1 FROM public.messages o
        WHERE o.sender_id = msg.sender_id AND o.receiver_id = msg.receiver_id
          AND (o.created_at, o.id) < (msg.created_at, msg.id)
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.messages o
        WHERE o.sender_id = msg.receiver_id AND o.receiver_id = msg.sender_id
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.first_message_emails f
        WHERE f.receiver_id = msg.receiver_id AND f.sender_id = msg.sender_id
      )
      AND NOT public.dm_users_blocked(msg.receiver_id, msg.sender_id)
      AND (
        SELECT count(DISTINCT o.receiver_id) FROM public.messages o
        WHERE o.sender_id = msg.sender_id AND o.receiver_id <> msg.receiver_id
          AND o.created_at > msg.created_at - interval '1 day'
          AND (o.created_at, o.id) < (msg.created_at, msg.id)
      ) < 10
    GROUP BY msg.receiver_id
  )
  SELECT pe.id, pe.email, pe.verified, pe.first_name,
         coalesce(ia.items, '[]'::jsonb), coalesce(va.invites, '[]'::jsonb), coalesce(da.dms, '[]'::jsonb),
         coalesce(pa.proposals, '[]'::jsonb), coalesce(aa.asks, '[]'::jsonb)
  FROM people pe
  LEFT JOIN item_agg ia ON ia.user_id = pe.id
  LEFT JOIN invite_agg va ON va.user_id = pe.id
  LEFT JOIN dm_agg da ON da.user_id = pe.id
  LEFT JOIN proposal_agg pa ON pa.user_id = pe.id
  LEFT JOIN ask_agg aa ON aa.user_id = pe.id
  WHERE pe.email IS NOT NULL
    AND (ia.user_id IS NOT NULL OR va.user_id IS NOT NULL OR da.user_id IS NOT NULL
         OR pa.user_id IS NOT NULL OR aa.user_id IS NOT NULL);
$$;

REVOKE ALL ON FUNCTION public.get_due_match_emails() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_due_match_emails() TO service_role;
