-- =============================================================================
-- Mail ved invitation til en kamp og ved en ny spillers foerste besked
-- (ejeren 22. dec. 2026)
-- =============================================================================
-- Kun 4 af 153 spillere har slaaet push til, og 7 af 19 invitationer er laest. To
-- ting mere giver derfor en mail. Samme koersel, samme afmelding ("kampe"):
--
--  1. invites: en spiller har inviteret dig til en 2v2-kamp, der stadig har plads.
--     Én mail pr. kamp, ogsaa hvis flere inviterer.
--  2. dms: den allerfoerste besked mellem to spillere. Aldrig mere end én mail pr.
--     afsender (first_message_emails).
--
-- Tekster, som andre har skrevet, kommer IKKE med: titel og tekst paa en invitation
-- laves af afsenderens egen app, og mails fra os maa ikke kunne bruges til spam.
-- Mailen bygges af kampens egne data, og beskeden laeses i appen.
--
-- Loft: de foerste 20 inviterede pr. kamp og de foerste 10 modtagere pr. afsender
-- pr. doegn giver mail. Resten ligger stadig i appen.
--
-- Begge sendes kun kl. 8-22 dansk tid. Aflyst, aendret og dagen foer er som foer.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.first_message_emails (
  receiver_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (receiver_id, sender_id)
);
COMMENT ON TABLE public.first_message_emails IS
  'Hvem der har faaet mail om den foerste besked fra hvem. Bruges kun af send-match-emails.';
CREATE INDEX IF NOT EXISTS first_message_emails_sender_idx ON public.first_message_emails (sender_id);
ALTER TABLE public.first_message_emails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.first_message_emails FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.first_message_emails TO service_role;

--  * Nyheden skal have ligget ulaest i 3 minutter (30, hvis personen har push).
--  * Er personen inde i appen lige nu, venter mailen.
--  * Er kampen begyndt, sendes ingen mail om den.
--  * verified = false: e-mailen er skrevet ved oprettelsen, men aldrig bekraeftet.
--    Saa sender funktionen en neutral mail uden navne.
DROP FUNCTION IF EXISTS public.get_due_match_emails();
CREATE FUNCTION public.get_due_match_emails()
RETURNS TABLE (
  user_id uuid, email text, verified boolean, first_name text,
  items jsonb, invites jsonb, dms jsonb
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
    SELECT extract(hour FROM now() AT TIME ZONE 'Europe/Copenhagen') BETWEEN 8 AND 21 AS ok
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
         coalesce(ia.items, '[]'::jsonb), coalesce(va.invites, '[]'::jsonb), coalesce(da.dms, '[]'::jsonb)
  FROM people pe
  LEFT JOIN item_agg ia ON ia.user_id = pe.id
  LEFT JOIN invite_agg va ON va.user_id = pe.id
  LEFT JOIN dm_agg da ON da.user_id = pe.id
  WHERE pe.email IS NOT NULL
    AND (ia.user_id IS NOT NULL OR va.user_id IS NOT NULL OR da.user_id IS NOT NULL);
$$;

REVOKE ALL ON FUNCTION public.get_due_match_emails() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_due_match_emails() TO service_role;
