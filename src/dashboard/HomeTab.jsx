import { Suspense, useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { DateTime } from 'luxon';
import { useAuth } from '../lib/AuthContext';
import { theme } from '../lib/platformTheme';
import { resolveDisplayName } from '../lib/platformUtils';
import { supabase } from '../lib/supabase';
import { fetchCourtsCached } from '../lib/courtsCache';
import { ChevronRight, UserPlus } from 'lucide-react';
import '../styles/home.css';

import { FIRST_DAYS, homeFromYmd, homeMatchStep } from '../lib/homeUpcoming';
import { useNowHour } from '../lib/useToday';
import { isPastSlot } from '../lib/inviteMatchState';
import { scoreSeenFrom } from '../lib/matchResultScore';
import { AvatarCircle, AvatarImage } from '../components/AvatarCircle';
import { ScreenHeader } from '../components/ScreenHeader';
import { HomeGhost, HOME_MAKKERE_HEIGHT } from '../components/HomeGhost';
import { HomeNyt } from '../components/HomeNyt';
import { EmailConfirmReminder } from '../components/EmailConfirmReminder';

import { PlayerProfileModal } from './PlayerProfileModal';
import { HOME_FEED_CACHE_TTL_MS } from '../lib/platformConstants';
import { preloadable } from '../lib/preloadable';
import { useScreenState } from '../lib/screenCache';
import { formatMatchLevelRangeLabel, profilePlaytomicLevel, eloRangeToLevelRange } from '../lib/padelLevelUtils';
import { parseMatchLevelRange } from '../lib/matchLevelRange';
import { dayAndTimeDa, relativeDayLabelDa, copenhagenTodayYmd } from '../lib/matchDisplayUtils';
import { NYT_MIN, pickNyt } from '../lib/homeNyt';
import { fetchDmHiddenUserIds } from '../lib/userModeration';
import { canonicalAppRegion, otherRegionLabel, regionDisplayLabel, APP_REGIONS } from '../lib/appRegions';
import { resolveAmericanoCourtName } from '../features/americano/americanoDisplayUtils';
import { createNotification } from '../lib/notifications';
import { joinAnswerNotice } from '../lib/matchJoinNotice';
import { playerChatSearch, playerChatState } from '../lib/playerChat';
import { PushNudge } from '../components/PushNudge';
import { ActiveSeekingOnboardingPrompt } from '../components/ActiveSeekingOnboardingPrompt';
import { PlayIntentPanel } from '../components/PlayIntentPanel';
import { LevelCheckCard } from '../components/LevelCheckCard';
import { GrowthCampaignBanner } from '../components/GrowthCampaignBanner';
import { useMediaQuery, DESKTOP_TWO_COLUMN_QUERY } from '../lib/useMediaQuery';
import { statsFromEloHistoryRows, useProfileEloBundle } from '../lib/eloHistoryUtils';
import { MATCH_PLAYERS_SAFE_SELECT, fetchProfilesByIdMap } from '../lib/profileQueries';
import { nameInitials } from '../lib/nameInitials';
import { isAvatarUrl } from '../lib/avatarUpload';
import { isDefaultAvatar } from '../components/PadelRacketIcon';
import { sharePadelMatch, shareInviteFriendToApp } from '../lib/shareUtils';
import { shareResultToastMessage } from '../lib/shareFeedback';
import { leagueRanking } from '../lib/ligaSchedule';
import { namesText } from '../lib/americanoPlayers.js';
import { americanoPointsPerMatch, americanoStandings, americanoWinners } from '../lib/americanoStandings.js';
import { mapUserFacingError, REFRESH_FAILED_TOAST } from '../lib/userFacingErrors';
import { countLabel } from '../lib/danishCount';
import { ErrorState } from '../components/ScreenState';

// Hentes kun, når der ingen kamp er på vej.
const HomeFreeCourtsLazy = preloadable(() => import('../components/HomeFreeCourts'), (m) => m.default);
const HomeMakkereLazy = preloadable(() => import('../components/HomeMakkere'), (m) => m.default);

const HOME_FEED_CACHE_BY_USER = new Map();

/** Sted for kampen eller turneringen: bane-navn, eller opretterens region når bane ikke er valgt. */
function openMatchLocationChipLabel(court, creatorArea) {
  const c = String(court || '').trim();
  const unset =
    !c || c.toLowerCase() === 'bane ikke valgt' || c === 'Bane ikke valgt endnu' || c === 'Ukendt bane';
  if (!unset) return c;
  const area = String(creatorArea || '').trim();
  if (!area) return null;
  return regionDisplayLabel(area) || area;
}

function homeDayMonBadge(ymd) {
  if (!ymd) return { top: '–', bottom: '' };
  const d = new Date(`${ymd}T00:00:00`);
  if (Number.isNaN(d.getTime())) return { top: '–', bottom: '' };
  return {
    top: d.toLocaleDateString('da-DK', { day: 'numeric' }).replace('.', ''),
    bottom: d.toLocaleDateString('da-DK', { month: 'short' }).replace('.', ''),
  };
}

/**
 * "2v2 · Padelhuset Aars", men ikke "Mexicano · Mexicano i Nørresundby": formatet står
 * kun foran, når navnet ikke allerede siger det.
 */
function homeRowLabel(it) {
  const name = String(it.titleText || '').toLowerCase();
  const tag = String(it.tag || '').toLowerCase();
  if (tag && name.includes(tag)) return it.title;
  return <>{it.tag} · {it.title}</>;
}

/** Linjen under navnet på "Din næste kamp". Klokken står allerede i overskriften, så den gentages ikke. */
function homeNextSub(it) {
  return it.when ? String(it.subtitle || '').replace(/^Kl\. \d{2}:\d{2}(:\d{2})?( · |$)/, '') : it.subtitle;
}

/** Brugerens kommende 2v2, turneringer og ligakampe — køres parallelt med aktivitetsfeed. */
async function fetchHomeUpcomingItems(userId) {
  const today = copenhagenTodayYmd();
  const [mRes, amRes, ltRes] = await Promise.all([
    supabase.from('match_players')
      .select('matches!inner(id, date, time, time_end, court_name, status, current_players, max_players, level_range, live_sets, match_results(id))')
      .eq('user_id', userId)
      .gte('matches.date', homeFromYmd())
      .in('matches.status', ['open', 'full', 'in_progress'])
      .limit(60),
    supabase.from('americano_participants')
      .select('accepted, americano_tournaments!inner(id, name, tournament_date, time_slot, status, format)')
      .eq('user_id', userId)
      .gte('americano_tournaments.tournament_date', homeFromYmd(FIRST_DAYS))
      .in('americano_tournaments.status', ['registration', 'playing'])
      .limit(60),
    supabase.from('league_teams')
      .select('id, name, league_id, leagues!inner(id, name, status, current_round)')
      .or(`player1_id.eq.${userId},player2_id.eq.${userId}`)
      .eq('status', 'ready'),
  ]);
  if (mRes.error) throw mRes.error;
  if (amRes.error) throw amRes.error;
  if (ltRes.error) throw ltRes.error;

  const items = [];

  for (const r of (mRes.data || [])) {
    const m = r.matches;
    if (!m) continue;
    // Er I fire, siger mærket, hvad der skal ske nu (ejeren 22. dec. 2026).
    const step = homeMatchStep(m);
    if (!step) continue;
    const statusLabel = step.label;
    const statusTone = m.status === 'in_progress' ? theme.text : m.status === 'full' ? theme.textMid : theme.green;
    const statusBg = m.status === 'in_progress' ? theme.surfaceMuted : m.status === 'full' ? theme.surfaceMuted : theme.greenBg;
    const players = (m.current_players != null && m.max_players != null) ? `${m.current_players}/${m.max_players} spillere` : '';
    items.push({
      key: `m-${m.id}`, kind: 'match', when: dayAndTimeDa(m.date, m.time), tone: statusTone, bg: statusBg, badge: homeDayMonBadge(m.date), sortKey: `${step.late ? 'x-' : ''}${m.date} ${m.time || ''}`,
      title: <strong style={{ fontWeight: 700 }}>{m.court_name || 'Padelkamp'}</strong>, titleText: m.court_name || 'Padelkamp', tag: '2v2',
      statusLabel,
      kicker: step.kicker,
      subtitle: [m.time ? `Kl. ${m.time}` : null, players].filter(Boolean).join(' · '),
      target: { tab: 'kampe', search: `focus=${encodeURIComponent(String(m.id))}` },
      match: m,
    });
  }

  for (const r of (amRes.data || [])) {
    const t = r.americano_tournaments;
    // En turnering, der er i gang hen over midnat, bliver stående. En, der aldrig gik i gang, gør ikke.
    if (!t || (t.status !== 'playing' && String(t.tournament_date || '') < today)) continue;
    const fmt = String(t.format || '').toLowerCase() === 'mexicano' ? 'Mexicano' : 'Americano';
    // Du står på listen, fordi du er tilmeldt: "Tilmeldt" før start, "I gang" når den spilles.
    // Har opretteren sat dig på, skal du selv svare først.
    const statusLabel = t.status === 'playing' ? 'I gang' : r.accepted === false ? 'Er du med?' : 'Tilmeldt';
    items.push({
      key: `am-${t.id}`, kind: 'americano', when: dayAndTimeDa(t.tournament_date, t.time_slot), tone: theme.warm, bg: theme.warmBg, badge: homeDayMonBadge(t.tournament_date), sortKey: `${t.tournament_date} ${t.time_slot || ''}`,
      title: <strong style={{ fontWeight: 700 }}>{t.name || fmt}</strong>, titleText: t.name || fmt, tag: fmt,
      statusLabel,
      subtitle: t.time_slot ? `Kl. ${t.time_slot}` : 'Planlagt',
      target: { tab: 'kampe', search: `format=americano&focus=${encodeURIComponent(String(t.id))}` },
    });
  }

  const myTeams = (ltRes.data || []).filter((t) => t.leagues && t.leagues.status !== 'completed');
  if (myTeams.length) {
    const leagueIds = [...new Set(myTeams.map((t) => t.league_id))];
    const myTeamIds = new Set(myTeams.map((t) => t.id));
    const [lmRes, allTeamsRes] = await Promise.all([
      supabase.from('league_matches').select('id, league_id, round_number, team1_id, team2_id, status').in('league_id', leagueIds).eq('status', 'pending'),
      supabase.from('league_teams').select('id, name, league_id').in('league_id', leagueIds),
    ]);
    const teamName = new Map((allTeamsRes.data || []).map((t) => [t.id, t.name]));
    const leagueName = new Map(myTeams.map((t) => [t.league_id, t.leagues?.name]));
    const roundNow = new Map(myTeams.map((t) => [t.league_id, Number(t.leagues?.current_round) || Infinity]));
    for (const lm of (lmRes.data || [])) {
      const involvesMe = myTeamIds.has(lm.team1_id) || myTeamIds.has(lm.team2_id);
      // I "alle mod alle" ligger alle runder klar fra start. Kun den runde, I er i, kan spilles nu.
      if (!involvesMe || Number(lm.round_number) > roundNow.get(lm.league_id)) continue;
      const oppId = myTeamIds.has(lm.team1_id) ? lm.team2_id : lm.team1_id;
      items.push({
        key: `lm-${lm.id}`, kind: 'liga', tone: theme.text, bg: theme.surfaceMuted, badge: { top: `R${lm.round_number ?? '?'}`, bottom: 'LIGA' }, sortKey: `zzzz-${lm.round_number ?? 0}`,
        title: <strong style={{ fontWeight: 700 }}>{leagueName.get(lm.league_id) || 'Ligakamp'}</strong>, titleText: leagueName.get(lm.league_id) || 'Ligakamp', tag: 'Liga',
        statusLabel: `Runde ${lm.round_number ?? '?'}`,
        subtitle: oppId && teamName.get(oppId) ? `mod ${teamName.get(oppId)}` : 'Kommende kamp',
        target: { tab: 'kampe', search: `format=liga&focus=${encodeURIComponent(String(lm.league_id))}` },
      });
    }
  }

  items.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  const list = items.slice(0, 5);
  // Din næste kamp viser, hvem der er med, og hvor mange der mangler (H-designet).
  const next = list[0];
  if (next?.kind === 'match' && next.match?.id) {
    next.roster = await fetchHomeNextRoster(next.match.id, userId);
  }
  return list;
}

/**
 * Spillerne i din næste 2v2-kamp: dig først, så de andre i den rækkefølge, de meldte
 * sig til. Fejler hentningen, vises kortet bare uden spillere (null).
 */
async function fetchHomeNextRoster(matchId, userId) {
  try {
    const { data, error } = await supabase
      .from('match_players')
      .select(MATCH_PLAYERS_SAFE_SELECT)
      .eq('match_id', matchId);
    if (error) throw error;
    const rows = [...(data || [])].sort((a, b) => String(a.joined_at || '').localeCompare(String(b.joined_at || '')));
    const byId = await fetchProfilesByIdMap(rows.map((r) => r.user_id));
    const players = rows.map((r) => {
      const p = byId[String(r.user_id)];
      return {
        id: String(r.user_id || r.id),
        name: String(p?.full_name || p?.name || r.user_name || '').trim() || 'Spiller',
        avatar: p?.avatar ?? r.user_emoji ?? null,
        isMe: String(r.user_id) === String(userId),
      };
    });
    players.sort((a, b) => Number(b.isMe) - Number(a.isMe));
    return players;
  } catch (e) {
    console.warn('home: spillere i næste kamp', e?.message || e);
    return null;
  }
}

/**
 * "Ranglisten i Nordjylland" paa Hjem: tre raekker omkring dig (H-Hjem2). Samme regel som
 * Ranglisten "Alle tider": kun spillere med kampe, sorteret efter ELO. Har du ikke spillet
 * endnu, vises top 3 i din landsdel.
 */
async function fetchHomeRegionRanking({ userId, area, myElo, ranked }) {
  const select = 'id, full_name, name, elo_rating, games_played';
  const inArea = () => supabase.from('profiles').select(select).eq('area', area).gt('games_played', 0);
  const toRow = (p, rank) => ({
    id: String(p.id),
    name: String(p.full_name || p.name || '').trim() || 'Spiller',
    elo: Math.round(Number(p.elo_rating) || 1000),
    rank,
    isMe: false,
  });
  if (!ranked) {
    const { data, error } = await inArea()
      .neq('id', userId)
      .order('elo_rating', { ascending: false })
      .order('id', { ascending: true })
      .limit(3);
    if (error) throw error;
    return { rows: (data || []).map((p, i) => toRow(p, i + 1)), ranked: false };
  }
  const [countRes, aboveRes, belowRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('area', area)
      .gt('games_played', 0)
      .gt('elo_rating', myElo)
      .neq('id', userId),
    // Den lige over dig (laveste ELO over din) og de to lige under.
    inArea().gt('elo_rating', myElo).neq('id', userId)
      .order('elo_rating', { ascending: true }).order('id', { ascending: false }).limit(1),
    inArea().lte('elo_rating', myElo).neq('id', userId)
      .order('elo_rating', { ascending: false }).order('id', { ascending: true }).limit(2),
  ]);
  if (countRes.error) throw countRes.error;
  if (aboveRes.error) throw aboveRes.error;
  if (belowRes.error) throw belowRes.error;
  const myRank = (countRes.count ?? 0) + 1;
  const me = { id: String(userId), name: 'Dig', elo: myElo, rank: myRank, isMe: true, note: '' };
  const above = aboveRes.data?.[0] ? toRow(aboveRes.data[0], myRank - 1) : null;
  const below = (belowRes.data || []).map((p, i) => toRow(p, myRank + 1 + i));
  if (above) {
    const gap = above.elo - myElo;
    if (gap > 0) me.note = `${gap} point fra nr. ${above.rank}`;
  }
  return { rows: above ? [above, me, ...below.slice(0, 1)] : [me, ...below.slice(0, 2)], ranked: true };
}

