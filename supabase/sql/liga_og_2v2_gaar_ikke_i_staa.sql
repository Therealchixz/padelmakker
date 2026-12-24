-- Liga og 2v2, der ikke kan gå i stå (ejeren 24. dec. 2026):
--
-- Liga
-- 1. Ligaen starter i ét hug. Før lagde appen kampene og startede ligaen hver for sig, så to tryk
--    eller et hul i nettet kunne give dobbelte kampe.
-- 2. Næste runde kommer af sig selv, når det sidste resultat i runden er skrevet ind, og ligaen
--    slutter af sig selv efter den sidste runde. Før skulle en admin trykke hver gang.
-- 3. Et hold kan trække sig. Kampe, holdet mangler, tæller som en sejr for de andre.
-- 4. Bliver en kamp aldrig spillet, kan den, der holder ligaen, skrive et resultat ind eller give
--    det ene hold sejren, så de andre kan komme videre.
-- 5. Er et resultat skrevet forkert ind, kan holdet selv rette det i et døgn.
-- 6. Der kan ikke komme flere hold med, end der er plads til, og man kan kun være på ét hold.
--
-- 2v2
-- 7. En kamp, der er startet for tidligt, kan sættes tilbage, så hold og spillere kan rettes.
-- 8. Bliver et resultat afvist, er der to døgn til at skrive det rigtige ind.
-- 9. "Slet kamp" er ét skridt, så en kamp ikke kan ende halvt aflyst på dårligt net.
-- 10. ELO kræver fire brugere (ejeren 24. dec. 2026). En kamp med en gæst gav heller ikke ELO før,
--     men man kunne skrive resultatet og bagefter bytte gæsten ud med en bruger. Nu ligger kampen
--     fast, fra resultatet er skrevet, og et resultat kan først skrives, når kampen er startet.
-- 11. De andre får at vide, at kampen ikke tæller i ELO, når nogen sætter en gæst på.

ALTER TABLE public.league_teams ADD COLUMN IF NOT EXISTS stopped boolean NOT NULL DEFAULT false;
ALTER TABLE public.league_matches ADD COLUMN IF NOT EXISTS reported_at timestamptz;
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS result_rejected_at timestamptz;

