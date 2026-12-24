-- Americano/Mexicano for alle ens venner (forslag A, ejeren 24. dec. 2026):
--
-- 1. Opretteren kan sætte spillere på: venner uden konto (kun et navn) og spillere fra appen,
--    som får besked og selv skal sige ja. Turneringen kan ikke starte, før alle har svaret.
--    Er der nogen med uden konto, tæller den ikke i ELO.
-- 2. Man kan vælge, hvor mange runder der spilles, så det passer til den tid, man har banen.

ALTER TABLE public.americano_participants
  ADD COLUMN IF NOT EXISTS is_guest boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS accepted boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS added_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.americano_participants.is_guest IS 'En ven uden konto. Kun et navn, ingen user_id.';
COMMENT ON COLUMN public.americano_participants.accepted IS 'false: sat på af opretteren og har ikke svaret endnu.';

CREATE INDEX IF NOT EXISTS americano_participants_added_by_idx
  ON public.americano_participants (added_by) WHERE added_by IS NOT NULL;

ALTER TABLE public.americano_participants DROP CONSTRAINT IF EXISTS americano_participants_deleted_player_check;
ALTER TABLE public.americano_participants DROP CONSTRAINT IF EXISTS americano_participants_who_check;
ALTER TABLE public.americano_participants ADD CONSTRAINT americano_participants_who_check CHECK (
  CASE
    WHEN is_guest THEN user_id IS NULL AND length(btrim(display_name)) BETWEEN 1 AND 40
    ELSE user_id IS NOT NULL OR display_name = 'Slettet spiller'
  END
);

ALTER TABLE public.americano_tournaments ADD COLUMN IF NOT EXISTS rounds integer;
ALTER TABLE public.americano_tournaments DROP CONSTRAINT IF EXISTS americano_tournaments_rounds_check;
ALTER TABLE public.americano_tournaments ADD CONSTRAINT americano_tournaments_rounds_check
  CHECK (rounds IS NULL OR rounds BETWEEN 3 AND 64);

COMMENT ON COLUMN public.americano_tournaments.rounds IS 'Det valgte antal runder. NULL: normal eller dobbelt længde (opponent_passes), fra før 24. dec. 2026.';

CREATE OR REPLACE FUNCTION public.guard_americano_participant_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status text;
  v_slots integer;
  v_date date;
  v_count integer;
BEGIN
  SELECT t.status, t.player_slots, t.tournament_date
    INTO v_status, v_slots, v_date
  FROM public.americano_tournaments t
  WHERE t.id = NEW.tournament_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'tournament_not_found';
  END IF;

  IF lower(coalesce(v_status, '')) <> 'registration'
     OR v_date < (timezone('Europe/Copenhagen', now()))::date THEN
    RAISE EXCEPTION 'tournament_not_open';
  END IF;

  SELECT count(*)::integer
    INTO v_count
  FROM public.americano_participants
  WHERE tournament_id = NEW.tournament_id;

  IF v_slots IS NOT NULL AND v_count >= v_slots THEN
    RAISE EXCEPTION 'tournament_full';
  END IF;

  -- Den, der melder sig selv til, har svaret ja. Kun add_americano_players sætter andre på.
  IF NEW.user_id = auth.uid() THEN
    NEW.is_guest := false;
    NEW.accepted := true;
    NEW.added_by := NULL;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_americano_complete_transition()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_participants integer := 0;
  v_distinct_participants integer := 0;
  v_matches integer := 0;
  v_invalid_scores integer := 0;
  v_invalid_player_links integer := 0;