export function HomeTab({ user, setTab, showToast, tourForceNotificationOpen = false, deferOnboardingPrompt = false }) {
  const { user: authUser } = useAuth();
  // Computer: to kolonner (dine kampe og aktivitet til venstre, overblik til højre).
  const homeTwoColumns = useMediaQuery(DESKTOP_TWO_COLUMN_QUERY);
  // Dine tal (ELO, kampe, sejre) hentes som på Profil: fra kamphistorikken, ellers fra
  // profilen. Så står der det samme tal på Hjem og Profil (ejeren 16. dec. 2026).
  const homeEloSyncKey = `${user?.elo_rating}|${user?.games_played}|${user?.games_won}`;
  const { bundleLoading: homeBundleLoading, profileFresh: homeProfileFresh, ratedRows: homeRatedRows } = useProfileEloBundle(user?.id, homeEloSyncKey);
  const homeHistStats = useMemo(() => statsFromEloHistoryRows(homeRatedRows, homeProfileFresh), [homeRatedRows, homeProfileFresh]);

  // Ranglisten i din landsdel (tre raekker omkring dig). Hentes, naar dine tal er klar,
  // saa din ELO er den samme som i tal-striben og paa Ranglisten.
  const homeArea = String(user?.area || '').trim();
  const homeMyElo = homeHistStats?.elo ?? Math.round(Number((homeProfileFresh || user)?.elo_rating) || 1000);
  const homeMyGames = homeHistStats?.games ?? (Number((homeProfileFresh || user)?.games_played) || 0);
  const [homeRank, setHomeRank] = useScreenState(`home-rank:${user?.id}:${homeArea}`, undefined);
  useEffect(() => {
    if (!user?.id || !homeArea || homeBundleLoading) return undefined;
    let cancelled = false;
    fetchHomeRegionRanking({ userId: user.id, area: homeArea, myElo: homeMyElo, ranked: homeMyGames > 0 })
      .then((res) => { if (!cancelled) setHomeRank(res); })
      .catch((e) => {
        console.warn('home: rangliste i landsdelen', e?.message || e);
        if (!cancelled) setHomeRank(null);
      });
    return () => { cancelled = true; };
  }, [user?.id, homeArea, homeMyElo, homeMyGames, homeBundleLoading, setHomeRank]);
  const [viewPlayer, setViewPlayer] = useState(null);
  const displayName = resolveDisplayName(user, authUser);
  const firstName = String(displayName || '').trim().split(/\s+/)[0] || '';

  // Kort dato til undertekst, fx "9. jun".
  const shortDate = (ymd) => {
    if (!ymd) return "";
    const d = new Date(`${ymd}T00:00:00`);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("da-DK", { day: "numeric", month: "short" });
  };

  // Kommende kampe: 2v2-kampe, Americano/Mexicano og liga-kampe brugeren er en del af, fra i dag og frem.
  // Har Hjem været vist før, starter den med det, der stod der sidst, i stedet for grå bokse.
  const [cachedHome] = useState(() => HOME_FEED_CACHE_BY_USER.get(String(user?.id))?.payload ?? null);
  const cachedUpcoming = Array.isArray(cachedHome?.upcomingItems) ? cachedHome.upcomingItems : null;
  const [upcomingItems, setUpcomingItems] = useState(cachedUpcoming || []);
  const [upcomingLoadError, setUpcomingLoadError] = useState(false);
  const [upcomingLoading, setUpcomingLoading] = useState(!cachedUpcoming);

  // Invitationer: (1) anmodninger om at komme med i DINE kampe, (2) holdinvitationer i ligaen, (3) dine egne ventende anmodninger.
  const [inviteItems, setInviteItems] = useScreenState(`home-invites:${user?.id}`, []);
  const [invitesLoadError, setInvitesLoadError] = useState(false);
  const [invitesRetry, setInvitesRetry] = useState(0);
  useEffect(() => {
    if (!user?.id) {
      setInviteItems([]);
      setInvitesLoadError(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        setInvitesLoadError(false);
        const [inboundRes, teamInvRes] = await Promise.all([
          supabase.from('match_join_requests')
            .select('id, user_id, user_name, user_emoji, created_at, matches!inner(id, court_name, date, time, creator_id, status)')
            .eq('status', 'pending').eq('matches.creator_id', user.id),
          supabase.from('league_teams')
            .select('id, name, status, player1_name, league_id, leagues!inner(id, name)')
            .eq('player2_id', user.id).eq('status', 'pending'),
        ]);
        if (cancelled) return;
        if (inboundRes.error) throw inboundRes.error;
        if (teamInvRes.error) throw teamInvRes.error;

        const items = [];

        for (const r of (inboundRes.data || [])) {
          const m = r.matches; if (!m) continue;
          const sd = shortDate(m.date);
          items.push({
            key: `inb-${r.id}`, kind: 'inbound', tone: theme.green, bg: theme.greenBg, tag: 'Vil med',
            title: <><strong style={{ fontWeight: 700 }}>{r.user_name || 'En spiller'}</strong> vil være med</>,
            subtitle: `${m.court_name || 'din kamp'}${sd ? ` · ${sd}` : ''}${m.time ? ` · ${m.time}` : ''}`,
            reqId: r.id, matchId: m.id, match: m, reqUserId: r.user_id, reqUserName: r.user_name || 'En spiller', reqUserEmoji: r.user_emoji,
            target: { tab: 'kampe', search: `focus=${encodeURIComponent(String(m.id))}` },
          });
        }

        for (const t of (teamInvRes.data || [])) {
          items.push({
            key: `team-${t.id}`, icon: '🏆', tone: theme.accent, bg: theme.accentBg, tag: 'Holdinvitation',
            title: <strong style={{ fontWeight: 700 }}>{t.name || 'Ligahold'}</strong>,
            subtitle: `${t.player1_name ? `${t.player1_name} · ` : ''}${t.leagues?.name || 'Liga'}`,
            target: { tab: 'kampe', search: `format=liga&focus=${encodeURIComponent(String(t.league_id))}` },
          });
        }

        setInviteItems(items.slice(0, 6));
      } catch (err) {
        console.warn('home invites load:', err?.message || err);
        if (!cancelled) setInvitesLoadError(true);
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id, setInviteItems, invitesRetry]);

  // Accepter/afvis en anmodning direkte fra Invitationer (samme logik som Kampe-fanen).
  const [busyInviteId, setBusyInviteId] = useState(null);
  const approveInvite = useCallback(async (it) => {
    if (busyInviteId) return;
    setBusyInviteId(it.key);
    try {
      const { data, error } = await supabase.rpc("approve_match_join_request", {
        p_request_id: it.reqId,
        p_match_id: it.matchId,
        p_user_id: it.reqUserId,
        p_user_name: it.reqUserName,
        p_user_emoji: it.reqUserEmoji || "🎾",
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Svaret blev ikke gemt. Prøv igen.");
      const myName = resolveDisplayName(user, user);
      const answer = joinAnswerNotice({ approved: true, creatorName: myName, team: data.team, match: it.match });
      await createNotification(it.reqUserId, "match_join", answer.title, answer.body, it.matchId).catch(() => {});
      showToast?.(`${it.reqUserName} er med på Hold ${data.team}!`, "success");
      setInviteItems((prev) => prev.filter((x) => x.key !== it.key));
    } catch (e) {
      console.warn("home approve invite:", e?.message || e);
      showToast?.(mapUserFacingError(e, "Det lykkedes ikke at godkende. Prøv igen."), "error");
    } finally {
      setBusyInviteId(null);
    }
  }, [busyInviteId, user, showToast, setInviteItems]);
  const rejectInvite = useCallback(async (it) => {
    if (busyInviteId) return;
    setBusyInviteId(it.key);
    try {
      const { data: rejected, error } = await supabase.from("match_join_requests")
        .update({ status: "rejected" }).eq("id", it.reqId).eq("status", "pending").select("id");
      if (error) throw error;
      // Har spilleren selv trukket sit ønske tilbage, er der ingen at sige nej til.
      if (rejected?.length) {
        const answer = joinAnswerNotice({ approved: false, match: it.match });
        await createNotification(it.reqUserId, "match_join", answer.title, answer.body, it.matchId).catch(() => {});
      }
      setInviteItems((prev) => prev.filter((x) => x.key !== it.key));
    } catch (e) {
      console.warn("home reject invite:", e?.message || e);
      showToast?.(mapUserFacingError(e, "Det lykkedes ikke at afvise. Prøv igen."), "error");
    } finally {
      setBusyInviteId(null);
    }
  }, [busyInviteId, showToast, setInviteItems]);

  const fetchIdRef = useRef(0);
  const [feed, setFeed] = useState(cachedHome?.feed || []);
  const [americanoFeed, setAmericanoFeed] = useState(cachedHome?.americanoFeed || []);
  const [ligaFeed, setLigaFeed] = useState(cachedHome?.ligaFeed || []);
  const [openMatchFeed, setOpenMatchFeed] = useState(cachedHome?.openMatchFeed || []);
  const [americanoRegFeed, setAmericanoRegFeed] = useState(cachedHome?.americanoRegFeed || []);
  const [milestoneFeed, setMilestoneFeed] = useState(cachedHome?.milestoneFeed || []);
  const [leagueNewFeed, setLeagueNewFeed] = useState(cachedHome?.leagueNewFeed || []);
  const [newPlayerFeed, setNewPlayerFeed] = useState(cachedHome?.newPlayerFeed || []);
  const [feedLoading, setFeedLoading] = useState(!cachedHome);
  const [feedLoadError, setFeedLoadError] = useState(false);
  // Aktiviteten åbner den rigtige side for kampen, turneringen eller ligaen.
  const openMatchInKampe = (matchId) => setTab('kampe', { search: `focus=${encodeURIComponent(String(matchId))}` });
  /** "Tilmeld mig" på Hjem: åbn kampen og spørg om holdet med det samme. */
  const joinMatchInKampe = (matchId) => setTab(`kampe/2v2/${encodeURIComponent(String(matchId))}`, { state: { tilmeld: true } });
  const openAmericanoInKampe = (id) => setTab('kampe', { search: `format=americano&focus=${encodeURIComponent(String(id))}` });
  const openLigaInKampe = (id) => setTab('kampe', { search: `format=liga&focus=${encodeURIComponent(String(id))}` });

  const [homeReady, setHomeReady] = useState(Boolean(cachedHome));
  if (!homeReady && !feedLoading && !upcomingLoading) setHomeReady(true);

  const applyFeedPayload = useCallback((payload) => {
    if (!payload) return;
    setFeed(payload.feed || []);
    setAmericanoFeed(payload.americanoFeed || []);
    setLigaFeed(payload.ligaFeed || []);
    setOpenMatchFeed(payload.openMatchFeed || []);
    setAmericanoRegFeed(payload.americanoRegFeed || []);
    setMilestoneFeed(payload.milestoneFeed || []);
    setLeagueNewFeed(payload.leagueNewFeed || []);
    setNewPlayerFeed(payload.newPlayerFeed || []);
    if (Array.isArray(payload.upcomingItems)) {
      setUpcomingItems(payload.upcomingItems);
      setUpcomingLoading(false);
      setUpcomingLoadError(false);
    }
  }, []);

  const refreshToastShownRef = useRef(false);
  const fetchFeed = useCallback(async ({ silent = false } = {}) => {
    const fetchId = ++fetchIdRef.current;
    let watchdog = null;
    if (!silent) {
      setFeedLoading(true);
      setFeedLoadError(false);
      setUpcomingLoading(true);
      setUpcomingLoadError(false);
      // Sikkerhedsnet: hvis fetchen mod forventning hænger, så sluk skelettet
      // alligevel, så brugeren ikke ser grå bokse i det uendelige.
      watchdog = setTimeout(() => {
        setFeedLoading(false);
        setUpcomingLoading(false);
      }, 15000);
    }
    const upcomingPromise = user?.id
      ? fetchHomeUpcomingItems(user.id).catch((err) => {
          console.warn('home upcoming items load:', err?.message || err);
          if (fetchIdRef.current === fetchId) setUpcomingLoadError(true);
          return null;
        })
      : Promise.resolve([]);
    void upcomingPromise.then((items) => {
      if (fetchIdRef.current !== fetchId) return;
      setUpcomingLoading(false);
      // Kunne de ikke hentes, bliver dem fra sidst stående.
      if (!items) return;
      setUpcomingItems(items);
      setUpcomingLoadError(false);
    });
    try {
      const today = copenhagenTodayYmd();
      const myRegion = canonicalAppRegion(user.area);

      const newPlayers = () => supabase.from('profiles')
        .select('id, full_name, name, avatar, area, city, level, created_at').eq('is_banned', false).neq('id', user.id)
        .order('created_at', { ascending: false }).limit(20);

      // Round 1: alle primære queries i parallel
      const [
        eloRes, completedAmRes, completedLigaRes,
        openMatchRes, regAmRes, newLigaRes, newPlayersRes, nearPlayersRes, hiddenRes,
      ] = await Promise.allSettled([
        supabase.from('elo_history')
          .select('user_id, result, change, old_rating, new_rating, date, created_at, match_id, profiles(full_name, name, avatar, area)')
          // En uafgjort kamp mellem to lige stærke hold flytter ikke ELO, men den er spillet.
          .or('change.neq.0,result.eq.draw').not('change', 'is', null).neq('result', 'adjustment')
          .order('created_at', { ascending: false, nullsFirst: false }).limit(100),
        supabase.from('americano_tournaments')
          // Dem, der kun er for de inviterede, står ikke i aktiviteten for alle.
          .select('id, name, tournament_date, updated_at, format, points_per_match, creator_id').eq('status', 'completed').not('is_public', 'is', false)
          .order('updated_at', { ascending: false }).limit(5),
        supabase.from('leagues')
          .select('id, name, updated_at, points_win, points_draw, points_loss, match_system, region').eq('status', 'completed')
          .order('updated_at', { ascending: false }).limit(5),
        supabase.from('matches')
          .select('id, creator_id, date, time, time_end, court_name, level_range, match_type, created_at').eq('status', 'open')
          // Alle de åbne: med kun de fem nyeste i landet kunne en kamp i ens egen by mangle.
          .gte('date', today).order('created_at', { ascending: false }).limit(80),
        supabase.from('americano_tournaments')
          .select('id, name, tournament_date, time_slot, player_slots, court_id, court_name, creator_id, created_at, format').eq('status', 'registration').not('is_public', 'is', false)
          .gte('tournament_date', today)
          .order('created_at', { ascending: false }).limit(5),
        supabase.from('leagues')
          .select('id, name, status, created_at, region').in('status', ['registration', 'active'])
          .order('created_at', { ascending: false }).limit(5),
        newPlayers(),
        // Ens egen region for sig: de kan være nye uden at være blandt de nyeste i landet.
        myRegion ? newPlayers().eq('area', myRegion) : Promise.resolve({ data: [] }),
        fetchDmHiddenUserIds(user.id),
      ]);
      const round1Results = {
        eloRes, completedAmRes, completedLigaRes, openMatchRes, regAmRes, newLigaRes, newPlayersRes, nearPlayersRes,
      };
      // Databasen svarer med { error } i stedet for at kaste, så begge dele tæller som fejl.
      const failed = Object.entries(round1Results)
        .filter(([, r]) => r.status === 'rejected' || r.value?.error)
        .map(([key, r]) => { console.warn('[home-feed] Round1 query fejlede:', key, r.reason || r.value?.error); return key; });
      // Uden de åbne kampe ved vi ikke, om der er nogen. Så må der ikke stå "Ingen lige nu".
      if (failed.includes('openMatchRes') || failed.length === Object.keys(round1Results).length) {
        throw new Error('Kunne ikke hente aktivitet');
      }

      const eloFull     = (eloRes.value?.data         || []).filter(r => Number(r.change) !== 0 || r.result === 'draw');
      const completedAm = completedAmRes.value?.data   || [];
      const completedLg = completedLigaRes.value?.data || [];
      const openMatches = openMatchRes.value?.data     || [];
      const regAm       = regAmRes.value?.data         || [];
      const newLiga     = newLigaRes.value?.data       || [];

      const matchIds       = [...new Set(eloFull.filter(r => r.match_id).map(r => r.match_id))];
      const completedAmIds = completedAm.map(t => t.id);
      const completedLgIds = completedLg.map(l => l.id);
      const creatorIds     = [...new Set([
        ...openMatches.map(m => m.creator_id),
        ...regAm.map(t => t.creator_id),
        ...completedAm.map(t => t.creator_id),
      ].filter(Boolean))];
      const openMatchIds   = openMatches.map(m => m.id);
      const regAmIds       = regAm.map(t => t.id);
      const newLigaIds     = newLiga.map(l => l.id);

      // Round 2: alle sekundære queries i parallel
      const [
        mResultsRes, mDetailsRes,
        amPartsRes, amMatchesRes, amEloRes,
        lgTeamsRes, lgMatchesRes,
        creatorProfilesRes, regAmPartsRes, newLgTeamsRes,
        openMatchPlayersRes,
        courtsRes,
      ] = await Promise.allSettled([
        matchIds.length       ? supabase.from('match_results').select('match_id, score_display, match_winner, team1_player1_id, team1_player2_id').in('match_id', matchIds)                                                                                                       : Promise.resolve({ data: [] }),
        matchIds.length       ? supabase.from('matches').select('id, court_name').in('id', matchIds)                                                                                                                                             : Promise.resolve({ data: [] }),
        completedAmIds.length ? supabase.from('americano_participants').select('id, tournament_id, user_id, display_name, stopped').in('tournament_id', completedAmIds)                                                                                   : Promise.resolve({ data: [] }),
        completedAmIds.length ? supabase.from('americano_matches').select('tournament_id, round_number, team_a_p1, team_a_p2, team_b_p1, team_b_p2, team_a_score, team_b_score').in('tournament_id', completedAmIds)                                           : Promise.resolve({ data: [] }),
        completedAmIds.length ? supabase.from('americano_elo_history').select('tournament_id, user_id, change').in('tournament_id', completedAmIds)                                                                                             : Promise.resolve({ data: [] }),
        completedLgIds.length ? supabase.from('league_teams').select('id, league_id, name, player1_id, player1_name, player1_avatar, player2_id, player2_name, player2_avatar, elo_combined').eq('status', 'ready').in('league_id', completedLgIds)            : Promise.resolve({ data: [] }),
        completedLgIds.length ? supabase.from('league_matches').select('league_id, round_number, team1_id, team2_id, winner_id, score_text, status').eq('status', 'reported').in('league_id', completedLgIds)                                                         : Promise.resolve({ data: [] }),
        creatorIds.length     ? supabase.from('profiles').select('id, full_name, name, avatar, area').in('id', creatorIds)                                                                                                                       : Promise.resolve({ data: [] }),
        regAmIds.length       ? supabase.from('americano_participants').select('tournament_id').in('tournament_id', regAmIds)                                                                                                                     : Promise.resolve({ data: [] }),
        newLigaIds.length     ? supabase.from('league_teams').select('league_id').in('league_id', newLigaIds).eq('status', 'ready')                                                                                                              : Promise.resolve({ data: [] }),
        openMatchIds.length   ? supabase.from('match_players').select('match_id, user_id').in('match_id', openMatchIds)                                                                                                                         : Promise.resolve({ data: [] }),
        fetchCourtsCached(),
      ]);
      const round2Results = {
        mResultsRes, mDetailsRes, amPartsRes, amMatchesRes, amEloRes, lgTeamsRes, lgMatchesRes, creatorProfilesRes, regAmPartsRes, newLgTeamsRes, openMatchPlayersRes, courtsRes,
      };
      for (const [key, result] of Object.entries(round2Results)) {
        if (result.status === 'rejected') console.warn('[home-feed] Round2 query fejlede:', key, result.reason);
      }

      const amParts = amPartsRes.value?.data || [];
      const amEloByTournamentUser = {};
      (amEloRes.value?.data || []).forEach((r) => {
        if (r?.tournament_id && r?.user_id) amEloByTournamentUser[`${r.tournament_id}:${r.user_id}`] = Number(r.change);
      });

      // --- Byg alle feed-items ---

      // ELO feed (de første 40 poster)
      const eloSlice = eloFull.slice(0, 40);
      const matchMap = {};
      (mResultsRes.value?.data || []).forEach(r => { matchMap[r.match_id] = { ...matchMap[r.match_id], results: r }; });
      (mDetailsRes.value?.data || []).forEach(d => { matchMap[d.id]       = { ...matchMap[d.id],       details: d }; });
      const rowsByMatchId = new Map();
      eloSlice.forEach((row) => {
        if (!row.match_id) return;
        const mid = String(row.match_id);
        if (!rowsByMatchId.has(mid)) rowsByMatchId.set(mid, []);
        rowsByMatchId.get(mid).push(row);
      });
      const groupedFeed = [];
      eloSlice.forEach(row => {
        if (!row.match_id) { groupedFeed.push({ ...row, type: 'elo' }); return; }
        const mid = String(row.match_id);
        const sameMatch = rowsByMatchId.get(mid);
        if (!sameMatch) return;
        rowsByMatchId.delete(mid);
        const mInfo = matchMap[row.match_id];
        const result = mInfo?.results;
        const team1Ids = [result?.team1_player1_id, result?.team1_player2_id];
        groupedFeed.push({
          type: 'match_group', match_id: row.match_id, created_at: row.created_at,
          players: sameMatch.map(r => ({ id: r.user_id, name: r.profiles?.full_name || r.profiles?.name || 'Spiller', avatar: r.profiles?.avatar || '🎾', area: r.profiles?.area, change: Number(r.change), win: r.result === 'win', team: team1Ids.includes(r.user_id) ? 1 : 2 })),
          // Scoren står fra vindernes side: "slog … 6-4, 6-3", også når det var hold 2, der vandt.
          score: scoreSeenFrom(result?.score_display, result?.match_winner === 'team2' ? 2 : 1) || '—', winner: result?.match_winner,
          court: mInfo?.details?.court_name || 'Bane',
        });
      });

      const pMap = {};
      (creatorProfilesRes.value?.data || []).forEach(p => { pMap[p.id] = p; });

      // Americano afsluttede
      const amMatches = amMatchesRes.value?.data || [];
      const completedAmFeed = completedAm.map(t => {
        const tParts = amParts.filter(p => p.tournament_id === t.id);
        const tMatches = amMatches.filter(m => m.tournament_id === t.id);
        // Samme regler som turneringens egen stilling, så forsiden ikke kårer en anden vinder.
        const winners = americanoWinners(americanoStandings(tParts, tMatches, americanoPointsPerMatch(t), { perGame: true }));
        if (!winners.length) return null;
        return {
          type: 'americano_winner',
          format: t.format || 'americano',
          userId: winners.length > 1 ? '' : winners[0].userId,
          name: namesText(winners.map((w) => w.name)),
          shared: winners.length > 1,
          tournamentName: t.name,
          tournamentId: t.id,
          area: pMap[t.creator_id]?.area,
          winnerEloChange: winners.length > 1 ? null : amEloByTournamentUser[`${t.id}:${winners[0].userId}`] ?? null,
          created_at: t.updated_at || t.tournament_date,
        };
      }).filter(Boolean);

      // Liga afsluttede
      const lgTeams = lgTeamsRes.value?.data || [];
      const lgMatches = lgMatchesRes.value?.data || [];
      const completedLgFeed = completedLg.map(l => {
        const lTeams = lgTeams.filter(t => t.league_id === l.id);
        const lMs = lgMatches.filter(m => m.league_id === l.id);
        // Samme regler som ligaens egen tabel, så forsiden ikke kårer en anden vinder.
        const standings = leagueRanking(l, lTeams, lMs);
        if (!standings.length) return null;
        return { type: 'liga_completed', leagueId: l.id, leagueName: l.name, area: l.region, champion: standings[0], created_at: l.updated_at };
      }).filter(Boolean);

      // Åbne kampe
      const openPlayersByMatch = {};
      (openMatchPlayersRes.value?.data || []).forEach((pl) => {
        if (!openPlayersByMatch[pl.match_id]) openPlayersByMatch[pl.match_id] = [];
        openPlayersByMatch[pl.match_id].push(pl);
      });
      const openMatchFeed_ = openMatches.map(m => {
        const p = pMap[m.creator_id] || {};
        const { min: eloMin, max: eloMax, booked } = parseMatchLevelRange(m.level_range);
        const players = (openPlayersByMatch[m.id] || []).map((pl) => ({ userId: pl.user_id }));
        const courtRaw = String(m.court_name || '').trim();
        const court =
          courtRaw && courtRaw.toLowerCase() !== 'bane ikke valgt'
            ? courtRaw
            : 'Bane ikke valgt endnu';
        return {
          type: 'open_match',
          matchId: m.id,
          closed: m.match_type === 'closed',
          creatorName: p.full_name || p.name || 'En spiller',
          creatorAvatar: p.avatar || null,
          area: p.area || '',
          place: openMatchLocationChipLabel(court, p.area),
          creatorId: m.creator_id,
          date: m.date,
          time: m.time,
          timeEnd: m.time_end,
          court,
          booked,
          eloMin,
          eloMax,
          players,
          playerCount: players.length,
          created_at: m.created_at,
        };
      });

      // Americano under tilmelding
      const regCounts = {};
      (regAmPartsRes.value?.data || []).forEach(p => { regCounts[p.tournament_id] = (regCounts[p.tournament_id] || 0) + 1; });
      const courtsList = (courtsRes.status === 'fulfilled' ? courtsRes.value : []) || [];
      const courtsForAm = courtsList.map((c) => ({ id: String(c.id), name: String(c.name || 'Bane') }));
      const americanoRegFeed_ = regAm.map(t => {
        const creatorArea = pMap[t.creator_id]?.area || '';
        const courtName = resolveAmericanoCourtName(t.court_id, courtsForAm, t.court_name);
        const location = openMatchLocationChipLabel(courtName, creatorArea);
        return {
          type: 'americano_registration',
          format: t.format || 'americano',
          tournamentId: t.id,
          name: t.name,
          date: t.tournament_date,
          time: t.time_slot,
          location,
          area: creatorArea,
          slots: t.player_slots,
          participants: regCounts[t.id] || 0,
          created_at: t.created_at,
        };
      });

      // ELO milepæle (fra det fulde opslag)
      const MILESTONES = [1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000];
      const milestoneItems = [];
      const seenMilestones = new Set();
      for (const r of eloFull) {
        const oldR = Number(r.old_rating || 0), newR = Number(r.new_rating || 0);
        const milestone = MILESTONES.find(m => oldR < m && newR >= m);
        if (!milestone) continue;
        const key = `${r.user_id}-${milestone}`;
        if (seenMilestones.has(key)) continue;
        seenMilestones.add(key);
        milestoneItems.push({ type: 'elo_milestone', userId: r.user_id, name: r.profiles?.full_name || r.profiles?.name || 'En spiller', avatar: r.profiles?.avatar || '🎾', area: r.profiles?.area, milestone, created_at: r.created_at });
        if (milestoneItems.length >= 3) break;
      }

      // Nye/aktive ligaer
      const lgTeamCounts = {};
      (newLgTeamsRes.value?.data || []).forEach(t => { lgTeamCounts[t.league_id] = (lgTeamCounts[t.league_id] || 0) + 1; });
      const leagueNewFeed_ = newLiga.map(l => ({ type: 'league_new', leagueId: l.id, leagueName: l.name, area: l.region, status: l.status, teamCount: lgTeamCounts[l.id] || 0, created_at: l.created_at }));

      // Nye spillere. Har en af jer blokeret den anden, står I ikke hos hinanden (som på Makkere).
      const hidden = hiddenRes.value;
      const nye = new Map([...(newPlayersRes.value?.data || []), ...(nearPlayersRes.value?.data || [])].map((p) => [String(p.id), p]));
      const newPlayerFeed_ = (hidden ? [...nye.values()] : [])
        .filter((p) => !hidden.has(String(p.id)))
        .map((p) => ({ type: 'new_player', userId: p.id, name: p.full_name || p.name || 'En spiller', avatar: p.avatar, level: p.level, city: p.city, area: p.area, created_at: p.created_at }));

      // Sæt al state på én gang (React 18 batcher disse i async-kontekst)
      if (fetchIdRef.current !== fetchId) return;
      const upcomingItems_ = await upcomingPromise;
      if (fetchIdRef.current !== fetchId) return;
      const payload = {
        feed: groupedFeed,
        americanoFeed: completedAmFeed,
        ligaFeed: completedLgFeed,
        openMatchFeed: openMatchFeed_,
        americanoRegFeed: americanoRegFeed_,
        milestoneFeed: milestoneItems,
        leagueNewFeed: leagueNewFeed_,
        newPlayerFeed: newPlayerFeed_,
        upcomingItems: upcomingItems_ ?? HOME_FEED_CACHE_BY_USER.get(String(user.id))?.payload?.upcomingItems ?? null,
      };
      applyFeedPayload(payload);
      HOME_FEED_CACHE_BY_USER.set(String(user.id), { at: Date.now(), payload });
      if (fetchIdRef.current === fetchId) setFeedLoadError(false);
      refreshToastShownRef.current = false;
    } catch (e) {
      if (fetchIdRef.current === fetchId) {
        console.warn('Feed error:', e);
        setFeedLoadError(true);
        // Står Hjem der allerede, siges det én gang, og ikke igen, før der er hentet noget nyt.
        if (silent && !refreshToastShownRef.current) {
          refreshToastShownRef.current = true;
          showToast?.(REFRESH_FAILED_TOAST);
        }
      }
    } finally {
      if (watchdog) clearTimeout(watchdog);
      // En ikke-silent fetch tænder loading-skelettet og skal altid slukke det igen,
      // også selvom en silent baggrunds-fetch i mellemtiden har bumpet fetchId
      // (ellers hænger skelettet for evigt).
      if (!silent) setFeedLoading(false);
    }
  }, [applyFeedPayload, showToast, user.id, user.area]);

  useEffect(() => {
    const key = String(user.id);
    const cached = HOME_FEED_CACHE_BY_USER.get(key);
    if (cached?.payload) {
      applyFeedPayload(cached.payload);
      setFeedLoading(false);
      if (Date.now() - cached.at > HOME_FEED_CACHE_TTL_MS / 4) {
        fetchFeed({ silent: true });
      }
      return;
    }
    fetchFeed();
  }, [applyFeedPayload, fetchFeed, user.id]);

  /* Genindlæs feed når appen kommer i forgrunden igen */
  useEffect(() => {
    let lastFetch = 0;
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastFetch < 30000) return; // maks. ét kald pr. 30 sek.
      lastFetch = now;
      fetchFeed({ silent: true });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [fetchFeed]);

  /* Realtime: opdatér feed live når en kamp/turnering/liga ændrer sig.
     Debounced + silent, så der ikke blinkes skelet. Falder pænt tilbage til
     synligheds-/cache-refresh hvis kanalen fejler (samme mønster som NotificationBell). */
  const [feedRealtimeVersion, setFeedRealtimeVersion] = useState(0);
  useEffect(() => {
    if (!user?.id) return undefined;
    let cancelled = false;
    let debounceTimer = null;
    let retryTimer = null;
    const scheduleRefetch = () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!cancelled && document.visibilityState !== 'hidden') fetchFeed({ silent: true });
      }, 1500);
    };
    const channel = supabase
      .channel(`home-feed-${user.id}-${feedRealtimeVersion}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_results' }, scheduleRefetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, scheduleRefetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'americano_tournaments' }, scheduleRefetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leagues' }, scheduleRefetch)
      .subscribe((status) => {
        if (cancelled) return;
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (retryTimer) clearTimeout(retryTimer);
          retryTimer = setTimeout(() => {
            if (!cancelled) setFeedRealtimeVersion((v) => v + 1);
          }, 1500);
        }
      });
    return () => {
      cancelled = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      if (retryTimer) clearTimeout(retryTimer);
      try { supabase.removeChannel(channel); } catch { /* ignore */ }
    };
  }, [user?.id, fetchFeed, feedRealtimeVersion]);

  const allFeedRows = useMemo(
    () => [...feed, ...americanoFeed, ...ligaFeed, ...openMatchFeed, ...americanoRegFeed, ...milestoneFeed, ...leagueNewFeed, ...newPlayerFeed]
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()),
    [feed, americanoFeed, ligaFeed, openMatchFeed, americanoRegFeed, milestoneFeed, leagueNewFeed, newPlayerFeed]
  );

  // Aabne 2v2-kampe, hvor du kan vaere med: ikke dine egne, ikke fyldt, og dit niveau passer.
  // Dit valgte niveau (profilen), ikke ELO: samme regel som kamp-filteret og notifikationerne
  // (matchFitsWatcherLevel / match_fits_watcher_level). Foer brugte vi ELO, og alle starter paa
  // 1000 = "niveau 4,0", saa en spiller paa 2,5 fik kampe for 4-7 og aldrig dem for 2-3.
  const homeOpenMatches = useMemo(() => {
    const myLevel = profilePlaytomicLevel(user);
    const fitsMyLevel = (r) => {
      if (r.eloMin == null || r.eloMax == null) return true;
      const { min, max } = eloRangeToLevelRange(r.eloMin, r.eloMax);
      return myLevel >= min - 0.05 && myLevel <= max + 0.05;
    };
    const today = DateTime.now().toISODate();
    return openMatchFeed
      .filter((r) => String(r.creatorId) !== String(user?.id))
      .filter((r) => (r.playerCount || 0) < 4)
      .filter((r) => !(r.players || []).some((pl) => String(pl.userId) === String(user?.id)))
      .filter((r) => !r.date || r.date >= today)
      .filter((r) => !isPastSlot(r.date, r.time))
      .filter(fitsMyLevel)
      // Kampe i din egen region først. De andre vises med regionens navn, så man kan se, at der er langt.
      .map((r) => ({ ...r, awayRegion: otherRegionLabel(r.area, user?.area) }))
      .sort((a, b) => (
        Number(Boolean(a.awayRegion)) - Number(Boolean(b.awayRegion))
        || `${a.date || ''} ${a.time || ''}`.localeCompare(`${b.date || ''} ${b.time || ''}`)
      ))
      .slice(0, 3);
  }, [openMatchFeed, user]);

  // Kampe og spillere, der allerede står ovenover, gentages ikke i "Nyt på PadelMakker". Listen venter
  // på spillerne, så den ikke skifter for øjnene af én, men højst fem sekunder.
  const [shownPlayerIds, setShownPlayerIds] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => setShownPlayerIds((ids) => ids ?? new Set()), 5000);
    return () => clearTimeout(t);
  }, []);
  const nytRows = useMemo(() => {
    const shownMatchIds = new Set(homeOpenMatches.map((m) => String(m.matchId)));
    return pickNyt(allFeedRows, { userId: user?.id, area: user?.area, shownMatchIds, shownPlayerIds: shownPlayerIds ?? undefined });
  }, [allFeedRows, homeOpenMatches, shownPlayerIds, user?.id, user?.area]);

  const openNyt = ({ who, target }) => {
    if (target?.kind === 'match') openMatchInKampe(target.id);
    else if (target?.kind === 'americano') openAmericanoInKampe(target.id);
    else if (target?.kind === 'liga') openLigaInKampe(target.id);
    else if (target?.kind === 'player') setViewPlayer({ id: target.id, name: who });
  };

  const nowHour = useNowHour();
  const greetingText = useMemo(() => {
    const h = new Date().getHours();
    if (h < 10) return 'Godmorgen';
    if (h < 12) return 'God formiddag';
    if (h < 18) return 'God eftermiddag';
    return 'God aften';
    // eslint-disable-next-line react-hooks/exhaustive-deps -- regnes om, når der kommer en ny time
  }, [nowHour]);
  const todayLabel = useMemo(
    () => new Date().toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'short' }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ny time, måske ny dag
    [nowHour],
  );

  // "Invitér" paa din naeste kamp: del kampen (telefonens del-menu, ellers kopieres linket).
  const inviteToNextMatch = async (it) => {
    const m = it.match;
    if (!m?.id) return;
    const result = await sharePadelMatch({
      match: { ...m, current_players: it.roster?.length ?? m.current_players },
    });
    const msg = shareResultToastMessage(result);
    if (msg) showToast?.(msg);
  };

  // Spillerne i din naeste 2v2-kamp som cirkler: dig, de andre og en stiplet "+" per ledig plads.
  const renderHomeNextRoster = (it) => {
    const players = it.roster || [];
    const max = Math.max(Number(it.match?.max_players) || 4, players.length);
    const missing = Math.max(0, max - players.length);
    const names = players.map((p) => (p.isMe ? 'dig' : p.name)).join(', ');
    return (
      <div className="pm-home-next-roster">
        <span
          className="pm-home-next-faces"
          role="img"
          aria-label={`Med i kampen: ${names || 'ingen endnu'}. ${missing === 1 ? '1 ledig plads' : `${missing} ledige pladser`}.`}
        >
          {players.map((p) => (
            <span key={p.id} className={'pm-home-next-face' + (p.isMe ? ' is-me' : '')}>
              {p.isMe
                ? 'Dig'
                : isAvatarUrl(p.avatar)
                  ? <AvatarImage avatar={p.avatar}>{nameInitials(p.name) || '?'}</AvatarImage>
                  : !isDefaultAvatar(p.avatar)
                    ? <span className="pm-home-next-face-emoji">{p.avatar}</span>
                    : nameInitials(p.name) || '?'}
            </span>
          ))}
          {Array.from({ length: missing }, (_, n) => (
            <span key={`open-${n}`} className="pm-home-next-face is-open">+</span>
          ))}
        </span>
        <span className="pm-home-next-missing">
          {missing === 0 ? 'Alle er med' : `Mangler ${missing} ${missing === 1 ? 'spiller' : 'spillere'}`}
        </span>
        {missing > 0 ? (
          <button
            type="button"
            className="pm-home-next-invite"
            onClick={() => void inviteToNextMatch(it)}
            aria-label={`Invitér: del kampen, så ${missing === 1 ? 'en til' : 'flere'} kan melde sig til`}
          >
            Invitér
          </button>
        ) : null}
      </div>
    );
  };

  // Sektionerne på Hjem. På telefonen står de i én kolonne; på computer i to (se nedenfor).
  // Kommende kampe
  // Uden en kamp på vej vises intet tomt kort øverst: de åbne kampe (eller "Opret kamp") er det første.
  // Kunne noget ikke hentes, siger Hjem det ét sted med "Prøv igen", og delene bliver væk så længe.
  // Før stod der tre røde kort under hinanden, og "Ingen lige nu", selv om vi ikke vidste det.
  const upcomingFailed = upcomingLoadError && upcomingItems.length === 0;
  const feedFailed = feedLoadError && allFeedRows.length === 0;
  const homeFailed = homeReady && !feedLoading && (upcomingFailed || feedFailed || (invitesLoadError && inviteItems.length === 0));
  const retryHome = () => {
    if (invitesLoadError) setInvitesRetry((n) => n + 1);
    if (upcomingLoadError || feedLoadError) void fetchFeed();
  };
  const nothingPlanned = !upcomingLoading && !upcomingLoadError && upcomingItems.length === 0;
  const homeUpcoming = nothingPlanned || upcomingFailed ? null : (
      <div style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '18px 0 10px' }}>
          <h2 className="pm-home-h">Dine kommende</h2>
          {!upcomingLoading && upcomingItems.length > 0 && (
            // "Se alle" viser dine egne kampe, ikke alle kampe (ejeren 16. dec. 2026).
            <button type="button" className="pm-hit-44" onClick={() => setTab('kampe', { search: 'scope=mine' })} style={{ color: theme.accent, fontWeight: 600, fontSize: 13, lineHeight: 1.38, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>Se alle</button>
          )}
        </div>
        {upcomingLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[0, 1].map((i) => (
              <div
                key={i}
                style={{
                  height: 72,
                  borderRadius: 'var(--pm-radius-sm)',
                  background: theme.border,
                  opacity: 0.45 + i * 0.12,
                  animation: 'pm-pulse 1.4s ease-in-out infinite',
                  animationDelay: `${i * 0.12}s`,
                }}
              />
            ))}
          </div>
        ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {/* Din næste kamp og højst 2 mere; resten under "Se alle" (ejeren 16. dec. 2026). */}
          {upcomingItems.slice(0, 3).map((it, idx) => (idx === 0 ? (
            // Den naeste kamp staar som et moerkt kort oeverst (H-designet); resten er rolige raekker.
            // Hele kortet aabner kampen (knappen fylder kortet); "Inviter" ligger ovenpaa.
            <div key={it.key} className="pm-home-next">
              <button
                type="button"
                onClick={() => setTab(it.target.tab, { search: it.target.search })}
                className="pm-home-next-open"
              >
                <span className="pm-home-next-top">
                  <span>{it.kicker || 'Din næste kamp'}</span>
                  {it.statusLabel ? <span className="pm-home-next-pill">{it.statusLabel}</span> : null}
                </span>
                <span className="pm-home-next-title">
                  {it.kind === 'liga' ? `${it.badge.top} · Liga` : (it.when || `${it.badge.top}. ${it.badge.bottom}`)}
                </span>
                <span className="pm-home-next-name">{homeRowLabel(it)}</span>
                {homeNextSub(it) && !it.roster ? <span className="pm-home-next-sub">{homeNextSub(it)}</span> : null}
              </button>
              {it.roster ? renderHomeNextRoster(it) : null}
            </div>
          ) : (
            <button
              key={it.key}
              type="button"
              onClick={() => setTab(it.target.tab, { search: it.target.search })}
              className="pm-home-up"
            >
              <div className="pm-home-up-badge">
                <span className={'pm-home-up-badge-top' + (it.kind === 'liga' ? ' is-small' : '')}>{it.badge.top}</span>
                {it.badge.bottom ? <span className="pm-home-up-badge-bottom">{it.badge.bottom}</span> : null}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14, color: theme.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{homeRowLabel(it)}</div>
                <div style={{ fontSize: 13, lineHeight: 1.38, color: theme.textMid, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.subtitle}</div>
              </div>
              {it.statusLabel ? (
                <span style={{ fontSize: 12, lineHeight: 1.34, fontWeight: 700, padding: '4px 10px', borderRadius: 999, background: it.bg, color: it.tone, border: `1px solid ${it.tone}40`, flexShrink: 0, whiteSpace: 'nowrap' }}>
                  {it.statusLabel}
                </span>
              ) : null}
            </button>
          )))}
        </div>
        )}
      </div>
  );

  // Kort: centre i naerheden og hvor der er aabne kampe (kun med by og placering i profilen)
  // Dine tal som en moerk stribe (H-designet). Kun rigtige tal fra profilen.
  // Først når der er spillet en kamp: "0 kampe, 0 sejre" siger ikke en ny spiller noget. Niveauet
  // står på Profil.
  const homeStats = homeMyGames === 0 ? null : (() => {
        const pStats = homeProfileFresh || user || {};
        const elo = homeHistStats?.elo ?? Math.round(Number(pStats.elo_rating) || 1000);
        const games = homeMyGames;
        const wins = homeHistStats?.wins ?? (Number(pStats.games_won) || 0);
        return (
          <button
            type="button"
            className="pm-home-stats"
            onClick={() => setTab('ranking')}
            aria-label={`ELO ${elo}. ${games} ${games === 1 ? 'kamp' : 'kampe'}, ${wins} ${wins === 1 ? 'sejr' : 'sejre'}. Se ranglisten`}
          >
            <span><b>{elo}</b><small>din ELO</small></span>
            <span><b>{games}</b><small>{games === 1 ? 'kamp' : 'kampe'}</small></span>
            <span><b className="pm-home-stats-lime">{wins}</b><small>{wins === 1 ? 'sejr' : 'sejre'}</small></span>
          </button>
        );
      })();

  // "Ranglisten i Nordjylland": tre raekker omkring dig, din egen fremhaevet (H-Hjem2).
  const homeRegionLabel = regionDisplayLabel(homeArea) || homeArea;
  // undefined = ikke hentet endnu: så holdes pladsen, i stedet for at aktiviteten hopper ned.
  const homeRanking = homeRank === undefined && homeArea ? <HomeGhost blocks={[132]} /> : homeRank && homeRank.rows.length >= 2 ? (
        <section className="pm-home-rank" aria-labelledby="pm-home-rank-title">
          <div className="pm-home-rank-head">
            <h2 id="pm-home-rank-title" className="pm-home-h">Ranglisten i {homeRegionLabel}</h2>
            <button
              type="button"
              className="pm-home-link"
              onClick={() => setTab('ranking', APP_REGIONS.includes(homeArea) ? { search: `region=${encodeURIComponent(homeArea)}` } : {})}
            >
              Hele listen
            </button>
          </div>
          <ol className="pm-home-rank-list">
            {homeRank.rows.map((r) => (
              <li key={r.id} className={'pm-home-rank-row' + (r.isMe ? ' is-me' : '')}>
                <span className="pm-home-rank-nr">{r.rank}</span>
                <span className="pm-home-rank-name">{r.name}</span>
                {r.note ? <span className="pm-home-rank-note">{r.note}</span> : null}
                <span className="pm-home-rank-elo">{r.elo}</span>
              </li>
            ))}
          </ol>
          {!homeRank.ranked ? (
            <p className="pm-home-rank-hint">Spil din første kamp med resultat, så kommer du på listen.</p>
          ) : null}
        </section>
      ) : null;

  // Pulje: meld dig klar i et tidsrum — appen samler de fire
  // "Opret kamp" vises som knap, når der ingen åbne kampe er på dit niveau (ejeren
  // 16. dec. 2026); ellers står den på Kampe. Panelet er der altid, så et kampforslag fra
  // en notifikation (?proposal=...) og dine egne spilletider stadig kan ses på Hjem.
  const homeNoOpenMatches = !feedLoading && !feedFailed && homeOpenMatches.length === 0;
  const homePlayIntent = showToast ? (
        <PlayIntentPanel
          user={user}
          showToast={showToast}
          showStart={homeNoOpenMatches}
          startCopy="Ingen lige nu. Sig hvornår du kan spille, så får spillere på dit niveau besked."
          onMatchCreated={() => setTab('kampe')}
          onMessagePlayer={(playerOrId) => {
            const player = playerOrId && typeof playerOrId === 'object' ? playerOrId : { id: playerOrId };
            setTab('beskeder', { search: playerChatSearch(player.id), state: playerChatState(player) });
          }}
        />
      ) : null;

  // Åbne kampe på dit niveau (fra de samme data som aktiviteten). Er der ingen, står
  // "Opret kamp" i stedet, så man kan sige, hvornår man kan spille.
  const homeOpenMatchesSection = feedFailed ? homePlayIntent : homeNoOpenMatches ? (
        <section className="pm-home-section" aria-labelledby="pm-home-open-title" data-tour="home-open-matches">
          <div className="pm-home-section-head">
            <h2 id="pm-home-open-title" className="pm-home-h">Åbne kampe på dit niveau</h2>
            <button type="button" className="pm-home-link" data-tour="quick-action-kampe" onClick={() => setTab('kampe', { search: 'scope=alle' })}>
              Se alle
            </button>
          </div>
          {homePlayIntent}
        </section>
      ) : homeOpenMatches.length > 0 && (
        <section className="pm-home-section" aria-labelledby="pm-home-open-title" data-tour="home-open-matches">
          <div className="pm-home-section-head">
            <h2 id="pm-home-open-title" className="pm-home-h">Åbne kampe på dit niveau</h2>
            <button type="button" className="pm-home-link" data-tour="quick-action-kampe" onClick={() => setTab('kampe', { search: 'scope=alle' })}>
              Se alle
            </button>
          </div>
          <ul className="pm-home-open-list">
            {homeOpenMatches.map((row) => {
              const day = row.date ? relativeDayLabelDa(row.date) : '';
              const lvl = formatMatchLevelRangeLabel(row.eloMin, row.eloMax) || '';
              return (
                <li key={row.matchId}>
                  <button type="button" className="pm-home-open-row" onClick={() => joinMatchInKampe(row.matchId)}>
                    <span className="pm-home-open-when">
                      <span className="pm-home-open-time">{row.time ? String(row.time).slice(0, 5) : '—'}</span>
                      <span className="pm-home-open-day">{day}</span>
                    </span>
                    <span className="pm-home-open-main">
                      <span className="pm-home-open-court">{row.court}</span>
                      <span className="pm-home-open-meta">
                        <span className="pm-home-open-dots" aria-label={`${row.playerCount || 0} af 4 spillere`}>
                          {[0, 1, 2, 3].map((n) => <span key={n} className={n < (row.playerCount || 0) ? 'is-on' : ''} />)}
                        </span>
                        {lvl ? <span>{lvl}</span> : null}
                        {row.awayRegion ? <span>{row.awayRegion}</span> : null}
                      </span>
                    </span>
                    <span className="pm-home-open-cta">{row.closed ? 'Bed om plads' : 'Tilmeld mig'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {homePlayIntent}
        </section>
      );

  // Spillere at skrive til: "Søger makker", eller "Makkere nær dig" når få i nærheden søger. Uden en
  // kamp på vej står de lige under de åbne kampe, ellers nede over "Nyt på PadelMakker" (ejeren 25. dec. 2026).
  const homePlayers = (
        <div data-tour="home-makkere">
          <Suspense fallback={<HomeGhost blocks={[HOME_MAKKERE_HEIGHT]} />}>
            <HomeMakkereLazy
              user={homeProfileFresh || user}
              planned={!nothingPlanned}
              onOpenPlayer={setViewPlayer}
              onShown={setShownPlayerIds}
              onSeeAll={(seekers) => setTab('makkere', seekers ? { search: 'seeking=1' } : undefined)}
            />
          </Suspense>
        </div>
      );
  const homeMakkere = nothingPlanned ? homePlayers : null;
  const homeSoeger = nothingPlanned ? null : homePlayers;

  // Har du ingen kamp på vej, vises det, der kan give dig en: ledige baner i aften og et link
  // til en makker. Så er Hjem heller ikke tom for en ny spiller (ejeren 22. dec. 2026).
  const homeStart = nothingPlanned ? (
        <>
          <Suspense fallback={<HomeGhost blocks={[330]} />}>
            <HomeFreeCourtsLazy user={homeProfileFresh || user} onSeeAll={() => setTab('baner')} />
          </Suspense>
          <button
            type="button"
            className="pm-home-friend"
            onClick={async () => {
              const msg = shareResultToastMessage(await shareInviteFriendToApp());
              if (msg) showToast?.(msg);
            }}
          >
            <span className="pm-home-friend-icon" aria-hidden><UserPlus size={20} /></span>
            <span className="pm-home-friend-text">
              <b>Invitér en makker</b>
              <small>Send et link, så kan I spille sammen</small>
            </span>
            <ChevronRight size={18} aria-hidden />
          </button>
        </>
      ) : null;

  // Uden åbne kampe er "sig til, når der kommer en" det bedste, vi kan tilbyde (dec. 2026: kun 2 af
  // 57 nye spillere havde slået det til). Står efter det, man kan gøre nu, ikke øverst på siden.
  const homePush = (
        <PushNudge userId={user?.id} title={nothingPlanned ? 'Få besked, når der kommer en kamp' : 'Få besked, hvis din kamp ændres'} />
      );

  // Kampe, resultater, turneringer, ligaer og nye spillere: altid mindst seks (src/lib/homeNyt.js).
  const homeFeed = feedLoading || !shownPlayerIds ? <HomeGhost blocks={[NYT_MIN * 66]} /> : <HomeNyt rows={nytRows} onOpen={openNyt} />;

  // Første gang ventes der, til vi ved, om du har en kamp på vej, og hvilke kampe der er åbne.
  // Så kommer siden samlet. Næste gang står den der med det samme (HOME_FEED_CACHE_BY_USER).
  const homeWaiting = homeReady ? null : (
        <div aria-busy="true">
          {upcomingLoading ? null : homeUpcoming}
          <HomeGhost key={upcomingItems.length > 0 ? 'under-kampen' : 'alt'} blocks={[44, 212, 120]} />
        </div>
      );

  return (
    <div className="pm-home">
      {/* Fælles toplinje: hilsen med fornavn + klokken (mobil) */}
      {/* Hvor og hvornaar, over hilsenen (H-designet). Byen vises kun, hvis den staar i profilen. */}
      <p className="pm-home-where">
        {[regionDisplayLabel(user?.area) || user?.area || null, todayLabel].filter(Boolean).join(' · ')}
      </p>
      <ScreenHeader
        // Kort hilsen, saa der er plads til beskeder og klokken paa telefonen.
        title={firstName ? `Klar til kamp, ${firstName}?` : greetingText}
        bellTourForceOpen={tourForceNotificationOpen}
      />
      <EmailConfirmReminder user={authUser} />

      {/* Kun rigtige kampagner. "Månedens mester" vises først, når den har rigtige data. */}
      <GrowthCampaignBanner />

      {/* "Passede niveauet?" efter de første 1-3 kampe */}
      <LevelCheckCard user={user} showToast={showToast} />

      {/* Seeking onboarding prompt */}
      {showToast ? <ActiveSeekingOnboardingPrompt user={user} showToast={showToast} deferred={deferOnboardingPrompt} /> : null}

      {/* Invitationer */}
      {inviteItems.length > 0 && (
        <div style={{ marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '6px 0 10px' }}>
            <h2 className="pm-home-h">Invitationer</h2>
            <span style={{ fontSize: 12, fontWeight: 600, padding: '3px 10px', borderRadius: 999, background: 'var(--pm-surface-muted)', color: 'var(--pm-accent)', border: '1px solid var(--pm-americano-tie-border)', whiteSpace: 'nowrap' }}>
              {countLabel(inviteItems.length, 'ny', 'nye')}
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {inviteItems.map((it) => (
              <div key={it.key} className="pm-home-invite">
                <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                  {it.kind === 'inbound' ? (
                    <AvatarCircle avatar={it.reqUserEmoji} name={it.reqUserName} size={40} emojiSize="17px" style={{ background: it.bg, color: it.tone }} />
                  ) : (
                    <div style={{ width: 40, height: 40, borderRadius: '50%', background: it.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, flexShrink: 0 }} aria-hidden="true">
                      {it.icon}
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="pm-home-invite-title">{it.title}</div>
                    {it.subtitle ? <div className="pm-home-invite-sub">{it.subtitle}</div> : null}
                  </div>
                  <span style={{ fontSize: 12, lineHeight: 1.34, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: it.bg, color: it.tone, flexShrink: 0 }}>{it.tag}</span>
                </div>
                {it.kind === 'inbound' ? (
                  <div className="pm-home-invite-actions">
                    <button type="button" className="pm-home-invite-primary" disabled={busyInviteId === it.key} onClick={() => approveInvite(it)}>
                      Godkend
                    </button>
                    <button type="button" className="pm-home-invite-secondary" disabled={busyInviteId === it.key} onClick={() => rejectInvite(it)}>
                      Afvis
                    </button>
                  </div>
                ) : (
                  <div className="pm-home-invite-actions">
                    <button type="button" className="pm-home-invite-primary" onClick={() => setTab(it.target.tab, { search: it.target.search })}>
                      Se invitationen
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {homeFailed ? <ErrorState title="Noget kunne ikke hentes" onRetry={retryHome} /> : null}

      {homeWaiting || (homeTwoColumns ? (
        <div className="pm-home-cols">
          <div className="pm-home-col pm-home-col--main">
            {homeUpcoming}
            {homeOpenMatchesSection}
            {homePush}
            {homeStart}
            {homeSoeger}
            {homeFeed}
          </div>
          <aside className="pm-home-col pm-home-col--side" aria-label="Overblik">
            {homeStats}
            {homeMakkere}
            {homeRanking}
          </aside>
        </div>
      ) : (
        // Telefonen (ejeren 16. dec. 2026): kun det, man åbner Hjem for. Din næste kamp,
        // kampe du kan melde dig til (eller "Opret kamp"), makkere nær dig, dine tal, ranglisten og lidt
        // aktivitet. Kortet, genvejene, filter-boksen og ELO-forklaringen er fjernet; de
        // findes på Kampe, i bundmenuen og under Profil.
        <>
          {homeUpcoming}
          {homeOpenMatchesSection}
          {homePush}
          {homeMakkere}
          {homeStart}
          {homeStats}
          {homeRanking}
          {homeSoeger}
          {homeFeed}
        </>
      ))}

      {viewPlayer && (
        <PlayerProfileModal
          player={viewPlayer}
          onClose={() => setViewPlayer(null)}
          onMessage={() => {
            const p = viewPlayer;
            setTab('beskeder', { search: playerChatSearch(p.id), state: playerChatState(p) });
          }}
        />
      )}
    </div>
  );
}