-- Et hold har højst én kamp i hver runde.
CREATE UNIQUE INDEX IF NOT EXISTS uq_league_matches_round_team1 ON public.league_matches (league_id, round_number, team1_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_league_matches_round_team2 ON public.league_matches (league_id, round_number, team2_id) WHERE team2_id IS NOT NULL;

-- ── Hjælpere ───────────────────────────────────────────────────────────────────────────

-- Den, der har oprettet ligaen, eller en admin.
CREATE OR REPLACE FUNCTION public._league_is_host(p_created_by uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (p_created_by IS NOT DISTINCT FROM auth.uid() OR coalesce(public.is_admin(), false));
$function$;

-- Ældre ligaer uden kampsystem brugte Swiss.
CREATE OR REPLACE FUNCTION public._league_system(p_system text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN lower(btrim(p_system)) IN ('round_robin', 'knockout') THEN lower(btrim(p_system)) ELSE 'swiss' END;
$function$;

-- Så mange runder er der med p_teams hold. Appen regner på samme måde (plannedLigaRounds).
CREATE OR REPLACE FUNCTION public._league_round_count(p_system text, p_teams integer)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN p_teams < 2 THEN 0
    WHEN p_system = 'knockout' THEN ceil(log(2, p_teams))::int
    WHEN p_system = 'round_robin' THEN p_teams - 1 + p_teams % 2
    ELSE least(CASE WHEN p_teams = 3 THEN 3 ELSE p_teams - 1 END, greatest(3, ceil(log(2, p_teams))::int + 1))
  END;
$function$;

-- Scoren med vinderens tal først. Den gemmes, som det hold, der skrev den ind, så den.
CREATE OR REPLACE FUNCTION public._league_score_winner_first(p_score text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN count(*) FILTER (WHERE s.a > s.b) < count(*) FILTER (WHERE s.a < s.b)
      OR (count(*) FILTER (WHERE s.a > s.b) = count(*) FILTER (WHERE s.a < s.b) AND sum(s.a) < sum(s.b))
    THEN regexp_replace(p_score, '(\d+)\s*[-–]\s*(\d+)', '\2-\1', 'g')
    ELSE p_score
  END
  FROM (
    SELECT m[1]::int AS a, m[2]::int AS b
    FROM regexp_matches(regexp_replace(coalesce(p_score, ''), '\([^)]*\)', ' ', 'g'), '(\d+)\s*[-–]\s*(\d+)', 'g') AS m
  ) s;
$function$;

-- Stillingen for hold, der stadig er med: point, så forskel i partier, sejre og niveau.
CREATE OR REPLACE FUNCTION public._league_standing(p_league_id uuid, p_division integer)
 RETURNS TABLE(team_id uuid, place bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
  WITH played AS (
    SELECT m.winner_id AS won, CASE WHEN m.winner_id = m.team1_id THEN m.team2_id ELSE m.team1_id END AS lost,
           coalesce(m.score_text ~ '7-6|6-7', false) AS tiebreak,
           (SELECT coalesce(sum(x[1]::int - x[2]::int), 0)
            FROM regexp_matches(regexp_replace(public._league_score_winner_first(m.score_text), '\([^)]*\)', ' ', 'g'), '(\d+)\s*[-–]\s*(\d+)', 'g') AS x) AS diff
    FROM public.league_matches m
    WHERE m.league_id = p_league_id AND m.status = 'reported' AND m.winner_id IS NOT NULL
  ), sums AS (
    SELECT t.id, t.elo_combined, count(p.won) FILTER (WHERE p.won = t.id) AS wins,
           coalesce(sum(CASE WHEN p.won = t.id THEN coalesce(l.points_win, 3)
                             WHEN p.tiebreak THEN coalesce(l.points_draw, 1)
                             ELSE coalesce(l.points_loss, 0) END) FILTER (WHERE p.won IS NOT NULL), 0) AS points,
           coalesce(sum(CASE WHEN p.won = t.id THEN p.diff ELSE -p.diff END), 0) AS diff
    FROM public.league_teams t
    JOIN public.leagues l ON l.id = t.league_id
    LEFT JOIN played p ON t.id IN (p.won, p.lost)
    WHERE t.league_id = p_league_id AND t.division = p_division AND t.status = 'ready' AND NOT t.stopped
    GROUP BY t.id, t.elo_combined
  )
  SELECT s.id, row_number() OVER (ORDER BY s.points DESC, s.diff DESC, s.wins DESC, s.elo_combined DESC, s.id)
  FROM sums s;
$function$;

-- En kamp i runden. Et hold uden modstander sidder over, og et hold, der har trukket sig, taber.
CREATE OR REPLACE FUNCTION public._league_add_match(p_league_id uuid, p_round integer, p_order integer, p_team1 uuid, p_team2 uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
  INSERT INTO public.league_matches (league_id, round_number, team1_id, team2_id, status, winner_id, created_at)
  SELECT p_league_id, p_round, p_team1, p_team2,
         CASE WHEN x.winner IS NULL THEN 'pending' ELSE 'reported' END, x.winner,
         -- Knockout-skemaet læses i den rækkefølge, kampene er lagt.
         clock_timestamp() + p_order * interval '1 second' / 1000
  FROM (
    SELECT CASE
      WHEN p_team2 IS NULL OR (SELECT t.stopped FROM public.league_teams t WHERE t.id = p_team2) THEN p_team1
      WHEN (SELECT t.stopped FROM public.league_teams t WHERE t.id = p_team1) THEN p_team2
    END AS winner
  ) x;
$function$;

-- Par til alle hold, uden at to hold mødes igen: hvert hold får den nærmeste mulige modstander i
-- stillingen. Går et valg i hårdknude, prøves det næste. p_ids er holdene fra bedst til dårligst.
-- p_ahead: helst en runde, der ikke spærrer for den næste. Svaret er [a, b, c, d …] = a–b, c–d.
CREATE OR REPLACE FUNCTION public._league_pair(p_ids uuid[], p_met text[], p_steps integer, p_ahead boolean)
 RETURNS uuid[]
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  n constant integer := cardinality(p_ids);
  v_met boolean[];
  v_with integer[] := array_fill(0, ARRAY[greatest(n, 1)]);
  v_first integer[] := ARRAY[1];
  v_last integer[] := ARRAY[1];
  v_pairs uuid[];
  v_keys text[];
  d integer := 1;
  i integer;
  j integer;
BEGIN
  IF n = 0 OR n % 2 = 1 THEN
    RETURN NULL;
  END IF;
  SELECT array_agg((least(a.id::text, b.id::text) || '|' || greatest(a.id::text, b.id::text)) = ANY (p_met) ORDER BY a.o, b.o)
    INTO v_met
  FROM unnest(p_ids) WITH ORDINALITY a(id, o), unnest(p_ids) WITH ORDINALITY b(id, o);

  WHILE d > 0 AND p_steps > 0 LOOP
    p_steps := p_steps - 1;
    i := v_first[d];
    IF v_with[i] > 0 THEN
      v_with[v_with[i]] := 0;
      v_with[i] := 0;
    END IF;
    j := v_last[d] + 1;
    WHILE j <= n AND (v_with[j] > 0 OR v_met[(i - 1) * n + j]) LOOP
      j := j + 1;
    END LOOP;
    IF j > n THEN
      d := d - 1;
      CONTINUE;
    END IF;
    v_with[i] := j;
    v_with[j] := i;
    v_last[d] := j;

    i := array_position(v_with, 0);
    IF i IS NOT NULL THEN
      d := d + 1;
      v_first[d] := i;
      v_last[d] := i;
      CONTINUE;
    END IF;

    SELECT array_agg(p_ids[x.k] ORDER BY x.o, x.k), array_agg(DISTINCT least(p_ids[x.o]::text, p_ids[v_with[x.o]]::text) || '|' || greatest(p_ids[x.o]::text, p_ids[v_with[x.o]]::text))
      INTO v_pairs, v_keys
    FROM (SELECT s.o, k FROM generate_series(1, n) s(o), LATERAL unnest(ARRAY[s.o, v_with[s.o]]) k WHERE v_with[s.o] > s.o) x;
    IF NOT p_ahead OR public._league_pair(p_ids, p_met || v_keys, 500, false) IS NOT NULL THEN
      RETURN v_pairs;
    END IF;
    p_steps := p_steps - 100;
  END LOOP;
  RETURN NULL;
END;
$function$;

-- Læg en Swiss-runde for én division. Er holdene et ulige antal, sidder ét over: så langt nede i
-- stillingen som muligt, og ikke det samme to gange. Svaret er antallet af rigtige kampe.
CREATE OR REPLACE FUNCTION public._league_swiss_round(p_league_id uuid, p_division integer, p_round integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  c_over constant uuid := '00000000-0000-0000-0000-000000000000';
  v_ids uuid[];
  v_met text[];
  v_byes text[];
  v_pairs uuid[];
  v_used uuid[] := '{}';
  v_other uuid;
  v_real integer := 0;
BEGIN
  SELECT coalesce(array_agg(s.team_id ORDER BY s.place), '{}') INTO v_ids FROM public._league_standing(p_league_id, p_division) s;
  IF cardinality(v_ids) < 2 THEN
    RETURN 0;
  END IF;
  SELECT coalesce(array_agg(least(m.team1_id::text, m.team2_id::text) || '|' || greatest(m.team1_id::text, m.team2_id::text)) FILTER (WHERE m.team2_id IS NOT NULL), '{}'),
         coalesce(array_agg(c_over::text || '|' || m.team1_id::text) FILTER (WHERE m.team2_id IS NULL), '{}')
    INTO v_met, v_byes
  FROM public.league_matches m WHERE m.league_id = p_league_id;

  IF cardinality(v_ids) % 2 = 1 THEN
    v_ids := v_ids || c_over;
  END IF;
  v_pairs := coalesce(
    public._league_pair(v_ids, v_met || v_byes, 2000, true),
    public._league_pair(v_ids, v_met || v_byes, 5000, false),
    public._league_pair(v_ids, v_met, 5000, false)
  );

  -- Alle kan ikke få en ny modstander: så mange nye kampe som muligt, og resten sidder over.
  IF v_pairs IS NULL THEN
    v_ids := array_remove(v_ids, c_over);
    FOR i IN 1 .. cardinality(v_ids) LOOP
      CONTINUE WHEN v_ids[i] = ANY (v_used);
      SELECT o.id INTO v_other
      FROM unnest(v_ids) WITH ORDINALITY o(id, nr)
      WHERE o.nr > i AND NOT o.id = ANY (v_used)
        AND NOT (least(o.id::text, v_ids[i]::text) || '|' || greatest(o.id::text, v_ids[i]::text)) = ANY (v_met)
      ORDER BY o.nr LIMIT 1;
      v_pairs := v_pairs || v_ids[i] || coalesce(v_other, c_over);
      v_used := v_used || v_ids[i] || coalesce(v_other, c_over);
    END LOOP;
  END IF;

  SELECT count(*) INTO v_real FROM generate_series(2, cardinality(v_pairs), 2) k WHERE v_pairs[k] <> c_over;
  IF v_real > 0 THEN
    FOR k IN 1 .. cardinality(v_pairs) / 2 LOOP
      PERFORM public._league_add_match(p_league_id, p_round, k, v_pairs[2 * k - 1], nullif(v_pairs[2 * k], c_over));
    END LOOP;
  END IF;
  RETURN v_real;
END;
$function$;

-- Besked i appen til spillerne, undtagen den, der selv lige har trykket. Ingen mail om det her.
CREATE OR REPLACE FUNCTION public._league_notify(p_league_id uuid, p_users uuid[], p_type text, p_title text, p_body text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
  INSERT INTO public.notifications (user_id, type, title, body, entity_type, entity_id, read, emailed_at)
  SELECT DISTINCT u, p_type, p_title, p_body, 'league', p_league_id, false, now()
  FROM unnest(p_users) u
  WHERE u IS NOT NULL AND u IS DISTINCT FROM auth.uid();
$function$;

-- De beskeder, der er skrevet i det her kald. Appen sender de samme til telefonerne.
CREATE OR REPLACE FUNCTION public._league_new_notices(p_league_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'user_id', n.user_id, 'type', n.type, 'title', n.title, 'body', n.body, 'entity_type', 'league', 'entity_id', p_league_id
  )), '[]'::jsonb)
  FROM public.notifications n
  WHERE n.entity_type = 'league' AND n.entity_id = p_league_id AND n.created_at = now();
$function$;

-- Spillerne på de hold, der er med. Uden p_round: alle hold. Med: dem med en kamp i runden.
CREATE OR REPLACE FUNCTION public._league_player_ids(p_league_id uuid, p_round integer DEFAULT NULL, p_sits_over boolean DEFAULT false)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
  SELECT coalesce(array_agg(u), '{}')
  FROM public.league_teams t, LATERAL unnest(ARRAY[t.player1_id, t.player2_id]) u
  WHERE t.league_id = p_league_id AND t.status = 'ready' AND u IS NOT NULL
    AND (p_round IS NULL OR (NOT t.stopped AND EXISTS (
      SELECT 1 FROM public.league_matches m
      WHERE m.league_id = p_league_id AND m.round_number = p_round AND t.id IN (m.team1_id, m.team2_id)
        AND (m.status <> 'pending') = p_sits_over
    )));
$function$;

CREATE OR REPLACE FUNCTION public._league_complete(p_league_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_l public.leagues%ROWTYPE;
BEGIN
  UPDATE public.leagues SET status = 'completed', completed_at = now(), updated_at = now()
  WHERE id = p_league_id AND status = 'active'
  RETURNING * INTO v_l;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  PERFORM public._league_notify(p_league_id, public._league_player_ids(p_league_id) || v_l.created_by, 'league_completed',
    'Ligaen er slut 🏆', 'Se, hvem der vandt "' || btrim(v_l.name) || '", og hvor I endte.');
END;
$function$;

-- ── Næste runde ────────────────────────────────────────────────────────────────────────

-- Gå videre, når alle kampe i runden har et resultat. Ligaen låses, så to kampe, der bliver færdige
-- i samme øjeblik, ikke begge tror, at den anden mangler.
CREATE OR REPLACE FUNCTION public._league_next_round(p_league_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_l public.leagues%ROWTYPE;
  v_system text;
  v_now integer;
  v_div integer;
  v_winners uuid[];
BEGIN
  SELECT * INTO v_l FROM public.leagues WHERE id = p_league_id FOR UPDATE;
  IF NOT FOUND OR v_l.status <> 'active' THEN
    RETURN;
  END IF;
  v_system := public._league_system(v_l.match_system);
  v_now := greatest(v_l.current_round, 1);

  LOOP
    EXIT WHEN EXISTS (SELECT 1 FROM public.league_matches m WHERE m.league_id = p_league_id AND m.round_number = v_now AND m.status = 'pending');

    IF v_system <> 'round_robin' AND v_now < coalesce(v_l.total_rounds, 99)
       AND NOT EXISTS (SELECT 1 FROM public.league_matches m WHERE m.league_id = p_league_id AND m.round_number = v_now + 1) THEN
      FOR v_div IN SELECT DISTINCT t.division FROM public.league_teams t WHERE t.league_id = p_league_id AND t.status = 'ready' ORDER BY 1 LOOP
        IF v_system = 'swiss' THEN
          PERFORM public._league_swiss_round(p_league_id, v_div, v_now + 1);
        ELSE
          -- Knockout: vinderne af to nabokampe mødes.
          SELECT coalesce(array_agg(m.winner_id ORDER BY m.created_at, m.id), '{}') INTO v_winners
          FROM public.league_matches m
          JOIN public.league_teams t ON t.id = m.winner_id
          WHERE m.league_id = p_league_id AND m.round_number = v_now AND t.division = v_div;
          IF cardinality(v_winners) > 1 THEN
            FOR k IN 1 .. (cardinality(v_winners) + 1) / 2 LOOP
              PERFORM public._league_add_match(p_league_id, v_now + 1, k, v_winners[2 * k - 1], v_winners[2 * k]);
            END LOOP;
          END IF;
        END IF;
      END LOOP;
    END IF;

    IF v_now >= coalesce(v_l.total_rounds, 99)
       OR NOT EXISTS (SELECT 1 FROM public.league_matches m WHERE m.league_id = p_league_id AND m.round_number = v_now + 1) THEN
      UPDATE public.leagues SET current_round = v_now WHERE id = p_league_id AND current_round <> v_now;
      PERFORM public._league_complete(p_league_id);
      RETURN;
    END IF;
    v_now := v_now + 1;
  END LOOP;

  IF v_now > v_l.current_round THEN
    UPDATE public.leagues SET current_round = v_now, updated_at = now() WHERE id = p_league_id;
    PERFORM public._league_notify(p_league_id, public._league_player_ids(p_league_id, v_now), 'league_started',
      'Runde ' || v_now || ' er klar 🎾', 'Se, hvem I skal møde i "' || btrim(v_l.name) || '", og aftal en dag.');
    PERFORM public._league_notify(p_league_id, public._league_player_ids(p_league_id, v_now, true), 'league_started',
      'Runde ' || v_now || ' er klar 🎾', 'I sidder over i denne runde i "' || btrim(v_l.name) || '". Det tæller som en sejr.');
  END IF;
END;
$function$;

-- Gælder også, når en ældre udgave af appen skriver resultatet direkte.
CREATE OR REPLACE FUNCTION public.trg_league_next_round()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_league uuid;
BEGIN
  FOR v_league IN SELECT DISTINCT c.league_id FROM changed_rows c WHERE c.status = 'reported' ORDER BY 1 LOOP
    PERFORM public._league_next_round(v_league);
  END LOOP;
  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS trg_league_matches_next_round ON public.league_matches;
CREATE TRIGGER trg_league_matches_next_round
  AFTER UPDATE ON public.league_matches
  REFERENCING NEW TABLE AS changed_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.trg_league_next_round();

-- ── Tilmelding ─────────────────────────────────────────────────────────────────────────

-- Ligaen låses, så to hold ikke kan få den sidste plads på samme tid.
CREATE OR REPLACE FUNCTION public.guard_league_team_signup()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_l public.leagues%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.status = OLD.status OR NEW.status <> 'ready') THEN
    RETURN NEW;
  END IF;
  SELECT * INTO v_l FROM public.leagues WHERE id = NEW.league_id FOR UPDATE;
  IF v_l.status <> 'registration' THEN
    RAISE EXCEPTION 'Ligaen er allerede gået i gang.';
  END IF;
  IF TG_OP = 'INSERT' AND v_l.max_teams > 0
     AND (SELECT count(*) FROM public.league_teams t WHERE t.league_id = NEW.league_id) >= v_l.max_teams THEN
    RAISE EXCEPTION 'Den sidste plads er lige blevet taget.';
  END IF;
  -- Man kan være spurgt af én og selv tilmelde et hold, men kun ende på ét.
  IF TG_OP = 'INSERT' AND EXISTS (
    SELECT 1 FROM public.league_teams t
    WHERE t.league_id = NEW.league_id AND t.status = 'pending' AND t.player2_id = NEW.player2_id
  ) THEN
    RAISE EXCEPTION 'Din makker er allerede spurgt af et andet hold i ligaen.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.league_teams t
    WHERE t.league_id = NEW.league_id AND t.id <> NEW.id
      AND (NEW.player1_id = t.player1_id OR (t.status = 'ready' AND NEW.player1_id = t.player2_id))
  ) THEN
    RAISE EXCEPTION '%', CASE WHEN TG_OP = 'INSERT' THEN 'Du er allerede på et hold i ligaen.' ELSE 'Din makker er kommet på et andet hold i ligaen.' END;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.league_teams t
    WHERE t.league_id = NEW.league_id AND t.id <> NEW.id
      AND (NEW.player2_id = t.player1_id OR (t.status = 'ready' AND NEW.player2_id = t.player2_id))
  ) THEN
    RAISE EXCEPTION '%', CASE WHEN TG_OP = 'INSERT' THEN 'Din makker er allerede på et hold i ligaen.' ELSE 'Du er allerede på et andet hold i ligaen. Afmeld det først.' END;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_league_team_signup ON public.league_teams;
CREATE TRIGGER trg_guard_league_team_signup
  BEFORE INSERT OR UPDATE OF status ON public.league_teams
  FOR EACH ROW EXECUTE FUNCTION public.guard_league_team_signup();

-- ── Start og fortryd start ─────────────────────────────────────────────────────────────

-- p_teams er det antal hold, man lige har sagt ja til at starte med. Hold, hvor makkeren ikke har
-- svaret, kommer ikke med og får det at vide.
CREATE OR REPLACE FUNCTION public.start_league(p_league_id uuid, p_teams integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_l public.leagues%ROWTYPE;
  v_system text;
  v_teams integer;
  v_div record;
  v_rounds integer;
  v_total integer := 0;
  v_ids uuid[];
  v_seeds integer[];
  n integer;
BEGIN
  SELECT * INTO v_l FROM public.leagues WHERE id = p_league_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'league_not_found');
  END IF;
  IF NOT public._league_is_host(v_l.created_by) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_host');
  END IF;
  IF v_l.status = 'active' THEN
    RETURN jsonb_build_object('success', true, 'already', true, 'rounds', v_l.total_rounds);
  END IF;
  IF v_l.status <> 'registration' THEN
    RETURN jsonb_build_object('success', false, 'error', 'league_completed');
  END IF;
  SELECT count(*) INTO v_teams FROM public.league_teams t WHERE t.league_id = p_league_id AND t.status = 'ready';
  IF v_teams < 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'too_few_teams');
  END IF;
  IF v_teams <> p_teams THEN
    RETURN jsonb_build_object('success', false, 'error', 'teams_changed');
  END IF;

  PERFORM public._league_notify(p_league_id, ARRAY[t.player1_id, t.player2_id], 'league_cancelled', 'Ligaen startede uden jeres hold',
    '"' || btrim(v_l.name) || '" er gået i gang. ' || t.name || ' kom ikke med, fordi ' || t.player2_name || ' ikke nåede at svare.')
  FROM public.league_teams t WHERE t.league_id = p_league_id AND t.status = 'pending';
  DELETE FROM public.league_teams t WHERE t.league_id = p_league_id AND t.status = 'pending';
  -- Rester fra en start, der gik galt i en ældre udgave af appen.
  DELETE FROM public.league_matches m WHERE m.league_id = p_league_id;

  -- De bedste i division 1. Der er mindst to hold i hver.
  UPDATE public.league_teams t SET division = d.nr, stopped = false
  FROM (
    SELECT x.id, ntile(least(greatest(coalesce(v_l.num_divisions, 1), 1), v_teams / 2)) OVER (ORDER BY x.elo_combined DESC, x.id) AS nr
    FROM public.league_teams x WHERE x.league_id = p_league_id
  ) d WHERE d.id = t.id;

  v_system := public._league_system(v_l.match_system);
  FOR v_div IN
    SELECT t.division, array_agg(t.id ORDER BY t.elo_combined DESC, t.id) AS ids
    FROM public.league_teams t WHERE t.league_id = p_league_id GROUP BY t.division ORDER BY t.division
  LOOP
    v_ids := v_div.ids;
    n := cardinality(v_ids);
    v_rounds := public._league_round_count(v_system, n);
    v_total := greatest(v_total, v_rounds);

    IF v_system = 'round_robin' THEN
      -- Alle mod alle: det første hold står fast, og resten rykker én plads hver runde.
      IF n % 2 = 1 THEN
        v_ids := v_ids || NULL::uuid;
        n := n + 1;
      END IF;
      FOR r IN 1 .. v_rounds LOOP
        FOR k IN 1 .. n / 2 LOOP
          PERFORM public._league_add_match(p_league_id, r, k, coalesce(v_ids[k], v_ids[n + 1 - k]), CASE WHEN v_ids[k] IS NOT NULL THEN v_ids[n + 1 - k] END);
        END LOOP;
        v_ids := v_ids[1:1] || v_ids[n:n] || v_ids[2:n - 1];
      END LOOP;
    ELSIF v_system = 'knockout' THEN
      -- Pladserne lægges, så de stærkeste først kan mødes til sidst: 1–8, 4–5, 2–7, 3–6.
      -- Er der ikke hold til alle pladser, går de stærkeste direkte videre.
      v_seeds := ARRAY[1];
      FOR r IN 1 .. v_rounds LOOP
        SELECT array_agg(x.seed ORDER BY s.o, x.o) INTO v_seeds
        FROM unnest(v_seeds) WITH ORDINALITY s(seed, o),
             LATERAL (VALUES (s.seed, 1), ((2 ^ r)::int + 1 - s.seed, 2)) x(seed, o);
      END LOOP;
      FOR k IN 1 .. cardinality(v_seeds) / 2 LOOP
        PERFORM public._league_add_match(p_league_id, 1, k, v_ids[v_seeds[2 * k - 1]], v_ids[v_seeds[2 * k]]);
      END LOOP;
    ELSE
      PERFORM public._league_swiss_round(p_league_id, v_div.division, 1);
    END IF;
  END LOOP;

  UPDATE public.leagues
  SET status = 'active', current_round = 1, total_rounds = v_total, completed_at = NULL, updated_at = now()
  WHERE id = p_league_id;
  PERFORM public._league_notify(p_league_id, public._league_player_ids(p_league_id), 'league_started', 'Ligaen er startet 🎾',
    '"' || btrim(v_l.name) || '" er i gang. Se, hvem I møder i runde 1, og aftal en dag.');
  RETURN jsonb_build_object('success', true, 'rounds', v_total, 'notices', public._league_new_notices(p_league_id));
END;
$function$;

-- Så længe ingen kamp er spillet: tilmeldingen åbner igen, og kampplanen forsvinder.
CREATE OR REPLACE FUNCTION public.undo_league_start(p_league_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_l public.leagues%ROWTYPE;
BEGIN
  SELECT * INTO v_l FROM public.leagues WHERE id = p_league_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'league_not_found');
  END IF;
  IF NOT public._league_is_host(v_l.created_by) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_host');
  END IF;
  IF v_l.status = 'registration' THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  IF v_l.status <> 'active' OR EXISTS (
    SELECT 1 FROM public.league_matches m WHERE m.league_id = p_league_id AND m.status = 'reported' AND m.team2_id IS NOT NULL
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'has_results');
  END IF;
  DELETE FROM public.league_matches WHERE league_id = p_league_id;
  UPDATE public.league_teams SET division = 1, stopped = false WHERE league_id = p_league_id;
  UPDATE public.leagues SET status = 'registration', current_round = 0, total_rounds = NULL, updated_at = now() WHERE id = p_league_id;
  PERFORM public._league_notify(p_league_id, public._league_player_ids(p_league_id), 'league_started', 'Ligaen er ikke startet alligevel',
    '"' || btrim(v_l.name) || '" er åben for tilmelding igen. I får besked, når den starter.');
  RETURN jsonb_build_object('success', true, 'notices', public._league_new_notices(p_league_id));
END;
$function$;

-- ── Resultater ─────────────────────────────────────────────────────────────────────────

-- Ret et resultat, der står der. I knockout flytter den nye vinder med ind i næste runde, hvis den
-- kamp ikke er spillet. Svaret er tomt, når det gik godt, og ellers grunden.
CREATE OR REPLACE FUNCTION public._league_change_result(p_match_id uuid, p_winner_id uuid, p_score text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_m public.league_matches%ROWTYPE;
  v_next public.league_matches%ROWTYPE;
  v_old uuid;
  v_other uuid;
  v_round integer;
BEGIN
  SELECT * INTO v_m FROM public.league_matches WHERE id = p_match_id FOR UPDATE;
  v_old := v_m.winner_id;
  IF v_old IS DISTINCT FROM p_winner_id
     AND public._league_system((SELECT l.match_system FROM public.leagues l WHERE l.id = v_m.league_id)) = 'knockout' THEN
    v_round := v_m.round_number;
    LOOP
      v_round := v_round + 1;
      SELECT * INTO v_next FROM public.league_matches m
      WHERE m.league_id = v_m.league_id AND m.round_number = v_round AND v_old IN (m.team1_id, m.team2_id)
      FOR UPDATE;
      EXIT WHEN NOT FOUND;
      v_other := CASE WHEN v_next.team1_id = v_old THEN v_next.team2_id ELSE v_next.team1_id END;
      IF (SELECT t.stopped FROM public.league_teams t WHERE t.id = p_winner_id)
         OR (v_next.status <> 'pending' AND NOT (v_next.winner_id = v_old AND v_next.score_text IS NULL
             AND (v_other IS NULL OR (SELECT t.stopped FROM public.league_teams t WHERE t.id = v_other)))) THEN
        RETURN 'next_round_played';
      END IF;
      UPDATE public.league_matches
      SET team1_id = CASE WHEN team1_id = v_old THEN p_winner_id ELSE team1_id END,
          team2_id = CASE WHEN team2_id = v_old THEN p_winner_id ELSE team2_id END,
          winner_id = CASE WHEN winner_id = v_old THEN p_winner_id ELSE winner_id END
      WHERE id = v_next.id;
      EXIT WHEN v_next.status = 'pending';
    END LOOP;
  END IF;
  UPDATE public.league_matches SET winner_id = p_winner_id, score_text = p_score WHERE id = p_match_id;
  RETURN NULL;
END;
$function$;

-- Holdene skriver selv resultatet ind. Den, der holder ligaen, kan skrive og rette alle, og kan give
-- et hold sejren uden score, når kampen ikke bliver spillet. Skriver begge hold det samme, er begge
-- glade. p_correct: ret det, der står. Det kan holdet, der skrev det ind, i et døgn.
CREATE OR REPLACE FUNCTION public.report_league_match(p_match_id uuid, p_winner_id uuid, p_score text DEFAULT NULL, p_correct boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_league_id uuid;
  v_l public.leagues%ROWTYPE;
  v_m public.league_matches%ROWTYPE;
  v_host boolean;
  v_mine public.league_teams%ROWTYPE;
  v_won public.league_teams%ROWTYPE;
  v_lost public.league_teams%ROWTYPE;
  v_score text := nullif(btrim(p_score), '');
  v_error text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  SELECT m.league_id INTO v_league_id FROM public.league_matches m WHERE m.id = p_match_id;
  -- Ligaen låses før kampen, i samme rækkefølge som alle andre ændringer.
  SELECT * INTO v_l FROM public.leagues WHERE id = v_league_id FOR UPDATE;
  SELECT * INTO v_m FROM public.league_matches WHERE id = p_match_id FOR UPDATE;
  IF v_m.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;
  v_host := public._league_is_host(v_l.created_by);
  SELECT * INTO v_mine FROM public.league_teams t WHERE t.id IN (v_m.team1_id, v_m.team2_id) AND v_uid IN (t.player1_id, t.player2_id) LIMIT 1;
  IF v_mine.id IS NULL AND NOT v_host THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_match');
  END IF;
  SELECT * INTO v_won FROM public.league_teams t WHERE t.id = p_winner_id AND t.id IN (v_m.team1_id, v_m.team2_id);
  SELECT * INTO v_lost FROM public.league_teams t WHERE t.id <> p_winner_id AND t.id IN (v_m.team1_id, v_m.team2_id);
  IF v_won.id IS NULL OR v_lost.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_winner');
  END IF;
  IF v_score IS NULL AND NOT v_host THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_score');
  END IF;
  v_error := CASE WHEN v_score IS NOT NULL THEN public._league_score_error(v_score) END;
  IF v_error IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'bad_score', 'message', v_error);
  END IF;

  IF v_m.status = 'reported' AND v_m.winner_id = p_winner_id
     AND public._league_score_winner_first(v_m.score_text) IS NOT DISTINCT FROM public._league_score_winner_first(v_score) THEN
    RETURN jsonb_build_object('success', true, 'already', true, 'round', v_l.current_round, 'status', v_l.status);
  END IF;

  IF v_m.status = 'reported' THEN
    IF NOT coalesce(p_correct, false) THEN
      RETURN jsonb_build_object('success', false, 'error', 'already_reported');
    END IF;
    IF NOT v_host AND NOT (v_m.reported_by IN (v_mine.player1_id, v_mine.player2_id)
        AND coalesce(v_m.reported_at, '-infinity') > now() - interval '24 hours') THEN
      RETURN jsonb_build_object('success', false, 'error', 'too_late');
    END IF;
    v_error := public._league_change_result(p_match_id, p_winner_id, v_score);
    IF v_error IS NOT NULL THEN
      RETURN jsonb_build_object('success', false, 'error', v_error);
    END IF;
  ELSE
    IF v_l.status <> 'active' THEN
      RETURN jsonb_build_object('success', false, 'error', 'league_not_active');
    END IF;
    IF v_m.round_number > v_l.current_round THEN
      RETURN jsonb_build_object('success', false, 'error', 'round_not_open');
    END IF;
    UPDATE public.league_matches
    SET winner_id = p_winner_id, score_text = v_score, status = 'reported', reported_by = v_uid, reported_at = now()
    WHERE id = p_match_id;
  END IF;

  PERFORM public._league_notify(v_l.id, ARRAY[v_won.player1_id, v_won.player2_id, v_lost.player1_id, v_lost.player2_id], 'result_confirmed',
    CASE WHEN v_m.status = 'reported' THEN 'Resultatet af jeres ligakamp er rettet' ELSE 'Jeres ligakamp har et resultat 🎾' END,
    'Runde ' || v_m.round_number || ': ' || v_won.name || ' vandt over ' || v_lost.name
      || coalesce(' (' || public._league_score_winner_first(v_score) || ')', ' uden kamp') || '.');
  SELECT * INTO v_l FROM public.leagues WHERE id = v_l.id;
  RETURN jsonb_build_object('success', true, 'round', v_l.current_round, 'status', v_l.status, 'notices', public._league_new_notices(v_l.id));
END;
$function$;

-- Samme rettelse fra admins egen side.
CREATE OR REPLACE FUNCTION public.admin_correct_league_match(p_match_id uuid, p_winner_id uuid, p_score_text text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_admin uuid := auth.uid();
  v_m public.league_matches%ROWTYPE;
  v_score text;
  v_error text;
BEGIN
  IF v_admin IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ikke logget ind');
  END IF;
  IF public.is_admin() IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Kun admin kan rette liga-resultater');
  END IF;
  IF p_match_id IS NULL OR p_winner_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Manglende kamp eller vinder');
  END IF;

  PERFORM 1 FROM public.leagues l WHERE l.id = (SELECT m.league_id FROM public.league_matches m WHERE m.id = p_match_id) FOR UPDATE;
  SELECT * INTO v_m
  FROM public.league_matches
  WHERE id = p_match_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Kamp ikke fundet');
  END IF;

  IF v_m.status <> 'reported' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Kun rapporterede kampe kan rettes her');
  END IF;

  IF p_winner_id NOT IN (v_m.team1_id, v_m.team2_id) AND NOT (v_m.team2_id IS NULL AND p_winner_id = v_m.team1_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vinder skal være et af holdene i kampen');
  END IF;

  v_score := nullif(btrim(p_score_text), '');
  IF v_score IS NOT NULL THEN
    v_error := public._league_score_error(v_score);
    IF v_error IS NOT NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', v_error);
    END IF;
  END IF;

  IF public._league_change_result(p_match_id, p_winner_id, v_score) IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vinderen har allerede spillet i næste runde, så vinderen kan ikke ændres. Scoren kan stadig rettes.');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'match_id', p_match_id,
    'league_id', v_m.league_id,
    'winner_id', p_winner_id,
    'score_text', v_score
  );
END;
$function$;

-- ── Et hold trækker sig ────────────────────────────────────────────────────────────────

-- Kampe, holdet mangler, tæller som en sejr for modstanderen. Er det de sidste i runden, kommer den
-- næste runde af sig selv (trg_league_next_round).
CREATE OR REPLACE FUNCTION public._league_stop_team(p_team_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_t public.league_teams%ROWTYPE;
  v_name text;
  v_host uuid;
  v_waiting uuid[];
BEGIN
  UPDATE public.league_teams SET stopped = true WHERE id = p_team_id RETURNING * INTO v_t;
  SELECT btrim(l.name), l.created_by INTO v_name, v_host FROM public.leagues l WHERE l.id = v_t.league_id;
  SELECT coalesce(array_agg(u), '{}') INTO v_waiting
  FROM public.league_matches m
  JOIN public.league_teams o ON o.id IN (m.team1_id, m.team2_id) AND o.id <> p_team_id
  CROSS JOIN LATERAL unnest(ARRAY[o.player1_id, o.player2_id]) u
  WHERE m.league_id = v_t.league_id AND m.status = 'pending' AND p_team_id IN (m.team1_id, m.team2_id);

  UPDATE public.league_matches
  SET status = 'reported', winner_id = CASE WHEN team1_id = p_team_id THEN team2_id ELSE team1_id END, score_text = NULL
  WHERE league_id = v_t.league_id AND status = 'pending' AND p_team_id IN (team1_id, team2_id);

  PERFORM public._league_notify(v_t.league_id, v_waiting, 'result_confirmed', v_t.name || ' har trukket sig',
    'Kampen mod dem i "' || v_name || '" tæller som en sejr til jer.');
  IF NOT v_host = ANY (v_waiting || v_t.player1_id || v_t.player2_id) THEN
    PERFORM public._league_notify(v_t.league_id, ARRAY[v_host], 'result_confirmed', v_t.name || ' har trukket sig',
      'De kampe, holdet manglede i "' || v_name || '", tæller som sejre til de andre hold.');
  END IF;
  PERFORM public._league_notify(v_t.league_id, ARRAY[v_t.player1_id, v_t.player2_id], 'league_cancelled', 'Jeres hold er ude af ligaen',
    v_t.name || ' er ikke længere med i "' || v_name || '". De kampe, I manglede, tæller som sejre til de andre hold.');
END;
$function$;

CREATE OR REPLACE FUNCTION public.withdraw_league_team(p_team_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_l public.leagues%ROWTYPE;
  v_t public.league_teams%ROWTYPE;
BEGIN
  SELECT * INTO v_l FROM public.leagues WHERE id = (SELECT t.league_id FROM public.league_teams t WHERE t.id = p_team_id) FOR UPDATE;
  SELECT * INTO v_t FROM public.league_teams WHERE id = p_team_id FOR UPDATE;
  IF v_uid IS NULL OR v_t.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'team_not_found');
  END IF;
  IF v_uid IS DISTINCT FROM v_t.player1_id AND v_uid IS DISTINCT FROM v_t.player2_id AND NOT public._league_is_host(v_l.created_by) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_host');
  END IF;
  IF v_t.stopped THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  IF v_l.status <> 'active' OR v_t.status <> 'ready' THEN
    RETURN jsonb_build_object('success', false, 'error', 'league_not_active');
  END IF;
  PERFORM public._league_stop_team(p_team_id);
  RETURN jsonb_build_object('success', true, 'notices', public._league_new_notices(v_l.id));
END;
$function$;

-- Slut før tid: kampe uden resultat tæller ikke med.
CREATE OR REPLACE FUNCTION public.complete_league(p_league_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_l public.leagues%ROWTYPE;
BEGIN
  SELECT * INTO v_l FROM public.leagues WHERE id = p_league_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'league_not_found');
  END IF;
  IF NOT public._league_is_host(v_l.created_by) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_host');
  END IF;
  IF v_l.status = 'registration' THEN
    RETURN jsonb_build_object('success', false, 'error', 'league_not_active');
  END IF;
  PERFORM public._league_complete(p_league_id);
  RETURN jsonb_build_object('success', true, 'notices', public._league_new_notices(p_league_id));
END;
$function$;

-- ── En konto bliver slettet ────────────────────────────────────────────────────────────

-- Som før, men et hold i en liga, der er i gang, trækker sig i stedet for at forsvinde midt i det hele.
CREATE OR REPLACE FUNCTION public._remove_player_keep_played(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  c_gone constant text := 'Slettet spiller';
  v_full_name text;
  v_keep uuid[];
  v_free uuid[];
  v_mids uuid[];
  v_match record;
  v_other uuid;
  v_left int;
  v_real int;
  v_missing int;
  v_new jsonb;
  v_notices jsonb := '[]'::jsonb;
  v_teams uuid[];
  v_team record;
BEGIN
  SELECT p.full_name INTO v_full_name FROM public.profiles p WHERE p.id = p_user_id;

  UPDATE public.league_matches SET reported_by = NULL WHERE reported_by = p_user_id;

  -- 2v2: spillet = bliver stående, ikke begyndt og oprettet af en anden = ledig plads, resten slettes.
  WITH mine AS (
    SELECT m.id,
           CASE
             WHEN m.status = 'completed' THEN 'keep'
             WHEN m.status IN ('open', 'full') AND m.creator_id IS DISTINCT FROM p_user_id THEN 'free'
             ELSE 'drop'
           END AS what
    FROM public.matches m
    WHERE m.creator_id = p_user_id
       OR EXISTS (SELECT 1 FROM public.match_players mp WHERE mp.match_id = m.id AND mp.user_id = p_user_id)
    ORDER BY m.id
    FOR UPDATE OF m
  )
  SELECT COALESCE(array_agg(id) FILTER (WHERE what = 'keep'), '{}'),
         COALESCE(array_agg(id) FILTER (WHERE what = 'free'), '{}'),
         COALESCE(array_agg(id) FILTER (WHERE what = 'drop'), '{}')
    INTO v_keep, v_free, v_mids
  FROM mine;

  UPDATE public.match_players
  SET user_id = NULL, user_name = c_gone, user_email = NULL, user_emoji = NULL
  WHERE user_id = p_user_id AND match_id = ANY (v_keep);

  UPDATE public.match_results SET
    team1_player1_name  = CASE WHEN team1_player1_id = p_user_id THEN c_gone ELSE team1_player1_name END,
    team1_player1_email = CASE WHEN team1_player1_id = p_user_id THEN NULL ELSE team1_player1_email END,
    team1_player1_id    = NULLIF(team1_player1_id, p_user_id),
    team1_player2_name  = CASE WHEN team1_player2_id = p_user_id THEN c_gone ELSE team1_player2_name END,
    team1_player2_email = CASE WHEN team1_player2_id = p_user_id THEN NULL ELSE team1_player2_email END,
    team1_player2_id    = NULLIF(team1_player2_id, p_user_id),
    team2_player1_name  = CASE WHEN team2_player1_id = p_user_id THEN c_gone ELSE team2_player1_name END,
    team2_player1_email = CASE WHEN team2_player1_id = p_user_id THEN NULL ELSE team2_player1_email END,
    team2_player1_id    = NULLIF(team2_player1_id, p_user_id),
    team2_player2_name  = CASE WHEN team2_player2_id = p_user_id THEN c_gone ELSE team2_player2_name END,
    team2_player2_email = CASE WHEN team2_player2_id = p_user_id THEN NULL ELSE team2_player2_email END,
    team2_player2_id    = NULLIF(team2_player2_id, p_user_id),
    submitted_by_email  = CASE WHEN submitted_by = p_user_id THEN NULL ELSE submitted_by_email END,
    submitted_by        = NULLIF(submitted_by, p_user_id),
    confirmed_by        = NULLIF(confirmed_by, p_user_id)
  WHERE match_id = ANY (v_keep);

  UPDATE public.matches SET creator_id = NULL WHERE creator_id = p_user_id AND id = ANY (v_keep);

  IF length(btrim(COALESCE(v_full_name, ''))) >= 2 THEN
    UPDATE public.notifications
    SET title = replace(title, btrim(v_full_name), c_gone), body = replace(body, btrim(v_full_name), c_gone)
    WHERE match_id = ANY (v_keep || v_free) AND user_id <> p_user_id;
  END IF;

  -- Pladsen bliver ledig. Samme regler som leave_match: ens egne gæster går med ud.
  FOR v_match IN
    SELECT m.id, coalesce(m.max_players, 4) AS max_players,
           coalesce(m.match_type, 'open') <> 'closed' AS is_open,
           coalesce(public.match_start_at(m.date, m.time) > now(), true) AS upcoming,
           public._match_when_text(m.date, m.time, m.court_name) AS when_text,
           (SELECT count(*) FROM public.match_players mp WHERE mp.match_id = m.id) AS players
    FROM public.matches m WHERE m.id = ANY (v_free)
  LOOP
    DELETE FROM public.match_players
    WHERE match_id = v_match.id AND (user_id = p_user_id OR (is_guest AND added_by = p_user_id));

    SELECT count(*), count(*) FILTER (WHERE user_id IS NOT NULL) INTO v_left, v_real
    FROM public.match_players WHERE match_id = v_match.id;

    IF v_real = 0 THEN
      UPDATE public.matches SET status = 'cancelled', current_players = 0, seeking_player = false
      WHERE id = v_match.id;
      CONTINUE;
    END IF;
    UPDATE public.matches SET status = 'open', current_players = v_left WHERE id = v_match.id;

    IF v_match.upcoming THEN
      v_new := '[]'::jsonb;
      v_missing := greatest(0, v_match.max_players - v_left);
      FOR v_other IN
        SELECT mp.user_id FROM public.match_players mp WHERE mp.match_id = v_match.id AND mp.user_id IS NOT NULL
      LOOP
        v_new := v_new || public._match_notice(
          v_other, v_match.id, 'En spiller har meldt afbud',
          v_match.when_text || '. I mangler nu ' || v_missing || CASE WHEN v_missing = 1 THEN ' spiller.' ELSE ' spillere.' END
        );
      END LOOP;
      IF v_match.players >= v_match.max_players AND v_match.is_open THEN
        v_new := v_new || public._notify_match_waitlist(v_match.id, v_match.when_text);
      END IF;
      -- Med kampens id, så admins app kan sende den samme besked til telefonen.
      SELECT v_notices || coalesce(jsonb_agg(n || jsonb_build_object('match_id', v_match.id)), '[]'::jsonb)
      INTO v_notices FROM jsonb_array_elements(v_new) n;
    END IF;
  END LOOP;

  -- Ens egne kommende kampe slettes. match_id er tomt, for ellers forsvandt beskeden med kampen.
  INSERT INTO public.notifications (user_id, type, title, body, read)
  SELECT mp.user_id, 'match_cancelled', 'Kamp aflyst ❌',
         public._match_when_text(m.date, m.time, m.court_name) || '. Opretteren er ikke længere på PadelMakker.', false
  FROM public.matches m
  JOIN public.match_players mp ON mp.match_id = m.id
  WHERE m.id = ANY (v_mids) AND m.status IN ('open', 'full')
    AND coalesce(public.match_start_at(m.date, m.time) > now(), true)
    AND mp.user_id IS NOT NULL AND mp.user_id <> p_user_id;

  DELETE FROM public.match_results WHERE match_id = ANY (v_mids);
  DELETE FROM public.match_players WHERE match_id = ANY (v_mids);
  DELETE FROM public.matches WHERE id = ANY (v_mids);

  UPDATE public.matches SET started_by = NULL WHERE started_by = p_user_id;
  DELETE FROM public.elo_history WHERE user_id = p_user_id;
  DELETE FROM public.notifications WHERE user_id = p_user_id;
  DELETE FROM public.messages WHERE sender_id = p_user_id OR receiver_id = p_user_id;
  DELETE FROM public.user_blocks WHERE blocker_id = p_user_id OR blocked_id = p_user_id;
  DELETE FROM public.user_reports WHERE reporter_id = p_user_id OR reported_id = p_user_id OR resolved_by = p_user_id;
  DELETE FROM public.push_subscriptions WHERE user_id = p_user_id;

  -- Americano/Mexicano: det, der er spillet, bliver stående. Før forsvandt de spillede runder
  -- også for de andre, når en deltager slettede sin konto midt i en turnering.
  INSERT INTO public.notifications (user_id, type, title, body, entity_type, entity_id, read)
  SELECT ap.user_id, 'americano_cancelled', 'Americano/Mexicano aflyst',
         '"' || coalesce(nullif(btrim(t.name), ''), CASE t.format WHEN 'mexicano' THEN 'Mexicano' ELSE 'Americano' END)
             || '" er slettet, fordi opretteren ikke længere er på PadelMakker.',
         'americano', t.id, false
  FROM public.americano_tournaments t
  JOIN public.americano_participants ap ON ap.tournament_id = t.id
  WHERE t.creator_id = p_user_id AND t.status = 'registration'
    AND coalesce(public.match_start_at(t.tournament_date, t.time_slot) > now(), true)
    AND ap.user_id IS NOT NULL AND ap.user_id <> p_user_id;
  DELETE FROM public.americano_tournaments WHERE creator_id = p_user_id AND status <> 'completed';
  UPDATE public.americano_tournaments SET creator_id = NULL WHERE creator_id = p_user_id;
  UPDATE public.americano_participants ap
  SET user_id = NULL, display_name = c_gone
  FROM public.americano_tournaments t
  WHERE t.id = ap.tournament_id AND t.status IN ('playing', 'completed') AND ap.user_id = p_user_id;
  DELETE FROM public.americano_participants WHERE user_id = p_user_id;

  -- Liga: hold med spillede kampe og hold i en liga, der er i gang, bliver stående. Andre hold
  -- forsvinder med kontoen som før.
  SELECT array_agg(t.id) INTO v_teams FROM public.league_teams t WHERE p_user_id IN (t.player1_id, t.player2_id) AND t.status = 'ready';
  UPDATE public.league_teams t SET
    name           = public._team_name_without_player(t.name, v_full_name),
    player1_name   = CASE WHEN t.player1_id = p_user_id THEN c_gone ELSE t.player1_name END,
    player1_avatar = CASE WHEN t.player1_id = p_user_id THEN NULL ELSE t.player1_avatar END,
    player1_id     = NULLIF(t.player1_id, p_user_id),
    player2_name   = CASE WHEN t.player2_id = p_user_id THEN c_gone ELSE t.player2_name END,
    player2_avatar = CASE WHEN t.player2_id = p_user_id THEN NULL ELSE t.player2_avatar END,
    player2_id     = NULLIF(t.player2_id, p_user_id)
  WHERE (t.player1_id = p_user_id OR t.player2_id = p_user_id)
    AND (EXISTS (
      SELECT 1 FROM public.league_matches lm
      WHERE (lm.team1_id = t.id OR lm.team2_id = t.id) AND lm.status = 'reported'
    ) OR EXISTS (SELECT 1 FROM public.leagues l WHERE l.id = t.league_id AND l.status = 'active' AND t.status = 'ready'));
  -- Er ligaen i gang, er holdet ude, så de andre ikke venter på en kamp, der aldrig bliver spillet.
  FOR v_team IN
    SELECT t.id, t.league_id FROM public.league_teams t
    JOIN public.leagues l ON l.id = t.league_id AND l.status = 'active'
    WHERE t.id = ANY (v_teams) AND NOT t.stopped
    ORDER BY t.league_id
  LOOP
    PERFORM 1 FROM public.leagues l WHERE l.id = v_team.league_id FOR UPDATE;
    PERFORM public._league_stop_team(v_team.id);
    v_notices := v_notices || public._league_new_notices(v_team.league_id);
  END LOOP;
  UPDATE public.leagues SET created_by = NULL WHERE created_by = p_user_id;

  IF to_regclass('public.league_participants') IS NOT NULL THEN EXECUTE 'DELETE FROM public.league_participants WHERE user_id = $1' USING p_user_id; END IF;
  IF to_regclass('public.bookings') IS NOT NULL THEN EXECUTE 'DELETE FROM public.bookings WHERE user_id = $1' USING p_user_id; END IF;
  IF to_regclass('public.court_slots') IS NOT NULL THEN EXECUTE 'UPDATE public.court_slots SET booked_by = NULL WHERE booked_by = $1' USING p_user_id; END IF;

  RETURN jsonb_build_object(
    'deleted_matches', cardinality(v_mids),
    'kept_matches', cardinality(v_keep),
    'freed_matches', cardinality(v_free),
    'notices', v_notices
  );
END;
$function$;

-- ── 2v2 ────────────────────────────────────────────────────────────────────────────────

-- Kampen blev startet for tidligt: en spiller kom ikke, eller holdene er sat forkert. Alle fire må,
-- så længe der ikke er skrevet et resultat ind.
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
      started_by = NULL, started_at = NULL, current_players = v_players
  WHERE id = p_match_id;
  RETURN jsonb_build_object('success', true);
END;
$function$;

-- Et resultat er afvist eller rettet, så det rigtige skal kunne skrives ind bagefter.
CREATE OR REPLACE FUNCTION public.trg_match_result_rejected()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.matches SET result_rejected_at = now() WHERE id = OLD.match_id AND status = 'in_progress';
  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS trg_match_results_rejected ON public.match_results;
CREATE TRIGGER trg_match_results_rejected
  AFTER DELETE ON public.match_results
  FOR EACH ROW WHEN (OLD.confirmed IS NOT TRUE) EXECUTE FUNCTION public.trg_match_result_rejected();

CREATE OR REPLACE FUNCTION public.expire_abandoned_in_progress_matches()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_count integer := 0;
BEGIN
  UPDATE public.matches mt
  SET status = 'cancelled',
      seeking_player = false
  WHERE (mt.status = 'in_progress' OR (mt.status IN ('open', 'full') AND (SELECT count(*) FROM public.match_players mp WHERE mp.match_id = mt.id) >= 4))
    -- To døgn fra kampen, eller fra resultatet sidst blev afvist.
    AND greatest(public.match_end_at(mt.date, mt.time, mt.time_end), mt.result_rejected_at) < now() - interval '48 hours'
    AND NOT EXISTS (SELECT 1 FROM public.match_results r WHERE r.match_id = mt.id);

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;

-- "Slet kamp" for opretteren. Før var det tre kald fra telefonen (besked, spillere ud, kampen aflyst):
-- røg nettet undervejs, fik de andre at vide, at kampen var aflyst, mens den stadig stod der.
CREATE OR REPLACE FUNCTION public.cancel_open_match(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_match public.matches%ROWTYPE;
  v_name text;
  v_body text;
  v_other uuid;
  v_notices jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  IF v_uid IS NULL OR v_match.creator_id IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_creator');
  END IF;
  IF lower(coalesce(v_match.status, 'open')) = 'cancelled' THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  IF EXISTS (SELECT 1 FROM public.match_results r WHERE r.match_id = p_match_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'has_result');
  END IF;
  IF lower(coalesce(v_match.status, 'open')) NOT IN ('open', 'full') THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_started');
  END IF;

  SELECT split_part(btrim(coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(p.name), ''), '')), ' ', 1)
  INTO v_name FROM public.profiles p WHERE p.id = v_uid;
  v_body := coalesce(nullif(v_name, ''), 'Opretteren') || ' har aflyst kampen '
    || public._match_when_text(v_match.date, v_match.time, v_match.court_name) || '.';

  FOR v_other IN
    SELECT mp.user_id FROM public.match_players mp
    WHERE mp.match_id = p_match_id AND mp.user_id IS NOT NULL AND mp.user_id <> v_uid
  LOOP
    PERFORM public._insert_system_notification(v_other, 'match_cancelled', 'Kamp aflyst ❌', v_body, p_match_id);
    v_notices := v_notices || jsonb_build_array(jsonb_build_object(
      'user_id', v_other, 'type', 'match_cancelled', 'title', 'Kamp aflyst ❌', 'body', v_body, 'match_id', p_match_id));
  END LOOP;

  DELETE FROM public.match_players WHERE match_id = p_match_id;
  UPDATE public.matches SET status = 'cancelled', current_players = 0, seeking_player = false WHERE id = p_match_id;
  RETURN jsonb_build_object('success', true, 'notices', v_notices);
END;
$function$;

-- ── Hvem må hvad ───────────────────────────────────────────────────────────────────────

-- ---------------------------------------------------------------------------------------------
-- ELO kræver fire brugere: kampen ligger fast, når resultatet er skrevet
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_match_result_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status text;
  v_team1 uuid[];
  v_team2 uuid[];
BEGIN
  -- SECURITY DEFINER-funktioner koerer som ejeren og skal kunne alt.
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF public.is_admin() THEN
    RETURN NEW;
  END IF;

  SELECT lower(coalesce(m.status, 'open')) INTO v_status
  FROM public.matches m WHERE m.id = NEW.match_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kampen findes ikke længere';
  END IF;
  IF v_status IN ('completed', 'cancelled') THEN
    RAISE EXCEPTION 'Kampen er allerede afsluttet eller aflyst';
  END IF;
  -- Holdene ligger først fast, når kampen er startet.
  IF v_status <> 'in_progress' THEN
    RAISE EXCEPTION 'Kampen skal startes, før resultatet kan skrives ind';
  END IF;

  -- Gaester har ingen konto (user_id er tom) og staar som NULL.
  SELECT array_agg(mp.user_id ORDER BY mp.joined_at NULLS LAST, mp.id)
  INTO v_team1 FROM public.match_players mp WHERE mp.match_id = NEW.match_id AND mp.team = 1;
  SELECT array_agg(mp.user_id ORDER BY mp.joined_at NULLS LAST, mp.id)
  INTO v_team2 FROM public.match_players mp WHERE mp.match_id = NEW.match_id AND mp.team = 2;

  NEW.team1_player1_id := v_team1[1];
  NEW.team1_player2_id := v_team1[2];
  NEW.team2_player1_id := v_team2[1];
  NEW.team2_player2_id := v_team2[2];
  NEW.confirmed := false;
  NEW.confirmed_by := NULL;
  NEW.created_at := now();
  RETURN NEW;
END;
$function$;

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

CREATE OR REPLACE FUNCTION public.add_match_guest(p_match_id uuid, p_name text, p_team integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_match public.matches%ROWTYPE;
  v_name text := left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 40);
  v_t1 int;
  v_t2 int;
  v_team int;
  v_id uuid;
  v_adder text;
  v_full boolean;
  v_uid uuid;
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF public.is_banned() THEN
    RETURN jsonb_build_object('success', false, 'error', 'banned');
  END IF;
  IF v_name = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'missing_name');
  END IF;
  PERFORM public._rpc_rate_limit_or_raise('add_match_guest', 20, 3600);

  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;
  IF lower(coalesce(v_match.status, 'open')) <> 'open' THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_open');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.match_players mp WHERE mp.match_id = p_match_id AND mp.user_id = v_caller
  ) AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_match');
  END IF;
  -- I en lukket kamp bestemmer opretteren, hvem der er med.
  IF lower(coalesce(v_match.match_type, 'open')) = 'closed'
     AND v_match.creator_id IS DISTINCT FROM v_caller AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_creator');
  END IF;

  SELECT count(*) FILTER (WHERE team = 1), count(*) FILTER (WHERE team = 2)
  INTO v_t1, v_t2 FROM public.match_players WHERE match_id = p_match_id;
  v_team := CASE
    WHEN p_team IN (1, 2) THEN p_team
    WHEN v_t1 <= v_t2 THEN 1
    ELSE 2
  END;
  IF (v_team = 1 AND v_t1 >= 2) OR (v_team = 2 AND v_t2 >= 2) THEN
    v_team := 3 - v_team;
  END IF;
  IF (v_team = 1 AND v_t1 >= 2) OR (v_team = 2 AND v_t2 >= 2) THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_full');
  END IF;

  INSERT INTO public.match_players (match_id, user_id, user_name, user_emoji, team, is_guest, added_by)
  VALUES (p_match_id, NULL, v_name, NULL, v_team, true, v_caller)
  RETURNING id INTO v_id;

  IF v_team = 1 THEN v_t1 := v_t1 + 1; ELSE v_t2 := v_t2 + 1; END IF;
  v_full := v_t1 >= 2 AND v_t2 >= 2;
  UPDATE public.matches
  SET status = CASE WHEN v_full THEN 'full' ELSE 'open' END,
      current_players = v_t1 + v_t2,
      seeking_player = CASE WHEN v_full THEN false ELSE seeking_player END
  WHERE id = p_match_id;

  SELECT coalesce(nullif(split_part(btrim(coalesce(full_name, name, '')), ' ', 1), ''), 'En spiller')
  INTO v_adder FROM public.profiles WHERE id = v_caller;

  FOR v_uid IN
    SELECT mp.user_id FROM public.match_players mp
    WHERE mp.match_id = p_match_id AND mp.user_id IS NOT NULL AND mp.user_id <> v_caller
  LOOP
    IF v_full THEN
      PERFORM public._insert_system_notification(
        v_uid, 'match_full', 'Kampen er fuld',
        v_adder || ' har sat ' || v_name || ' på som gæst, så nu er I fire. Kampen tæller ikke i ELO.', p_match_id);
    ELSIF v_uid = v_match.creator_id THEN
      PERFORM public._insert_system_notification(
        v_uid, 'match_join', 'Der er sat en gæst på din kamp',
        v_adder || ' har sat ' || v_name || ' på som gæst. Kampen tæller ikke i ELO.', p_match_id);
    END IF;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'id', v_id, 'team', v_team, 'is_full', v_full,
                            'current_players', v_t1 + v_t2);
END;
$function$;

REVOKE ALL ON FUNCTION public._league_is_host(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._league_system(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._league_round_count(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._league_score_winner_first(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._league_standing(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._league_add_match(uuid, integer, integer, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._league_pair(uuid[], text[], integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._league_swiss_round(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._league_notify(uuid, uuid[], text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._league_new_notices(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._league_player_ids(uuid, integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._league_complete(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._league_next_round(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_league_next_round() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_league_team_signup() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.start_league(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.undo_league_start(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._league_change_result(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.report_league_match(uuid, uuid, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._league_stop_team(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.withdraw_league_team(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_league(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.undo_match_start(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_open_match(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.trg_match_result_rejected() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_league(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.undo_league_start(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.report_league_match(uuid, uuid, text, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_league_team(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.complete_league(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.undo_match_start(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_open_match(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