BEGIN
  -- Den, der er sat på af opretteren, skal selv sige ja, før der kan spilles.
  IF NEW.status = 'playing' AND OLD.status = 'registration' AND EXISTS (
    SELECT 1 FROM public.americano_participants ap WHERE ap.tournament_id = NEW.id AND NOT ap.accepted
  ) THEN
    RAISE EXCEPTION 'players_not_answered';
  END IF;
  IF NEW.status = 'completed' AND COALESCE(OLD.status, '') <> 'completed' THEN
    SELECT COUNT(*)::int, COUNT(DISTINCT COALESCE(ap.user_id, ap.id))::int
    INTO v_participants, v_distinct_participants
    FROM public.americano_participants ap WHERE ap.tournament_id = NEW.id;
    IF v_participants < 4 OR v_participants > 16 THEN
      RAISE EXCEPTION 'Americano kraever mellem 4 og 16 deltagere ved afslutning (fandt %).', v_participants;
    END IF;
    IF v_distinct_participants <> v_participants THEN
      RAISE EXCEPTION 'Americano har duplikerede brugere i deltagerlisten (% unikke af %).', v_distinct_participants, v_participants;
    END IF;
    SELECT COUNT(*)::int INTO v_matches FROM public.americano_matches m WHERE m.tournament_id = NEW.id;
    IF v_matches IS DISTINCT FROM NEW.rounds * LEAST(COALESCE(NEW.courts_per_round, 1), v_participants / 4)
       AND NOT public.americano_match_count_is_valid(v_participants, NEW.opponent_passes, COALESCE(NEW.courts_per_round, 1), v_matches) THEN
      RAISE EXCEPTION 'Forkert antal Americano-kampe ved afslutning. Forventet ca. %–% (eller legacy %), fandt % (deltagere: %, baner: %, passes: %).',
        public.americano_round_robin_base_rounds(v_participants, COALESCE(NEW.courts_per_round, 1)) * CASE WHEN COALESCE(NEW.opponent_passes, 1) = 2 THEN 2 ELSE 1 END,
        (public.americano_round_robin_base_rounds(v_participants, COALESCE(NEW.courts_per_round, 1)) + v_participants * 4) * CASE WHEN COALESCE(NEW.opponent_passes, 1) = 2 THEN 2 ELSE 1 END,
        COALESCE(public.expected_americano_match_count_legacy(v_participants, NEW.opponent_passes), -1),
        COALESCE(v_matches, 0), v_participants, COALESCE(NEW.courts_per_round, 1), COALESCE(NEW.opponent_passes, 1);
    END IF;
    SELECT COUNT(*)::int INTO v_invalid_scores FROM public.americano_matches m WHERE m.tournament_id = NEW.id AND (m.team_a_score IS NULL OR m.team_b_score IS NULL OR (m.team_a_score + m.team_b_score) <> NEW.points_per_match);
    IF v_invalid_scores > 0 THEN RAISE EXCEPTION 'Americano kan ikke afsluttes: % kamp(e) har ugyldig score ift. points_per_match=%.', v_invalid_scores, COALESCE(NEW.points_per_match, 0); END IF;
    SELECT COUNT(*)::int INTO v_invalid_player_links FROM public.americano_matches m
    LEFT JOIN public.americano_participants a1 ON a1.id = m.team_a_p1 AND a1.tournament_id = m.tournament_id
    LEFT JOIN public.americano_participants a2 ON a2.id = m.team_a_p2 AND a2.tournament_id = m.tournament_id
    LEFT JOIN public.americano_participants b1 ON b1.id = m.team_b_p1 AND b1.tournament_id = m.tournament_id
    LEFT JOIN public.americano_participants b2 ON b2.id = m.team_b_p2 AND b2.tournament_id = m.tournament_id
    WHERE m.tournament_id = NEW.id AND (a1.id IS NULL OR a2.id IS NULL OR b1.id IS NULL OR b2.id IS NULL);
    IF v_invalid_player_links > 0 THEN RAISE EXCEPTION 'Americano kan ikke afsluttes: % kamp(e) refererer til ugyldige deltagere.', v_invalid_player_links; END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_americano_elo_for_tournament(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_actor_id uuid;
  v_creator_id uuid;
  v_status text;
  v_points_per_match integer;
  v_total_matches integer := 0;
  v_valid_matches integer := 0;
  v_player_count integer := 0;
  v_players_updated integer := 0;
  v_total_change integer := 0;
BEGIN
  v_actor_id := auth.uid();

  IF v_actor_id IS NULL THEN
    RETURN jsonb_build_object('error', 'Ikke logget ind');
  END IF;

  IF p_tournament_id IS NULL THEN
    RETURN jsonb_build_object('error', 'Mangler tournament_id');
  END IF;

  SELECT t.creator_id, t.status, t.points_per_match
    INTO v_creator_id, v_status, v_points_per_match
  FROM public.americano_tournaments t
  WHERE t.id = p_tournament_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Turnering ikke fundet');
  END IF;

  IF v_actor_id <> v_creator_id AND NOT public.is_user_admin_verified(v_actor_id) THEN
    RETURN jsonb_build_object('error', 'Kun opretter eller admin må beregne Americano-ELO');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.americano_elo_history h
    WHERE h.tournament_id = p_tournament_id
    LIMIT 1
  ) THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_applied', true,
      'players_updated', (
        SELECT COUNT(*)::int FROM public.americano_elo_history h
        WHERE h.tournament_id = p_tournament_id
      )
    );
  END IF;

  IF v_status <> 'completed' THEN
    RETURN jsonb_build_object('error', 'Turneringen skal være afsluttet før Americano-ELO kan beregnes');
  END IF;

  SELECT COUNT(*)::int
    INTO v_total_matches
  FROM public.americano_matches m
  WHERE m.tournament_id = p_tournament_id;

  IF COALESCE(v_total_matches, 0) = 0 THEN
    RETURN jsonb_build_object('error', 'Turneringen har ingen kampe');
  END IF;

  SELECT COUNT(*)::int
    INTO v_valid_matches
  FROM public.americano_matches m
  WHERE m.tournament_id = p_tournament_id
    AND m.team_a_score IS NOT NULL
    AND m.team_b_score IS NOT NULL
    AND (m.team_a_score + m.team_b_score) = v_points_per_match;

  IF COALESCE(v_valid_matches, 0) <> COALESCE(v_total_matches, 0) THEN
    RETURN jsonb_build_object(
      'error',
      format(
        'Alle kampe skal være udfyldt korrekt før ELO-beregning (%s/%s gyldige).',
        COALESCE(v_valid_matches, 0),
        COALESCE(v_total_matches, 0)
      )
    );
  END IF;

  -- En ven uden konto har ingen rating, så turneringen tæller ikke i ELO for nogen
  -- (som en 2v2-kamp med en gæst).
  IF EXISTS (
    SELECT 1 FROM public.americano_participants ap
    WHERE ap.tournament_id = p_tournament_id
      AND ap.is_guest
  ) THEN
    PERFORM public.recalc_americano_profile_stats(ap.user_id)
    FROM public.americano_participants ap
    WHERE ap.tournament_id = p_tournament_id AND ap.user_id IS NOT NULL;
    RETURN jsonb_build_object('success', true, 'no_elo', true, 'players_updated', 0);
  END IF;

  WITH participant_points AS (
    SELECT
      ap.id AS participant_id,
      ap.user_id,
      COALESCE(SUM(
        CASE
          WHEN ap.id IN (m.team_a_p1, m.team_a_p2) THEN COALESCE(m.team_a_score, 0)
          WHEN ap.id IN (m.team_b_p1, m.team_b_p2) THEN COALESCE(m.team_b_score, 0)
          ELSE 0
        END
      ), 0)::int AS points
    FROM public.americano_participants ap
    LEFT JOIN public.americano_matches m
      ON m.tournament_id = ap.tournament_id
    WHERE ap.tournament_id = p_tournament_id
    GROUP BY ap.id, ap.user_id
  ),
  rated AS (
    SELECT
      pp.participant_id,
      pp.user_id,
      pp.points,
      COALESCE(pr.americano_elo_rating, 1000)::int AS old_rating,
      COALESCE((
        SELECT COUNT(*)::int
        FROM public.americano_elo_history h
        WHERE h.user_id = pp.user_id
      ), 0)::int AS americano_played
    FROM participant_points pp
    JOIN public.profiles pr
      ON pr.id = pp.user_id
  ),
  pairwise AS (
    SELECT
      a.user_id,
      a.participant_id,
      a.points,
      a.old_rating,
      a.americano_played,
      SUM(
        CASE
          WHEN a.points > b.points THEN 1::numeric
          WHEN a.points = b.points THEN 0.5::numeric
          ELSE 0::numeric
        END
      ) AS actual_sum,
      SUM(
        1::numeric / (1::numeric + power(10::numeric, (b.old_rating - a.old_rating)::numeric / 400::numeric))
      ) AS expected_sum
    FROM rated a
    JOIN rated b
      ON b.user_id <> a.user_id
    GROUP BY a.user_id, a.participant_id, a.points, a.old_rating, a.americano_played
  ),
  deltas_raw AS (
    SELECT
      p.*,
      COUNT(*) OVER ()::int AS participant_count,
      CASE
        WHEN COALESCE(p.americano_played, 0) < 5 THEN 72::numeric
        WHEN COALESCE(p.americano_played, 0) < 20 THEN 56::numeric
        ELSE 40::numeric
      END AS k_value,
      (
        (
          CASE
            WHEN COALESCE(p.americano_played, 0) < 5 THEN 72::numeric
            WHEN COALESCE(p.americano_played, 0) < 20 THEN 56::numeric
            ELSE 40::numeric
          END
        ) * (p.actual_sum - p.expected_sum) / GREATEST(1, COUNT(*) OVER () - 1)::numeric
      ) AS delta_raw
    FROM pairwise p
  ),
  deltas_centered AS (
    SELECT
      d.*,
      (d.delta_raw - AVG(d.delta_raw) OVER ()) AS delta_raw_centered
    FROM deltas_raw d
  ),
  rounded AS (
    SELECT
      d.*,
      round(d.delta_raw_centered)::int AS delta_rounded
    FROM deltas_centered d
  ),
  rounded_total AS (
    SELECT COALESCE(SUM(delta_rounded), 0)::int AS total_delta
    FROM rounded
  ),
  correction_rank AS (
    SELECT
      r.*,
      (r.delta_rounded::numeric - r.delta_raw_centered) AS rounding_residual,
      rt.total_delta,
      CASE
        WHEN rt.total_delta > 0 THEN row_number() OVER (
          ORDER BY (r.delta_rounded::numeric - r.delta_raw_centered) DESC, r.delta_rounded DESC, r.user_id
        )
        WHEN rt.total_delta < 0 THEN row_number() OVER (
          ORDER BY (r.delta_rounded::numeric - r.delta_raw_centered) ASC, r.delta_rounded ASC, r.user_id
        )
        ELSE 0
      END AS correction_order
    FROM rounded r
    CROSS JOIN rounded_total rt
  ),
  final_deltas AS (
    SELECT
      c.user_id,
      c.participant_id,
      c.points,
      c.old_rating,
      c.americano_played,
      c.participant_count,
      (
        c.delta_rounded
        + CASE
            WHEN c.total_delta > 0 AND c.correction_order <= c.total_delta THEN -1
            WHEN c.total_delta < 0 AND c.correction_order <= abs(c.total_delta) THEN 1
            ELSE 0
          END
      )::int AS delta
    FROM correction_rank c
  ),
  ranked AS (
    SELECT
      f.*,
      dense_rank() OVER (ORDER BY f.points DESC) AS placement
    FROM final_deltas f
  ),
  capped AS (
    SELECT
      r.*,
      (100 - r.old_rating)::int AS min_delta,
      GREATEST(r.delta, (100 - r.old_rating))::int AS delta_capped
    FROM ranked r
  ),
  cap_totals AS (
    SELECT
      COALESCE(SUM(delta_capped - delta), 0)::int AS overflow_total
    FROM capped
  ),
  cap_order AS (
    SELECT
      c.*,
      GREATEST(c.delta_capped - c.min_delta, 0)::int AS give_back_capacity,
      row_number() OVER (ORDER BY c.delta_capped DESC, c.user_id) AS cap_order
    FROM capped c
  ),
  cap_alloc AS (
    SELECT
      co.*,
      ct.overflow_total,
      COALESCE(
        SUM(co.give_back_capacity) OVER (
          ORDER BY co.cap_order
          ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
        ),
        0
      )::int AS capacity_before
    FROM cap_order co
    CROSS JOIN cap_totals ct
  ),
  final_applied AS (
    SELECT
      ca.user_id,
      ca.participant_id,
      ca.points,
      ca.old_rating,
      ca.americano_played,
      ca.participant_count,
      ca.placement,
      (
        ca.delta_capped
        - LEAST(
            ca.give_back_capacity,
            GREATEST(ca.overflow_total - ca.capacity_before, 0)
          )
      )::int AS delta
    FROM cap_alloc ca
  ),
  updated_profiles AS (
    UPDATE public.profiles p
    SET
      americano_elo_rating = GREATEST(100, COALESCE(p.americano_elo_rating, 1000) + r.delta),
      americano_played = GREATEST(COALESCE(p.americano_played, 0), COALESCE(r.americano_played, 0) + 1)
    FROM final_applied r
    WHERE p.id = r.user_id
    RETURNING p.id, p.americano_elo_rating, p.americano_played
  ),
  inserted_history AS (
    INSERT INTO public.americano_elo_history (
      tournament_id,
      user_id,
      old_rating,
      new_rating,
      change,
      points,
      placement,
      participant_count
    )
    SELECT
      p_tournament_id,
      r.user_id,
      r.old_rating,
      GREATEST(100, r.old_rating + r.delta),
      r.delta,
      r.points,
      r.placement,
      r.participant_count
    FROM final_applied r
    RETURNING id, user_id, change
  )
  SELECT
    COALESCE((SELECT COUNT(*)::int FROM inserted_history), 0),
    COALESCE((SELECT SUM(change)::int FROM inserted_history), 0),
    COALESCE((SELECT MAX(participant_count) FROM ranked), 0)
  INTO v_players_updated, v_total_change, v_player_count;

  RETURN jsonb_build_object(
    'success', true,
    'players_updated', COALESCE(v_players_updated, 0),
    'participant_count', COALESCE(v_player_count, 0),
    'total_change', COALESCE(v_total_change, 0)
  );
END;
$function$;

-- Den, der ikke har sagt ja, skal ikke mindes om en turnering, han eller hun ikke er med i.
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

/**
 * Opretteren sætter spillere på sin turnering, før den starter.
 * p_players: [{"name": "Morten"}, {"user_id": "…"}] i den rækkefølge, de skal stå.
 */
CREATE OR REPLACE FUNCTION public.add_americano_players(p_tournament_id uuid, p_players jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_t public.americano_tournaments%ROWTYPE;
  v_row jsonb;
  v_name text;
  v_uid uuid;
  v_count int;
  v_added int := 0;
  v_skipped int := 0;
  v_from text;
  v_title text;
  v_body text;
  v_notices jsonb := '[]'::jsonb;
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF public.is_banned() THEN
    RETURN jsonb_build_object('success', false, 'error', 'banned');
  END IF;
  IF p_players IS NULL OR jsonb_typeof(p_players) <> 'array' OR jsonb_array_length(p_players) NOT BETWEEN 1 AND 16 THEN
    RETURN jsonb_build_object('success', false, 'error', 'missing_name');
  END IF;
  PERFORM public._rpc_rate_limit_or_raise('add_americano_players', 40, 3600);

  SELECT * INTO v_t FROM public.americano_tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_not_found');
  END IF;
  IF v_t.creator_id IS DISTINCT FROM v_caller AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_creator');
  END IF;
  IF v_t.status <> 'registration' OR v_t.tournament_date < (timezone('Europe/Copenhagen', now()))::date THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_not_open');
  END IF;

  SELECT count(*) INTO v_count FROM public.americano_participants WHERE tournament_id = p_tournament_id;
  IF v_count + jsonb_array_length(p_players) > v_t.player_slots THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_full');
  END IF;

  SELECT coalesce(nullif(split_part(btrim(coalesce(full_name, name, '')), ' ', 1), ''), 'En spiller')
  INTO v_from FROM public.profiles WHERE id = v_caller;
  v_title := coalesce(v_from, 'En spiller') || ' har sat dig på en ' || CASE v_t.format WHEN 'mexicano' THEN 'Mexicano' ELSE 'Americano' END;
  v_body := '"' || v_t.name || '" ' || public._match_when_text(v_t.tournament_date, v_t.time_slot, v_t.court_name) || '. Sig ja, eller meld fra.';

  FOR v_row IN SELECT value FROM jsonb_array_elements(p_players)
  LOOP
    IF v_row ->> 'user_id' IS NULL THEN
      v_name := left(regexp_replace(btrim(coalesce(v_row ->> 'name', '')), '\s+', ' ', 'g'), 40);
      IF v_name = '' THEN
        v_skipped := v_skipped + 1;
        CONTINUE;
      END IF;
      INSERT INTO public.americano_participants (tournament_id, user_id, display_name, is_guest, added_by, joined_at)
      VALUES (p_tournament_id, NULL, v_name, true, v_caller, clock_timestamp());
    ELSE
      -- Findes spilleren ikke længere, eller har en af jer blokeret den anden, springes den over.
      SELECT p.id, coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(p.name), ''), 'Spiller')
      INTO v_uid, v_name
      FROM public.profiles p
      WHERE p.id::text = v_row ->> 'user_id' AND p.is_banned IS NOT TRUE
        AND NOT public.dm_users_blocked(v_caller, p.id)
        AND NOT EXISTS (
          SELECT 1 FROM public.americano_participants ap
          WHERE ap.tournament_id = p_tournament_id AND ap.user_id = p.id
        );
      IF NOT FOUND THEN
        v_skipped := v_skipped + 1;
        CONTINUE;
      END IF;
      INSERT INTO public.americano_participants (tournament_id, user_id, display_name, accepted, added_by, joined_at)
      VALUES (p_tournament_id, v_uid, v_name, false, v_caller, clock_timestamp());
      IF v_uid <> v_caller THEN
        PERFORM public._insert_system_notification(v_uid, 'americano_invite', v_title, v_body, NULL, 'americano', p_tournament_id);
        v_notices := v_notices || jsonb_build_object(
          'user_id', v_uid, 'type', 'americano_invite', 'title', v_title, 'body', v_body,
          'entity_type', 'americano', 'entity_id', p_tournament_id);
      END IF;
    END IF;
    v_added := v_added + 1;
  END LOOP;

  IF v_added = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'player_unavailable');
  END IF;
  RETURN jsonb_build_object(
    'success', true, 'added', v_added, 'skipped', v_skipped,
    'is_full', v_count + v_added >= v_t.player_slots, 'notices', v_notices);
END;
$function$;

/**
 * Den, opretteren har sat på, svarer "Ja, jeg er med". Eller man melder fra (også, hvis man har
 * sagt ja), og så får opretteren besked om, at der er en ledig plads.
 */
CREATE OR REPLACE FUNCTION public.answer_americano_seat(p_tournament_id uuid, p_yes boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_t public.americano_tournaments%ROWTYPE;
  v_who text;
  v_title text;
  v_body text;
  v_type text;
  v_notices jsonb := '[]'::jsonb;
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  SELECT * INTO v_t FROM public.americano_tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_not_found');
  END IF;
  IF v_t.status <> 'registration' THEN
    RETURN jsonb_build_object('success', false, 'error', 'tournament_not_open');
  END IF;

  IF p_yes THEN
    UPDATE public.americano_participants SET accepted = true
    WHERE tournament_id = p_tournament_id AND user_id = v_caller AND NOT accepted;
  ELSE
    DELETE FROM public.americano_participants
    WHERE tournament_id = p_tournament_id AND user_id = v_caller;
  END IF;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_tournament');
  END IF;

  IF v_t.creator_id IS NOT NULL AND v_t.creator_id <> v_caller THEN
    IF NOT p_yes THEN
      SELECT coalesce(nullif(split_part(btrim(coalesce(full_name, name, '')), ' ', 1), ''), 'En spiller')
      INTO v_who FROM public.profiles WHERE id = v_caller;
      v_type := 'americano_spot_open';
      v_title := coalesce(v_who, 'En spiller') || ' kan ikke være med';
      v_body := 'Der er en ledig plads i "' || v_t.name || '" ' || public._match_when_text(v_t.tournament_date, v_t.time_slot, v_t.court_name) || '.';
    ELSIF (SELECT count(*) FILTER (WHERE accepted) FROM public.americano_participants WHERE tournament_id = p_tournament_id) >= v_t.player_slots THEN
      v_type := 'americano_full';
      v_title := 'Alle har sagt ja 🎾';
      v_body := 'I er ' || v_t.player_slots || ' i "' || v_t.name || '". Du starter den, når I står på banen.';
    END IF;
  END IF;
  IF v_type IS NOT NULL THEN
    PERFORM public._insert_system_notification(v_t.creator_id, v_type, v_title, v_body, NULL, 'americano', p_tournament_id);
    v_notices := jsonb_build_array(jsonb_build_object(
      'user_id', v_t.creator_id, 'type', v_type, 'title', v_title, 'body', v_body,
      'entity_type', 'americano', 'entity_id', p_tournament_id));
  END IF;
  RETURN jsonb_build_object('success', true, 'notices', v_notices);
END;
$function$;

REVOKE ALL ON FUNCTION public.add_americano_players(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.answer_americano_seat(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_americano_players(uuid, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.answer_americano_seat(uuid, boolean) TO authenticated, service_role;
