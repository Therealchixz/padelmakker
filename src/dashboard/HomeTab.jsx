import { useMemo, useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { DateTime } from 'luxon';
import { useAuth } from '../lib/AuthContext';
import { theme, btn, font } from '../lib/platformTheme';
import { resolveDisplayName } from '../lib/platformUtils';
import { supabase } from '../lib/supabase';
import { fetchCourtsCached } from '../lib/courtsCache';
import { Users, MapPin, Swords, CalendarPlus, ChevronRight, X, TrendingUp, TrendingDown, Trophy, Zap, MessageCircle, AlertTriangle } from 'lucide-react';
import '../styles/home.css';

// Kortet (Leaflet + bane-listen) hentes foerst, naar Hjem viser det.
const HomeNearbyMapLazy = lazy(() => import('../components/HomeNearbyMap'));
import { AvatarCircle } from '../components/AvatarCircle';
import { ScreenHeader } from '../components/ScreenHeader';
import { EmailConfirmReminder } from '../components/EmailConfirmReminder';
import { AppModal } from '../components/AppModal';

import { PlayerProfileModal } from './PlayerProfileModal';
import { HOME_FEED_CACHE_TTL_MS } from '../lib/platformConstants';
import { formatPlaytomicLevel, formatMatchLevelRangeLabel, profilePlaytomicLevel, eloRangeToLevelRange } from '../lib/padelLevelUtils';
import { mergeKampeSessionPrefs } from '../lib/kampeSessionPrefs';
import { parseMatchLevelRange } from '../lib/matchLevelRange';
import { matchTimeLabel, relativeDayLabelDa } from '../lib/matchDisplayUtils';
import { regionDisplayLabel, APP_REGIONS } from '../lib/appRegions';
import { getTournamentFormatLabel, resolveAmericanoCourtName } from '../features/americano/americanoDisplayUtils';
import { TOURNAMENT_MODE_LABEL } from '../lib/tournamentCopy';
import { seekingActivityLabelForRow } from '../lib/seekingActivityLabel';
import { createNotification } from '../lib/notifications';
import { addMatchToCalendar } from '../lib/calendarExport';
import { playerChatSearch, playerChatState } from '../lib/playerChat';
import { shouldShowIosInstallHint, dismissIosInstallHint } from '../lib/iosInstallPrompt';
import { toggleHomeFeedFilter } from '../lib/homeFeedFilters';
import { SEEK_FEED_QUERY_TTL_MS, expandProfilesToSeekingFeedRows } from '../lib/seekingFeedTtl';
import { ActiveSeekingOnboardingPrompt } from '../components/ActiveSeekingOnboardingPrompt';
import { PlayIntentPanel } from '../components/PlayIntentPanel';
import { LevelCheckCard } from '../components/LevelCheckCard';
import {
  normalizeMatchSearchPrefs,
  isMatchFilterActive,
  countOpenMatchesMatchingFilter,
} from '../lib/matchSearchFilterUtils';
import { GrowthCampaignBanner } from '../components/GrowthCampaignBanner';
import { useMediaQuery, DESKTOP_TWO_COLUMN_QUERY } from '../lib/useMediaQuery';
import { statsFromEloHistoryRows, useProfileEloBundle } from '../lib/eloHistoryUtils';
import { MATCH_PLAYERS_SAFE_SELECT, fetchProfilesByIdMap } from '../lib/profileQueries';
import { nameInitials } from '../lib/nameInitials';
import { isAvatarUrl } from '../lib/avatarUpload';
import { isDefaultAvatar } from '../components/PadelRacketIcon';
import { sharePadelMatch } from '../lib/shareUtils';
import { shareResultToastMessage } from '../lib/shareFeedback';

const HOME_FEED_CACHE_BY_USER = new Map();

const HOME_FEED_FILTERS = [
  { id: 'kampe', label: 'Kampe', icon: '⚔️', types: ['match_group', 'elo', 'open_match'] },
  { id: 'americano', label: TOURNAMENT_MODE_LABEL, icon: '🎾', types: ['americano_winner', 'americano_registration'] },
  { id: 'liga', label: 'Liga', icon: '🏆', types: ['liga_completed', 'league_new'] },
  { id: 'spillere', label: 'Spillere', icon: '⚡', types: ['elo_milestone', 'seeking_player'] },
];

/** Sted for turnering/kamp: bane-navn, ellers opretterens region. */
function activityLocationLabel(courtName, creatorArea) {
  return openMatchLocationChipLabel(courtName, creatorArea);
}

/** Chip-tekst for sted: bane-navn, eller opretterens region når bane ikke er valgt. */
function openMatchLocationChipLabel(court, creatorArea) {
  const c = String(court || '').trim();
  const unset =
    !c || c.toLowerCase() === 'bane ikke valgt' || c === 'Bane ikke valgt endnu' || c === 'Ukendt bane';
  if (!unset) return c;
  const area = String(creatorArea || '').trim();
  if (!area) return null;
  return regionDisplayLabel(area) || area;
}

/** "I dag kl. 19:30", "I morgen kl. 10:00", "Onsdag kl. 10:00" eller "Ons. 25. nov. kl. 10:00" til kortet "Din næste kamp". */
function homeNextWhen(dateStr, timeStr) {
  if (!dateStr) return '';
  const d = new Date(`${String(dateStr).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const diff = Math.round((d - today) / 86400000);
  let day;
  if (diff === 0) day = 'I dag';
  else if (diff === 1) day = 'I morgen';
  else if (diff > 1 && diff < 7) {
    const w = d.toLocaleDateString('da-DK', { weekday: 'long' });
    day = w.charAt(0).toUpperCase() + w.slice(1);
  } else {
    const w = d.toLocaleDateString('da-DK', { weekday: 'short', day: 'numeric', month: 'short' });
    day = w.charAt(0).toUpperCase() + w.slice(1);
  }
  const t = String(timeStr || '').slice(0, 5);
  return /^\d{2}:\d{2}$/.test(t) ? `${day} kl. ${t}` : day;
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

/** Brugerens kommende 2v2, turneringer og ligakampe — køres parallelt med aktivitetsfeed. */
async function fetchHomeUpcomingItems(userId) {
  const now = new Date();
  const todayYMD = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const [mRes, amRes, ltRes] = await Promise.all([
    supabase.from('match_players')
      .select('matches!inner(id, date, time, time_end, court_name, status, current_players, max_players, level_range)')
      .eq('user_id', userId)
      .gte('matches.date', todayYMD)
      .in('matches.status', ['open', 'full', 'in_progress'])
      .order('date', { referencedTable: 'matches', ascending: true })
      .limit(8),
    supabase.from('americano_participants')
      .select('americano_tournaments!inner(id, name, tournament_date, time_slot, status, format)')
      .eq('user_id', userId)
      .gte('americano_tournaments.tournament_date', todayYMD)
      .neq('americano_tournaments.status', 'completed')
      .order('tournament_date', { referencedTable: 'americano_tournaments', ascending: true })
      .limit(8),
    supabase.from('league_teams')
      .select('id, name, league_id, leagues!inner(id, name, status)')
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
    const statusLabel = m.status === 'in_progress' ? 'I gang' : m.status === 'full' ? 'Fuld' : 'Åben';
    const statusTone = m.status === 'in_progress' ? theme.text : m.status === 'full' ? theme.textMid : theme.green;
    const statusBg = m.status === 'in_progress' ? theme.surfaceMuted : m.status === 'full' ? theme.surfaceMuted : theme.greenBg;
    const players = (m.current_players != null && m.max_players != null) ? `${m.current_players}/${m.max_players} spillere` : '';
    items.push({
      key: `m-${m.id}`, kind: 'match', when: homeNextWhen(m.date, m.time), tone: statusTone, bg: statusBg, badge: homeDayMonBadge(m.date), sortKey: `${m.date} ${m.time || ''}`,
      title: <strong style={{ fontWeight: 700 }}>{m.court_name || 'Padelkamp'}</strong>, titleText: m.court_name || 'Padelkamp', tag: '2v2',
      statusLabel,
      subtitle: [m.time ? `Kl. ${m.time}` : null, players].filter(Boolean).join(' · '),
      target: { tab: 'kampe', search: `focus=${encodeURIComponent(String(m.id))}` },
      match: m,
    });
  }

  for (const r of (amRes.data || [])) {
    const t = r.americano_tournaments;
    if (!t) continue;
    const fmt = String(t.format || '').toLowerCase() === 'mexicano' ? 'Mexicano' : 'Americano';
    // Du står på listen, fordi du er tilmeldt: "Tilmeldt" før start, "I gang" når den spilles.
    const statusLabel = t.status === 'playing' ? 'I gang' : 'Tilmeldt';
    items.push({
      key: `am-${t.id}`, kind: 'americano', when: homeNextWhen(t.tournament_date, t.time_slot), tone: theme.warm, bg: theme.warmBg, badge: homeDayMonBadge(t.tournament_date), sortKey: `${t.tournament_date} ${t.time_slot || ''}`,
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
    for (const lm of (lmRes.data || [])) {
      const involvesMe = myTeamIds.has(lm.team1_id) || myTeamIds.has(lm.team2_id);
      if (!involvesMe) continue;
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
        id: String(r.user_id),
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

/** Data til kampvisningen for en aaben 2v2-kamp (bruges af "Aabne kampe" og aktiviteten). */
function openMatchViewPayload(row) {
  return {
    kind: "open",
    matchId: row.matchId,
    title: `${row.creatorName} søger spillere`,
    createdAt: row.created_at,
    date: row.date,
    time: row.time,
    timeEnd: row.timeEnd,
    court: row.court,
    booked: row.booked,
    eloMin: row.eloMin,
    eloMax: row.eloMax,
    description: row.description,
    creatorName: row.creatorName,
    creatorAvatar: row.creatorAvatar,
    creatorArea: row.creatorArea,
    players: row.players,
    playerCount: row.playerCount,
  };
}

export function HomeTab({ user, setTab, showToast, tourForceNotificationOpen = false, deferOnboardingPrompt = false }) {
  const { user: authUser } = useAuth();
  // Computer: to kolonner (dine kampe og aktivitet til venstre, overblik til højre).
  const homeTwoColumns = useMediaQuery(DESKTOP_TWO_COLUMN_QUERY);
  // Dine tal (ELO, kampe, sejre) hentes som på Profil: fra kamphistorikken, ellers fra
  // profilen. Så står der det samme tal på Hjem og Profil (ejeren 16. dec. 2026).
  const homeEloSyncKey = `${user?.elo_rating}|${user?.games_played}|${user?.games_won}`;
  const { bundleLoading: homeBundleLoading, profileFresh: homeProfileFresh, ratedRows: homeRatedRows } = useProfileEloBundle(user?.id, homeEloSyncKey);
  const homeHistStats = useMemo(() => statsFromEloHistoryRows(homeRatedRows), [homeRatedRows]);

  // Ranglisten i din landsdel (tre raekker omkring dig). Hentes, naar dine tal er klar,
  // saa din ELO er den samme som i tal-striben og paa Ranglisten.
  const homeArea = String(user?.area || '').trim();
  const homeMyElo = homeHistStats?.elo ?? Math.round(Number((homeProfileFresh || user)?.elo_rating) || 1000);
  const homeMyGames = homeHistStats?.games ?? (Number((homeProfileFresh || user)?.games_played) || 0);
  const [homeRank, setHomeRank] = useState(null);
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
  }, [user?.id, homeArea, homeMyElo, homeMyGames, homeBundleLoading]);
  const [viewTournament, setViewTournament] = useState(null);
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
  const [upcomingItems, setUpcomingItems] = useState([]);
  const [upcomingLoadError, setUpcomingLoadError] = useState('');
  const [upcomingLoading, setUpcomingLoading] = useState(true);

  // Invitationer: (1) anmodninger om at komme med i DINE kampe, (2) holdinvitationer i ligaen, (3) dine egne ventende anmodninger.
  const [inviteItems, setInviteItems] = useState([]);
  const [invitesLoadError, setInvitesLoadError] = useState('');
  useEffect(() => {
    if (!user?.id) {
      setInviteItems([]);
      setInvitesLoadError('');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        setInvitesLoadError('');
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
            key: `inb-${r.id}`, kind: 'inbound', icon: r.user_emoji || '🎾', tone: theme.green, bg: theme.greenBg, tag: 'Anmodning',
            title: <><strong style={{ fontWeight: 700 }}>{r.user_name || 'En spiller'}</strong> vil være med</>,
            subtitle: `${m.court_name || 'din kamp'}${sd ? ` · ${sd}` : ''}${m.time ? ` · ${m.time}` : ''}`,
            reqId: r.id, matchId: m.id, reqUserId: r.user_id, reqUserName: r.user_name || 'En spiller', reqUserEmoji: r.user_emoji,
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
        if (!cancelled) {
          setInviteItems([]);
          setInvitesLoadError(err?.message || 'Kunne ikke hente invitationer.');
        }
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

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
      if (!data?.success) throw new Error(data?.error || "Ukendt fejl");
      const myName = resolveDisplayName(user, user);
      await createNotification(it.reqUserId, "match_join", "Anmodning godkendt! 🎾",
        `${myName} har godkendt din tilmeldingsanmodning.`, it.matchId).catch(() => {});
      setInviteItems((prev) => prev.filter((x) => x.key !== it.key));
    } catch (e) {
      console.warn("home approve invite:", e?.message || e);
      showToast?.(e?.message || "Kunne ikke godkende anmodningen.");
    } finally {
      setBusyInviteId(null);
    }
  }, [busyInviteId, user, showToast]);
  const rejectInvite = useCallback(async (it) => {
    if (busyInviteId) return;
    setBusyInviteId(it.key);
    try {
      const { error } = await supabase.from("match_join_requests")
        .update({ status: "rejected" }).eq("id", it.reqId);
      if (error) throw error;
      await createNotification(it.reqUserId, "match_join", "Anmodning afvist",
        "Din anmodning om at deltage i kampen er desværre ikke godkendt.", it.matchId).catch(() => {});
      setInviteItems((prev) => prev.filter((x) => x.key !== it.key));
    } catch (e) {
      console.warn("home reject invite:", e?.message || e);
      showToast?.(e?.message || "Kunne ikke afvise anmodningen.");
    } finally {
      setBusyInviteId(null);
    }
  }, [busyInviteId, showToast]);

  const fetchIdRef = useRef(0);
  const [feed, setFeed] = useState([]);
  const [americanoFeed, setAmericanoFeed] = useState([]);
  const [ligaFeed, setLigaFeed] = useState([]);
  const [openMatchFeed, setOpenMatchFeed] = useState([]);
  const [americanoRegFeed, setAmericanoRegFeed] = useState([]);
  const [milestoneFeed, setMilestoneFeed] = useState([]);
  const [seekingFeed, setSeekingFeed] = useState([]);
  const [leagueNewFeed, setLeagueNewFeed] = useState([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedLoadError, setFeedLoadError] = useState(null);
  const [showNiveauEloHint, setShowNiveauEloHint] = useState(false);
  // iOS: Web Push kræver en installeret PWA → vis et synligt banner på hjem-skærmen.
  const [showIosInstallHint, setShowIosInstallHint] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem('pm_niveau_elo_hint_v1') === '1') return;
      setShowNiveauEloHint(true);
    } catch {
      /* private mode */
    }
  }, []);

  useEffect(() => {
    // Sættes i en effect (ikke ved initial render) så server/klient matcher og
    // navigator/matchMedia kun læses i browseren.
    setShowIosInstallHint(shouldShowIosInstallHint());
  }, []);
  const [viewLeague, setViewLeague] = useState(null);
  const [viewMatch, setViewMatch] = useState(null);
  const closeViewTournament = useCallback(() => setViewTournament(null), []);
  const closeViewMatch = useCallback(() => setViewMatch(null), []);
  const closeViewLeague = useCallback(() => setViewLeague(null), []);
  const openMatchInKampe = useCallback((matchId) => {
    setViewMatch(null);
    mergeKampeSessionPrefs(user.id, { format: 'padel' });
    setTab('kampe', { search: `focus=${encodeURIComponent(String(matchId))}` });
  }, [setTab, user.id]);

  // Fem ad gangen, så Hjem ikke bliver en lang liste (ejeren 16. dec. 2026; før 10).
  const FEED_INITIAL_COUNT = 5;
  const FEED_PAGE_SIZE = 10;
  const FILTER_STORAGE_KEY = `pm_feed_filters_${user.id}`;
  const [activeFilters, setActiveFilters] = useState(() => {
    try {
      const saved = localStorage.getItem(FILTER_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return new Set(parsed);
      }
    } catch (e) {
      console.warn('[home-feed] Kunne ikke læse gemte feed-filtre:', e);
    }
    return new Set(HOME_FEED_FILTERS.map(f => f.id));
  });
  const toggleFilter = (id) => {
    setActiveFilters((prev) => {
      const next = toggleHomeFeedFilter(
        prev,
        id,
        HOME_FEED_FILTERS.map((f) => f.id),
      );
      try {
        localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify([...next]));
      } catch (e) {
        console.warn('[home-feed] Kunne ikke gemme feed-filtre:', e);
      }
      return next;
    });
  };
  const allActive = activeFilters.size === HOME_FEED_FILTERS.length;
  const [visibleFeedCount, setVisibleFeedCount] = useState(FEED_INITIAL_COUNT);
  const enableAllFilters = () => {
    const all = new Set(HOME_FEED_FILTERS.map(f => f.id));
    setActiveFilters(all);
    try {
      localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify([...all]));
    } catch (e) {
      console.warn('[home-feed] Kunne ikke gemme feed-filtre:', e);
    }
  };
  const enabledTypes = useMemo(
    () => new Set(HOME_FEED_FILTERS.filter(f => activeFilters.has(f.id)).flatMap(f => f.types)),
    [activeFilters]
  );
  useEffect(() => {
    setVisibleFeedCount(FEED_INITIAL_COUNT);
  }, [activeFilters]);

  const applyFeedPayload = useCallback((payload) => {
    if (!payload) return;
    setFeed(payload.feed || []);
    setAmericanoFeed(payload.americanoFeed || []);
    setLigaFeed(payload.ligaFeed || []);
    setOpenMatchFeed(payload.openMatchFeed || []);
    setAmericanoRegFeed(payload.americanoRegFeed || []);
    setMilestoneFeed(payload.milestoneFeed || []);
    setSeekingFeed(payload.seekingFeed || []);
    setLeagueNewFeed(payload.leagueNewFeed || []);
    if (Array.isArray(payload.upcomingItems)) {
      setUpcomingItems(payload.upcomingItems);
      setUpcomingLoading(false);
      setUpcomingLoadError('');
    }
  }, []);

  const fetchFeed = useCallback(async ({ silent = false } = {}) => {
    const fetchId = ++fetchIdRef.current;
    let watchdog = null;
    if (!silent) {
      setFeedLoading(true);
      setFeedLoadError(null);
      setUpcomingLoading(true);
      setUpcomingLoadError('');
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
          if (fetchIdRef.current === fetchId) {
            setUpcomingItems([]);
            setUpcomingLoadError(err?.message || 'Kunne ikke hente kommende kampe.');
          }
          return [];
        })
      : Promise.resolve([]);
    void upcomingPromise.then((items) => {
      if (fetchIdRef.current !== fetchId) return;
      setUpcomingItems(items);
      setUpcomingLoading(false);
      if (items.length) setUpcomingLoadError('');
    });
    try {
      const today = new Date().toISOString().split('T')[0];
      const sinceSeeking = new Date(Date.now() - SEEK_FEED_QUERY_TTL_MS).toISOString();
      const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

      // Round 1: alle primære queries i parallel
      const [
        eloRes, completedAmRes, completedLigaRes,
        openMatchRes, regAmRes, seekingRes, newLigaRes,
      ] = await Promise.allSettled([
        supabase.from('elo_history')
          .select('user_id, result, change, old_rating, new_rating, date, created_at, match_id, profiles(full_name, name, avatar)')
          .gte('created_at', since30d)
          .neq('change', 0).not('change', 'is', null).neq('result', 'adjustment')
          .order('created_at', { ascending: false, nullsFirst: false }).limit(100),
        supabase.from('americano_tournaments')
          .select('id, name, tournament_date, updated_at, format').eq('status', 'completed')
          .order('updated_at', { ascending: false }).limit(5),
        supabase.from('leagues')
          .select('id, name, updated_at').eq('status', 'completed')
          .order('updated_at', { ascending: false }).limit(5),
        supabase.from('matches')
          .select('id, creator_id, date, time, time_end, court_name, level_range, description, created_at').eq('status', 'open')
          .gte('date', today).order('created_at', { ascending: false }).limit(5),
        supabase.from('americano_tournaments')
          .select('id, name, tournament_date, time_slot, player_slots, court_id, court_name, creator_id, created_at, format').eq('status', 'registration')
          .order('created_at', { ascending: false }).limit(5),
        supabase.from('profiles')
          .select('id, full_name, name, avatar, level, area, intent_now, seeking_match_at, match_search_prefs, makker_search_prefs')
          .eq('seeking_match', true).gt('seeking_match_at', sinceSeeking)
          .order('seeking_match_at', { ascending: false, nullsFirst: false }).limit(5),
        supabase.from('leagues')
          .select('id, name, status, created_at').in('status', ['registration', 'active'])
          .order('created_at', { ascending: false }).limit(5),
      ]);
      const round1Results = {
        eloRes, completedAmRes, completedLigaRes, openMatchRes, regAmRes, seekingRes, newLigaRes,
      };
      for (const [key, result] of Object.entries(round1Results)) {
        if (result.status === 'rejected') console.warn('[home-feed] Round1 query fejlede:', key, result.reason);
      }
      const anyRound1Ok = Object.values(round1Results).some((r) => r.status === 'fulfilled');
      if (!anyRound1Ok) {
        throw new Error('Kunne ikke hente aktivitet');
      }

      const eloFull     = (eloRes.value?.data         || []).filter(r => Number(r.change) !== 0);
      const completedAm = completedAmRes.value?.data   || [];
      const completedLg = completedLigaRes.value?.data || [];
      const openMatches = openMatchRes.value?.data     || [];
      const regAm       = regAmRes.value?.data         || [];
      const seeking     = seekingRes.value?.data       || [];
      const newLiga     = newLigaRes.value?.data       || [];

      const matchIds       = [...new Set(eloFull.filter(r => r.match_id).map(r => r.match_id))];
      const completedAmIds = completedAm.map(t => t.id);
      const completedLgIds = completedLg.map(l => l.id);
      const creatorIds     = [...new Set([
        ...openMatches.map(m => m.creator_id),
        ...regAm.map(t => t.creator_id),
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
        matchIds.length       ? supabase.from('match_results').select('match_id, score_display, match_winner').in('match_id', matchIds)                                                                                                       : Promise.resolve({ data: [] }),
        matchIds.length       ? supabase.from('matches').select('id, court_name, description').in('id', matchIds)                                                                                                                                : Promise.resolve({ data: [] }),
        completedAmIds.length ? supabase.from('americano_participants').select('id, tournament_id, user_id, display_name').in('tournament_id', completedAmIds)                                                                                   : Promise.resolve({ data: [] }),
        completedAmIds.length ? supabase.from('americano_matches').select('tournament_id, team_a_p1, team_a_p2, team_b_p1, team_b_p2, team_a_score, team_b_score').in('tournament_id', completedAmIds)                                           : Promise.resolve({ data: [] }),
        completedAmIds.length ? supabase.from('americano_elo_history').select('tournament_id, user_id, old_rating, new_rating, change').in('tournament_id', completedAmIds)                                                                     : Promise.resolve({ data: [] }),
        completedLgIds.length ? supabase.from('league_teams').select('id, league_id, name, player1_id, player1_name, player1_avatar, player2_id, player2_name, player2_avatar').eq('status', 'ready').in('league_id', completedLgIds)            : Promise.resolve({ data: [] }),
        completedLgIds.length ? supabase.from('league_matches').select('league_id, team1_id, team2_id, winner_id, score_text').eq('status', 'reported').in('league_id', completedLgIds)                                                         : Promise.resolve({ data: [] }),
        creatorIds.length     ? supabase.from('profiles').select('id, full_name, name, avatar, area').in('id', creatorIds)                                                                                                                       : Promise.resolve({ data: [] }),
        regAmIds.length       ? supabase.from('americano_participants').select('tournament_id').in('tournament_id', regAmIds)                                                                                                                     : Promise.resolve({ data: [] }),
        newLigaIds.length     ? supabase.from('league_teams').select('league_id').in('league_id', newLigaIds).eq('status', 'ready')                                                                                                              : Promise.resolve({ data: [] }),
        openMatchIds.length   ? supabase.from('match_players').select('match_id, user_id, user_name, user_emoji, team').in('match_id', openMatchIds)                                                                                            : Promise.resolve({ data: [] }),
        fetchCourtsCached(),
      ]);
      const round2Results = {
        mResultsRes, mDetailsRes, amPartsRes, amMatchesRes, amEloRes, lgTeamsRes, lgMatchesRes, creatorProfilesRes, regAmPartsRes, newLgTeamsRes, openMatchPlayersRes, courtsRes,
      };
      for (const [key, result] of Object.entries(round2Results)) {
        if (result.status === 'rejected') console.warn('[home-feed] Round2 query fejlede:', key, result.reason);
      }

      // Round 3: Americano avatar-opslag (afhænger af participants fra Round 2)
      const amParts = amPartsRes.value?.data || [];
      const amEloRows = amEloRes.value?.data || [];
      const amEloByTournamentUser = {};
      amEloRows.forEach((r) => {
        if (!r?.tournament_id || !r?.user_id) return;
        amEloByTournamentUser[`${r.tournament_id}:${r.user_id}`] = {
          old_rating: r.old_rating,
          new_rating: r.new_rating,
          change: r.change,
        };
      });
      const amUserIds = [...new Set(amParts.map(p => p.user_id).filter(Boolean))];
      let amAvatarMap = {};
      if (amUserIds.length) {
        const { data: amProfiles } = await supabase.from('profiles').select('id, avatar').in('id', amUserIds);
        (amProfiles || []).forEach(p => { amAvatarMap[String(p.id)] = p.avatar; });
      }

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
        groupedFeed.push({
          type: 'match_group', match_id: row.match_id, created_at: row.created_at,
          players: sameMatch.map(r => ({ id: r.user_id, name: r.profiles?.full_name || r.profiles?.name || 'Spiller', avatar: r.profiles?.avatar || '🎾', change: Number(r.change), win: r.result === 'win' })),
          score: mInfo?.results?.score_display || '—', winner: mInfo?.results?.match_winner,
          court: mInfo?.details?.court_name || 'Bane', description: mInfo?.details?.description,
        });
      });

      // Americano afsluttede
      const amMatches = amMatchesRes.value?.data || [];
      const completedAmFeed = completedAm.map(t => {
        const tParts = amParts.filter(p => p.tournament_id === t.id);
        const tMatches = amMatches.filter(m => m.tournament_id === t.id);
        const totals = {};
        tParts.forEach(p => { totals[p.id] = 0; });
        tMatches.forEach(m => {
          if (m.team_a_score == null || m.team_b_score == null) return;
          const add = (pid, pts) => { totals[pid] = (totals[pid] || 0) + pts; };
          add(m.team_a_p1, m.team_a_score); add(m.team_a_p2, m.team_a_score);
          add(m.team_b_p1, m.team_b_score); add(m.team_b_p2, m.team_b_score);
        });
        let bestPart = null, bestPts = -1;
        tParts.forEach(p => { const pts = totals[p.id] || 0; if (pts > bestPts) { bestPts = pts; bestPart = p; } });
        if (!bestPart) return null;
        const leaderboard = tParts
          .map((p) => {
            const eloRow = amEloByTournamentUser[`${t.id}:${p.user_id}`];
            return {
              name: p.display_name,
              points: totals[p.id] || 0,
              userId: p.user_id,
              avatar: amAvatarMap[String(p.user_id)] || '🎾',
              eloChange: eloRow ? Number(eloRow.change) : null,
              oldRating: eloRow?.old_rating ?? null,
              newRating: eloRow?.new_rating ?? null,
            };
          })
          .sort((a, b) => b.points - a.points);
        const winnerRow = leaderboard[0] || null;
        return {
          type: 'americano_winner',
          format: t.format || 'americano',
          userId: bestPart.user_id,
          name: bestPart.display_name,
          points: bestPts,
          tournamentName: t.name,
          tournamentId: t.id,
          leaderboard,
          winnerEloChange: winnerRow?.eloChange ?? null,
          avatar: amAvatarMap[String(bestPart.user_id)] || '🏆',
          created_at: t.updated_at || t.tournament_date,
        };
      }).filter(Boolean);

      // Liga afsluttede
      const lgTeams = lgTeamsRes.value?.data || [];
      const lgMatches = lgMatchesRes.value?.data || [];
      const completedLgFeed = completedLg.map(l => {
        const lTeams = lgTeams.filter(t => t.league_id === l.id);
        const lMs = lgMatches.filter(m => m.league_id === l.id);
        const map = {};
        for (const t of lTeams) map[t.id] = { ...t, points: 0, wins: 0, losses: 0 };
        for (const m of lMs) {
          if (!m.winner_id) continue;
          const winner = map[m.winner_id];
          const loserId = m.winner_id === m.team1_id ? m.team2_id : m.team1_id;
          const loser = loserId ? map[loserId] : null;
          const tb = m.score_text && /7-6|6-7/.test(m.score_text);
          if (winner) { winner.wins++; winner.points += 3; }
          if (loser) { loser.losses++; if (tb) loser.points += 1; }
        }
        const standings = Object.values(map).sort((a, b) => b.points - a.points);
        if (!standings.length) return null;
        return { type: 'liga_completed', leagueId: l.id, leagueName: l.name, champion: standings[0], standings, created_at: l.updated_at };
      }).filter(Boolean);

      // Åbne kampe
      const pMap = {};
      (creatorProfilesRes.value?.data || []).forEach(p => { pMap[p.id] = p; });
      const openPlayersByMatch = {};
      (openMatchPlayersRes.value?.data || []).forEach((pl) => {
        if (!openPlayersByMatch[pl.match_id]) openPlayersByMatch[pl.match_id] = [];
        openPlayersByMatch[pl.match_id].push(pl);
      });
      const openMatchFeed_ = openMatches.map(m => {
        const p = pMap[m.creator_id] || {};
        const { min: eloMin, max: eloMax, booked } = parseMatchLevelRange(m.level_range);
        const players = (openPlayersByMatch[m.id] || []).map((pl) => ({
          userId: pl.user_id,
          name: pl.user_name || 'Spiller',
          avatar: pl.user_emoji || '🎾',
          team: pl.team,
        }));
        const courtRaw = String(m.court_name || '').trim();
        const court =
          courtRaw && courtRaw.toLowerCase() !== 'bane ikke valgt'
            ? courtRaw
            : booked === false
              ? 'Bane ikke valgt endnu'
              : 'Ukendt bane';
        return {
          type: 'open_match',
          matchId: m.id,
          creatorName: p.full_name || p.name || 'En spiller',
          creatorAvatar: p.avatar || '🎾',
          creatorArea: p.area || '',
          creatorId: m.creator_id,
          date: m.date,
          time: m.time,
          timeEnd: m.time_end,
          court,
          booked,
          eloMin,
          eloMax,
          description: m.description || '',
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
        const location = activityLocationLabel(courtName, creatorArea);
        return {
          type: 'americano_registration',
          format: t.format || 'americano',
          tournamentId: t.id,
          name: t.name,
          date: t.tournament_date,
          time: t.time_slot,
          location,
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
        milestoneItems.push({ type: 'elo_milestone', userId: r.user_id, name: r.profiles?.full_name || r.profiles?.name || 'En spiller', avatar: r.profiles?.avatar || '🎾', milestone, created_at: r.created_at });
        if (milestoneItems.length >= 3) break;
      }

      // Søger kamp/makker — én feed-række pr. aktiv kanal
      const seekingFeed_ = expandProfilesToSeekingFeedRows(seeking, { excludeUserId: user?.id }).slice(0, 6);

      // Nye/aktive ligaer
      const lgTeamCounts = {};
      (newLgTeamsRes.value?.data || []).forEach(t => { lgTeamCounts[t.league_id] = (lgTeamCounts[t.league_id] || 0) + 1; });
      const leagueNewFeed_ = newLiga.map(l => ({ type: 'league_new', leagueId: l.id, leagueName: l.name, status: l.status, teamCount: lgTeamCounts[l.id] || 0, created_at: l.created_at }));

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
        seekingFeed: seekingFeed_,
        leagueNewFeed: leagueNewFeed_,
        upcomingItems: upcomingItems_,
      };
      applyFeedPayload(payload);
      HOME_FEED_CACHE_BY_USER.set(String(user.id), { at: Date.now(), payload });
      if (fetchIdRef.current === fetchId) setFeedLoadError(null);
    } catch (e) {
      if (fetchIdRef.current === fetchId) {
        console.warn('Feed error:', e);
        setFeedLoadError('Kunne ikke hente aktivitet. Tjek din forbindelse og prøv igen.');
      }
    } finally {
      if (watchdog) clearTimeout(watchdog);
      // En ikke-silent fetch tænder loading-skelettet og skal altid slukke det igen,
      // også selvom en silent baggrunds-fetch i mellemtiden har bumpet fetchId
      // (ellers hænger skelettet for evigt).
      if (!silent) setFeedLoading(false);
    }
  }, [applyFeedPayload, user.id]);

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

  const formatTimeAgo = (iso) => {
    if (!iso) return "";
    const dt = DateTime.fromISO(iso).setLocale("da");
    if (!dt.isValid) return "";
    
    // Hvis det er over en uge siden, vis bare datoen
    if (Math.abs(dt.diffNow('days').days) > 7) {
      return dt.toFormat('d. MMM');
    }
    
    const rel = dt.toRelative();
    // Gør første bogstav stort hvis nødvendigt
    return rel ? rel.charAt(0).toUpperCase() + rel.slice(1) : "";
  };


  // Redesign v4: aktiviteten er en rolig liste med streger, ikke en stak kort.
  const activityRowBaseStyle = {
    display: "flex",
    alignItems: "center",
    gap: "11px",
    borderRadius: 0,
    padding: "12px 2px",
    border: "none",
    borderBottom: "1px solid " + theme.border,
    boxShadow: "none",
    // Baggrund styres af .pm-home-feed-row (hover/tryk).
  };

  // Fyldt handlingsknap (farve + hvid tekst), farvematchet til korttypen — ens bredde på tværs af feedet.
  // Dybde: glans-gradient på toppen + lagdelt skygge + indre lys-kant = "løftet", ikke fladt.
  // Mockup: alle feed-handlinger er små navy-knapper (btn-sm)
  const activityActionBtnStyle = () => ({
    ...btn(false),
    boxSizing: "border-box",
    justifyContent: "center",
    whiteSpace: "nowrap",
    padding: "8px 13px",
    fontSize: "12px",
    fontWeight: 700,
    height: "auto",
    borderRadius: 999,
    border: "none",
    color: "var(--pm-on-accent)",
    background: "var(--pm-navy)",
    boxShadow: "0 1px 2px rgba(16,24,40,0.12)",
    flexShrink: 0,
  });

  const activityBodyStyle = {
    flex: 1,
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    gap: "2px",
  };

  const activityMetaRowStyle = {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    minWidth: 0,
  };

  const activityMetaTextStyle = {
    fontSize: "12px",
    color: theme.textMid,
    fontWeight: 600,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    lineHeight: 1.25,
  };

  const activityTitleStyle = {
    fontSize: "13px",
    fontWeight: 600,
    color: theme.text,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    lineHeight: 1.3,
  };

  const activitySubtitleStyle = {
    fontSize: "12px",
    color: theme.textMid,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    lineHeight: 1.35,
  };

  const activityTypeTagStyle = (tone) => ({
    display: "inline-flex",
    alignItems: "center",
    padding: "2px 8px",
    borderRadius: "999px",
    border: "1px solid " + tone + "44",
    background: theme.surfaceAlt,
    color: tone,
    fontSize: "11px",
    fontWeight: 700,
    letterSpacing: 0,

    flexShrink: 0,
  });

  const activityLeadingSlotStyle = {
    width: "34px",
    minWidth: "34px",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    flexShrink: 0,
  };

  const activityRightRailStyle = {
    display: "flex",
    gap: "2px",
    justifyContent: "flex-end",
    alignItems: "center",
    flexShrink: 0,
  };

  const activityStatPillStyle = (tone) => ({
    fontSize: "11px",
    fontWeight: 700,
    padding: "5px 8px",
    borderRadius: "999px",
    border: "1px solid " + tone + "44",
    color: tone,
    background: theme.surfaceAlt,
    whiteSpace: "nowrap",
  });

  const activityHighlightRowStyle = {
    borderColor: theme.infoBorder,
    boxShadow: theme.shadowAccent,
  };

  const activityCardStyle = (isHighlight) => ({
    ...activityRowBaseStyle,
    ...(isHighlight ? activityHighlightRowStyle : null),
  });

  const renderActivityRowCard = ({
    key,
    isHighlight,
    tone,
    leading,
    tag,
    meta,
    title,
    subtitle,
    open,
    stat,
  }) => (
    // Hele raekken kan trykkes (knappens ::after daekker raekken), saa kun lerknapperne staar frem.
    // Navne inde i raekken ligger ovenpaa og aabner stadig spillerens profil.
    <div key={key} className={open ? 'pm-home-feed-row is-tappable' : 'pm-home-feed-row'} style={activityCardStyle(isHighlight)}>
      <div style={activityLeadingSlotStyle}>{leading}</div>
      <div style={activityBodyStyle}>
        {(tag || meta) ? (
          <div style={activityMetaRowStyle}>
            {tag ? <span style={activityTypeTagStyle(tone || theme.textMid)}>{tag}</span> : null}
            {meta ? <span style={activityMetaTextStyle}>{meta}</span> : null}
          </div>
        ) : null}
        <div style={activityTitleStyle}>{title}</div>
        {subtitle ? <div style={activitySubtitleStyle}>{subtitle}</div> : null}
      </div>
      <div style={activityRightRailStyle}>
        {stat || null}
        {open ? (
          <button type="button" className="pm-home-feed-open" aria-label={open.label} onClick={open.run}>
            {open.icon === 'message' ? <MessageCircle size={18} aria-hidden /> : <ChevronRight size={18} aria-hidden />}
          </button>
        ) : null}
      </div>
    </div>
  );

  const activityGroupLabel = useCallback((iso) => {
    if (!iso) return "Tidligere";
    const dt = DateTime.fromISO(iso);
    if (!dt.isValid) return "Tidligere";
    const now = DateTime.now();
    if (dt.hasSame(now, "day")) return "I dag";
    if (dt.plus({ days: 1 }).hasSame(now, "day")) return "I går";
    return dt.setLocale("da").toFormat("d. MMM");
  }, []);

  const allFeedRows = useMemo(
    () => [...feed, ...americanoFeed, ...ligaFeed, ...openMatchFeed, ...americanoRegFeed, ...milestoneFeed, ...seekingFeed, ...leagueNewFeed]
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()),
    [feed, americanoFeed, ligaFeed, openMatchFeed, americanoRegFeed, milestoneFeed, seekingFeed, leagueNewFeed]
  );

  const filteredFeedRows = useMemo(
    () => allFeedRows.filter((row) => enabledTypes.has(row.type)),
    [allFeedRows, enabledTypes]
  );

  const feedRows = useMemo(
    () => filteredFeedRows.slice(0, visibleFeedCount),
    [filteredFeedRows, visibleFeedCount]
  );

  const canShowMore = filteredFeedRows.length > feedRows.length;
  const canShowLess = feedRows.length > FEED_INITIAL_COUNT;

  const feedRenderItems = useMemo(
    () => feedRows.flatMap((row, index) => {
      const label = activityGroupLabel(row.created_at);
      const prevLabel = index > 0 ? activityGroupLabel(feedRows[index - 1].created_at) : null;
      const showLabel = index > 0 && label !== prevLabel;
      const items = [];
      if (showLabel) {
        items.push({ kind: "label", key: `label-${index}-${label}`, label });
      }
      items.push({ kind: "row", key: `row-${index}`, row, index, isHighlight: index === 0 });
      return items;
    }),
    [feedRows, activityGroupLabel]
  );

  const greetingText = useMemo(() => {
    const h = new Date().getHours();
    if (h < 10) return 'Godmorgen';
    if (h < 12) return 'God formiddag';
    if (h < 18) return 'God eftermiddag';
    return 'God aften';
  }, []);
  const todayLabel = useMemo(
    () => new Date().toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'short' }),
    [],
  );
  const matchFilterPrefs = useMemo(
    () => normalizeMatchSearchPrefs(user?.match_search_prefs, user),
    [user],
  );
  const matchFilterOn = isMatchFilterActive(matchFilterPrefs, user);
  const [filterMatchCount, setFilterMatchCount] = useState(null);

  useEffect(() => {
    if (!user?.id || !matchFilterOn) {
      setFilterMatchCount(null);
      return;
    }
    let cancelled = false;
    countOpenMatchesMatchingFilter(user, matchFilterPrefs, user.id)
      .then((n) => { if (!cancelled) setFilterMatchCount(n); })
      .catch(() => { if (!cancelled) setFilterMatchCount(0); });
    return () => { cancelled = true; };
  }, [user, matchFilterPrefs, matchFilterOn]);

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
      .filter(fitsMyLevel)
      .sort((a, b) => `${a.date || ''} ${a.time || ''}`.localeCompare(`${b.date || ''} ${b.time || ''}`))
      .slice(0, 3);
  }, [openMatchFeed, user]);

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
                  ? <img src={p.avatar} alt="" />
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
  const homeUpcoming = (
      <div style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '18px 0 10px' }}>
          <h2 className="pm-home-h">Dine kommende</h2>
          {!upcomingLoading && upcomingItems.length > 0 && (
            <button type="button" onClick={() => setTab('kampe')} style={{ color: theme.accent, fontWeight: 600, fontSize: 13, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>Se alle</button>
          )}
        </div>
        {upcomingLoadError ? (
          <div>
            <div className="pm-state-card pm-state-card--error">
              <div className="pm-state-icon" aria-hidden="true"><AlertTriangle size={24} /></div>
              <div className="pm-state-title">Kunne ikke hente kommende kampe</div>
              <div className="pm-state-copy">{upcomingLoadError}</div>
            </div>
          </div>
        ) : upcomingLoading ? (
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
        ) : upcomingItems.length === 0 ? (
          <div>
            <button
              type="button"
              onClick={() => setTab('kampe')}
              style={{ background: theme.surface, border: `1px dashed ${theme.border}`, borderRadius: 'var(--pm-radius-sm)', padding: '13px 14px', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', width: '100%', fontFamily: 'inherit', cursor: 'pointer' }}
            >
              <div style={{ width: 46, height: 46, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: theme.surfaceMuted, borderRadius: 'var(--pm-radius-sm)', color: theme.text }}>
                <CalendarPlus size={20} aria-hidden />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14, color: theme.text }}>Ingen kommende kampe</div>
                <div style={{ fontSize: 12, color: theme.textMid, marginTop: 2 }}>Meld dig på en åben kamp, eller opret din egen.</div>
              </div>
              <ChevronRight size={18} color={theme.textLight} aria-hidden style={{ flexShrink: 0 }} />
            </button>
          </div>
        ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {upcomingItems.map((it, idx) => (idx === 0 ? (
            // Den naeste kamp staar som et moerkt kort oeverst (H-designet); resten er rolige raekker.
            // Hele kortet aabner kampen (knappen fylder kortet); "Inviter" ligger ovenpaa.
            <div key={it.key} className="pm-home-next">
              <button
                type="button"
                onClick={() => setTab(it.target.tab, { search: it.target.search })}
                className="pm-home-next-open"
              >
                <span className="pm-home-next-top">
                  <span>Din næste kamp</span>
                  {it.statusLabel ? <span className="pm-home-next-pill">{it.statusLabel}</span> : null}
                </span>
                <span className="pm-home-next-title">
                  {it.kind === 'liga' ? `${it.badge.top} · Liga` : (it.when || `${it.badge.top}. ${it.badge.bottom}`)}
                </span>
                <span className="pm-home-next-name">{homeRowLabel(it)}</span>
                {it.subtitle && !it.roster ? (
                  // Klokken staar allerede i overskriften, saa den gentages ikke her.
                  <span className="pm-home-next-sub">{it.when ? String(it.subtitle).replace(/^Kl\. \d{2}:\d{2} · /, '') : it.subtitle}</span>
                ) : null}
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
                <div style={{ fontSize: 12, color: theme.textMid, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.subtitle}</div>
              </div>
              {it.statusLabel ? (
                <span style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 999, background: it.bg, color: it.tone, border: `1px solid ${it.tone}40`, flexShrink: 0, whiteSpace: 'nowrap' }}>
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
  const homeNearby = user?.latitude != null && user?.longitude != null ? (
        <Suspense fallback={null}>
          <HomeNearbyMapLazy
            user={user}
            openMatches={openMatchFeed}
            onSeeMatches={() => setTab('kampe')}
            onCreateMatch={() => setTab('kampe', { search: 'create=1' })}
            onFindCourt={(v) => setTab('baner', { search: `venue=${encodeURIComponent(v.id)}` })}
            onSeeAllCourts={() => setTab('baner')}
          />
        </Suspense>
      ) : null;

  // Dine tal som en moerk stribe (H-designet). Kun rigtige tal fra profilen.
  const homeStats = (() => {
        const pStats = homeProfileFresh || user || {};
        const elo = homeHistStats?.elo ?? Math.round(Number(pStats.elo_rating) || 1000);
        const games = homeHistStats?.games ?? (Number(pStats.games_played) || 0);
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
  const homeRanking = homeRank && homeRank.rows.length >= 2 ? (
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
  const homePlayIntent = showToast ? (
        <PlayIntentPanel
          user={user}
          showToast={showToast}
          onMatchCreated={() => setTab('kampe')}
          onMessagePlayer={(playerOrId) => {
            const player = playerOrId && typeof playerOrId === 'object' ? playerOrId : { id: playerOrId };
            setTab('beskeder', { search: playerChatSearch(player.id), state: playerChatState(player) });
          }}
        />
      ) : null;

  // Kun én hjælpeboks ad gangen: ELO-forklaringen venter, til iPhone-tippet er skjult.
  const homeEloHint = showNiveauEloHint && !showIosInstallHint && (
        <div
          style={{
            background: theme.surfaceMuted,
            border: `1px solid ${theme.border}`,
            borderRadius: 'var(--pm-radius-sm)',
            padding: '12px 14px',
            marginBottom: '14px',
            fontSize: '13px',
            color: theme.textMid,
            lineHeight: 1.5,
          }}
        >
          <strong style={{ color: theme.text }}>Niveau og ELO er ikke det samme.</strong>{' '}
          Dit valgte niveau bruges til matching. ELO opdateres først, når du spiller kampe med resultat.{' '}
          <a href="/elo" style={{ color: theme.accent, fontWeight: 700 }}>
            Læs hvordan ELO virker
          </a>
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.setItem('pm_niveau_elo_hint_v1', '1');
              } catch {
                /* ignore */
              }
              setShowNiveauEloHint(false);
            }}
            style={{
              display: 'block',
              marginBottom: '-18px',
              background: 'transparent',
              border: 'none',
              color: theme.textMid,
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              // Ekstra luft nedad og til højre giver 44x44 trykflade uden at flytte teksten
              // eller ramme linket lige ovenover; den negative margin holder layoutet.
              padding: '8px 16px 18px 0',
              fontFamily: font,
            }}
          >
            Forstået
          </button>
        </div>
      );

  // Åbne kampe på dit niveau (fra de samme data som aktiviteten)
  const homeOpenMatchesSection = homeOpenMatches.length > 0 && (
        <section className="pm-home-section" aria-labelledby="pm-home-open-title">
          <div className="pm-home-section-head">
            <h2 id="pm-home-open-title" className="pm-home-h">Åbne kampe på dit niveau</h2>
            <button type="button" className="pm-home-link" data-tour="quick-action-kampe" onClick={() => setTab('kampe')}>
              Se alle
            </button>
          </div>
          <ul className="pm-home-open-list">
            {homeOpenMatches.map((row) => {
              const day = row.date ? relativeDayLabelDa(row.date) : '';
              const lvl = formatMatchLevelRangeLabel(row.eloMin, row.eloMax) || '';
              const free = Math.max(0, 4 - (row.playerCount || 0));
              return (
                <li key={row.matchId}>
                  <button type="button" className="pm-home-open-row" onClick={() => setViewMatch(openMatchViewPayload(row))}>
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
                      </span>
                    </span>
                    <span className="pm-home-open-cta">{free === 1 ? '1 ledig' : `${free} ledige`}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      );

  const homeTiles = (
      <nav className="pm-home-tiles" aria-label="Genveje">
        <button type="button" className="pm-home-tile" data-tour="quick-action-makkere" onClick={() => setTab('makkere')}>
          <Users size={20} aria-hidden />
          <span>Find makker</span>
          <ChevronRight size={16} aria-hidden className="pm-home-tile-chev" />
        </button>
        <button type="button" className="pm-home-tile" data-tour="quick-action-baner" onClick={() => setTab('baner')}>
          <MapPin size={20} aria-hidden />
          <span>Find ledig bane</span>
          <ChevronRight size={16} aria-hidden className="pm-home-tile-chev" />
        </button>
      </nav>
  );

  const homeFilterBanner = matchFilterOn && filterMatchCount != null && filterMatchCount > 0 && (
        <button
          type="button"
          className="pm-home-seeking-cta"
          style={{ marginBottom: 10 }}
          onClick={() => setTab('kampe')}
        >
          <span className="pm-home-seeking-cta-icon" aria-hidden="true">
            <Swords size={20} />
          </span>
          <span className="pm-home-seeking-cta-copy">
            <strong>
              {filterMatchCount === 1
                ? '1 kamp matcher dit filter'
                : `${filterMatchCount} kampe matcher dit filter`}
            </strong>
            <small>Åbne kampe i din region på dit niveau</small>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      );

  // Aktivitetsfeed
  const homeFeed = feedLoading ? (
        <div data-tour="home-latest-activity" className="pm-tour-scroll-anchor" style={{ marginBottom: "24px" }}>
          <h2 className="pm-home-h" style={{ margin: '18px 0 10px' }}>Seneste aktivitet</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {[54, 46, 54, 38, 50].map((w, i) => (
              <div key={i} style={{ height: "54px", borderRadius: 'var(--pm-radius-sm)', background: theme.border, opacity: 0.5 + (i * 0.08), animation: "pm-pulse 1.4s ease-in-out infinite", animationDelay: `${i * 0.1}s` }} />
            ))}
          </div>
        </div>
      ) : feedLoadError && allFeedRows.length === 0 ? (
        <div data-tour="home-latest-activity" className="pm-tour-scroll-anchor" style={{ marginBottom: "24px" }}>
          <h2 className="pm-home-h" style={{ margin: '18px 0 10px' }}>Seneste aktivitet</h2>
          <div className="pm-state-card pm-state-card--error">
            <div className="pm-state-icon" aria-hidden="true"><AlertTriangle size={24} /></div>
            <div className="pm-state-title">Kunne ikke hente aktivitet</div>
            <div className="pm-state-copy">{feedLoadError}</div>
            <div className="pm-state-actions">
              <button type="button" onClick={() => void fetchFeed()} style={{ ...btn(true), fontSize: "13px" }}>
                Prøv igen
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div data-tour="home-latest-activity" className="pm-tour-scroll-anchor" style={{ marginBottom: "24px" }}>
          {feedLoadError ? (
            <div
              className="pm-ui-card"
              style={{
                padding: "12px 14px",
                marginBottom: "10px",
                border: `1px solid ${theme.warm}`,
                background: theme.warmBg,
                fontSize: "12px",
                color: theme.textMid,
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "10px",
              }}
            >
              <span>Kunne ikke opdatere aktivitet — viser sidst hentede data.</span>
              <button type="button" onClick={() => void fetchFeed()} style={{ ...btn(false), padding: "6px 12px", fontSize: "12px" }}>
                Prøv igen
              </button>
            </div>
          ) : null}
          <div className="pm-feed-filters-header">
            <h2 className="pm-home-h" style={{ margin: '18px 0 0' }}>Seneste aktivitet</h2>
            <div className="pm-feed-filters-scroll" aria-label="Aktivitetstyper">
              <div className="pm-feed-filters-row">
                <button
                  onClick={enableAllFilters}
                  className={allActive ? "pm-ui-btn-chip pm-feed-filter-chip pm-ui-btn-chip-active" : "pm-ui-btn-chip pm-feed-filter-chip"}
                >
                  Alle
                </button>
                {HOME_FEED_FILTERS.map(f => {
                  const on = activeFilters.has(f.id) && !allActive;
                  return (
                    <button
                      key={f.id}
                      onClick={() => toggleFilter(f.id)}
                      className={on ? "pm-ui-btn-chip pm-feed-filter-chip pm-ui-btn-chip-active" : "pm-ui-btn-chip pm-feed-filter-chip"}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="pm-home-feed-list">
            {feedRows.length === 0 ? (
              <div className="pm-ui-card" style={{ padding: "16px", color: theme.textMid, fontSize: "13px" }}>
                {allFeedRows.length > 0 ? (
                  <>
                    Ingen aktiviteter matcher de valgte filtre lige nu.
                    <button
                      onClick={enableAllFilters}
                      className="pm-ui-btn-chip pm-feed-filter-chip"
                      style={{ marginLeft: "10px" }}
                    >
                      Vis alle typer
                    </button>
                  </>
                ) : (
                  <>
                    Der er ingen aktivitet endnu i dit område.
                    <div style={{ marginTop: "12px", display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "center" }}>
                      <button type="button" onClick={() => setTab("makkere")} style={activityActionBtnStyle(theme.accent)}>
                        Find makker
                      </button>
                      <button type="button" onClick={() => setTab("kampe", { search: "create=1" })} style={activityActionBtnStyle(theme.textMid)}>
                        Opret kamp
                      </button>
                      <button type="button" onClick={() => setTab("kampe", { search: "format=americano&create=1" })} style={activityActionBtnStyle(theme.textMid)}>
                        Opret turnering
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : feedRenderItems.map((entry) => {
                if (entry.kind === "label") {
                  return (
                    <div
                    key={entry.key}
                    style={{
                      fontSize: "12px",
                      color: theme.textMid,
                      fontWeight: 700,
                      letterSpacing: 0,

                      marginTop: entry.label === "Nyeste" ? 0 : "4px",
                    }}
                  >
                    {entry.label}
                  </div>
                );
              }
              const row = entry.row;
              const i = entry.index;
              const isHighlight = entry.isHighlight;

              if (row.type === 'americano_winner') {
                const player = { id: row.userId, name: row.name };
                const formatLabel = getTournamentFormatLabel(row.format);
                const winnerEloChange = Number(row.winnerEloChange);
                const hasWinnerElo = Number.isFinite(winnerEloChange);
                const winnerEloTone =
                  winnerEloChange > 0 ? theme.green : winnerEloChange < 0 ? theme.loss : theme.textMid;
                return renderActivityRowCard({
                  key: `am-${i}`,
                  isHighlight,
                  tone: theme.warm,
                  leading: (
                    <div style={{ width: 34, height: 34, borderRadius: 'var(--pm-radius-sm)', background: theme.warmBg, color: theme.amberText, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Trophy size={16} />
                    </div>
                  ),
                  tag: formatLabel,
                  meta: formatTimeAgo(row.created_at),
                  title: (
                    <>
                      <span className="pm-home-feed-name" onClick={() => setViewPlayer(player)} style={{ cursor: "pointer", fontWeight: 700 }}>{row.name}</span> vandt en {formatLabel}
                    </>
                  ),
                  subtitle: row.tournamentName ? `"${row.tournamentName}"` : null,
                  stat: hasWinnerElo ? (
                    <span style={activityStatPillStyle(winnerEloTone)}>
                      {winnerEloChange > 0 ? '+' : ''}{winnerEloChange} ELO
                    </span>
                  ) : undefined,
                  open: { label: `Se resultatet: ${row.name} vandt en ${formatLabel}`, run: () => setViewTournament(row) },
                });
              }

              if (row.type === 'liga_completed') {
                const c = row.champion;
                return renderActivityRowCard({
                  key: `liga-${i}`,
                  isHighlight,
                  tone: theme.textMid,
                  leading: (
                    <div style={{ position: "relative", width: "40px", height: "32px" }}>
                      <AvatarCircle avatar={c.player1_avatar} name={c.player1_name} size={28} emojiSize="14px" style={{ background: theme.surfaceAlt, border: "2px solid " + theme.surface, position: "absolute", left: 0, top: 2, zIndex: 2 }} />
                      <AvatarCircle avatar={c.player2_avatar} name={c.player2_name} size={28} emojiSize="14px" style={{ background: theme.surfaceAlt, border: "2px solid " + theme.surface, position: "absolute", left: 14, top: 2, zIndex: 1 }} />
                    </div>
                  ),
                  tag: "Liga",
                  meta: formatTimeAgo(row.created_at),
                  title: <><span style={{ fontWeight: 700 }}>{c.name}</span> vandt ligaen</>,
                  subtitle: row.leagueName ? `"${row.leagueName}"` : null,
                  open: { label: `Se stillingen: ${c.name} vandt ligaen`, run: () => setViewLeague(row) },
                });
              }

              if (row.type === 'open_match') {
                const dateStr = row.date ? DateTime.fromISO(row.date).setLocale('da').toFormat('EEE d. MMM') : '';
                const timeStr = row.time ? matchTimeLabel({ time: row.time, time_end: row.timeEnd }) : '';
                const eloStr = formatMatchLevelRangeLabel(row.eloMin, row.eloMax) || '';
                const locLabel = openMatchLocationChipLabel(row.court, row.creatorArea);
                const subtitleParts = [dateStr, timeStr, locLabel, eloStr].filter(Boolean);
                const player = { id: row.creatorId, name: row.creatorName };
                return renderActivityRowCard({
                  key: `open-${i}`,
                  isHighlight,
                  tone: theme.green,
                  leading: (
                    <div style={{ width: 34, height: 34, borderRadius: 'var(--pm-radius-sm)', background: theme.greenBg, color: theme.green, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <CalendarPlus size={16} />
                    </div>
                  ),
                  tag: "2v2",
                  meta: formatTimeAgo(row.created_at),
                  title: <><span className="pm-home-feed-name" style={{ fontWeight: 700, cursor: "pointer" }} onClick={() => setViewPlayer(player)}>{row.creatorName}</span> søger spillere til <strong>2v2</strong></>,
                  subtitle: subtitleParts.join(' · ') || 'Åben kamp',
                  open: {
                    label: `Se kampen: ${row.creatorName} søger spillere til 2v2${dateStr ? `, ${dateStr}` : ''}`,
                    run: () => setViewMatch(openMatchViewPayload(row)),
                  },
                });
              }

              if (row.type === 'americano_registration') {
                const formatLabel = getTournamentFormatLabel(row.format);
                const dateStr = row.date ? DateTime.fromISO(row.date).setLocale('da').toFormat('EEE d. MMM') : '';
                const subtitleParts = [
                  dateStr,
                  row.time || null,
                  row.location || null,
                  `${row.participants}/${row.slots} tilmeldt`,
                ].filter(Boolean);
                return renderActivityRowCard({
                  key: `amreg-${i}`,
                  isHighlight,
                  tone: theme.warm,
                  leading: (
                    <div style={{ width: 34, height: 34, borderRadius: 'var(--pm-radius-sm)', background: theme.warmBg, color: theme.amberText, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <CalendarPlus size={16} />
                    </div>
                  ),
                  tag: formatLabel,
                  meta: formatTimeAgo(row.created_at),
                  title: <span style={{ fontWeight: 700 }}>{row.name}</span>,
                  subtitle: subtitleParts.join(' · '),
                  open: {
                    label: `Se og tilmeld: ${row.name}`,
                    run: () => {
                      mergeKampeSessionPrefs(user.id, { format: 'americano', americanoView: 'open' });
                      setTab('kampe', {
                        search: `format=americano&focus=${encodeURIComponent(String(row.tournamentId))}`,
                      });
                    },
                  },
                });
              }

              if (row.type === 'elo_milestone') {
                const player = { id: row.userId, name: row.name };
                return renderActivityRowCard({
                  key: `milestone-${i}`,
                  isHighlight,
                  tone: theme.green,
                  leading: (
                    <div style={{ width: 34, height: 34, borderRadius: 'var(--pm-radius-sm)', background: theme.greenBg, color: theme.green, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <TrendingUp size={16} />
                    </div>
                  ),
                  tag: "ELO",
                  meta: formatTimeAgo(row.created_at),
                  title: <><span className="pm-home-feed-name" style={{ fontWeight: 700, cursor: "pointer" }} onClick={() => setViewPlayer(player)}>{row.name}</span> nåede {row.milestone} ELO</>,
                  subtitle: "Ny milepæl",
                  stat: <span style={activityStatPillStyle(theme.green)}>{row.milestone}+</span>,
                });
              }

              if (row.type === 'seeking_player') {
                const player = {
                  id: row.userId,
                  name: row.name,
                  seekingChannel: row.seekingChannel === 'makker' ? 'makker' : row.seekingChannel === 'kamp' ? 'kamp' : undefined,
                };
                const openSeekingPlayer = () => setViewPlayer(player);
                const writeToPlayer = () => setTab('beskeder', {
                  search: playerChatSearch(row.userId),
                  state: playerChatState({ id: row.userId, name: row.name }),
                });
                const isMakker = row.seekingChannel === 'makker';
                const seekTone = theme.textMid;
                const seekBg = theme.surfaceMuted;
                const levelStr = row.level != null && row.level !== '' ? formatPlaytomicLevel(row.level) : null;
                const sub = [row.area, levelStr].filter(Boolean).join(' · ');
                return renderActivityRowCard({
                  key: `seek-${row.userId}-${row.seekingChannel || 'x'}-${i}`,
                  isHighlight,
                  tone: seekTone,
                  leading: (
                    <div style={{ width: 34, height: 34, borderRadius: 'var(--pm-radius-sm)', background: seekBg, color: seekTone, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Zap size={16} />
                    </div>
                  ),
                  tag: isMakker ? "Søger makker" : "Søger kamp",
                  meta: formatTimeAgo(row.created_at),
                  title: <><span className="pm-home-feed-name" style={{ fontWeight: 700, cursor: "pointer" }} onClick={openSeekingPlayer}>{row.name}</span> {seekingActivityLabelForRow(row)}</>,
                  subtitle: sub || "Klar til kamp",
                  // Samme genvej som foer (skriv direkte); taleboblen viser, at raekken aabner en besked.
                  open: { label: `Skriv til ${row.name}`, run: writeToPlayer, icon: 'message' },
                });
              }

              if (row.type === 'league_new') {
                const isReg = row.status === 'registration';
                return renderActivityRowCard({
                  key: `lnew-${i}`,
                  isHighlight,
                  tone: theme.textMid,
                  leading: (
                    <div style={{ width: 34, height: 34, borderRadius: 'var(--pm-radius-sm)', background: theme.surfaceMuted, color: theme.text, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Trophy size={16} />
                    </div>
                  ),
                  tag: "Liga",
                  meta: formatTimeAgo(row.created_at),
                  title: <span style={{ fontWeight: 700 }}>{row.leagueName}</span>,
                  subtitle: `${isReg ? "Tilmelding åben" : "I gang"} · ${row.teamCount} hold`,
                  open: {
                    label: `${isReg ? 'Se og tilmeld' : 'Se ligaen'}: ${row.leagueName}`,
                    run: () => {
                      mergeKampeSessionPrefs(user.id, { format: 'liga' });
                      setTab('kampe', { search: 'format=liga' });
                    },
                  },
                });
              }

              if (row.type === 'match_group') {
                const winners = row.players.filter((p) => p.win);
                const losers = row.players.filter((p) => !p.win);
                const winnerNames = winners.map((p) => p.name.split(' ')[0]).join(' + ');
                const loserNames = losers.map((p) => p.name.split(' ')[0]).join(' + ');
                return renderActivityRowCard({
                  key: `match-${i}`,
                  isHighlight,
                  tone: theme.textMid,
                  leading: (
                    <div style={{ width: 34, height: 34, borderRadius: 'var(--pm-radius-sm)', background: theme.surfaceMuted, color: theme.text, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Swords size={16} />
                    </div>
                  ),
                  title: <><strong>{winnerNames}</strong> slog <strong>{loserNames}</strong></>,
                  subtitle: [row.score, row.court, formatTimeAgo(row.created_at)].filter(Boolean).join(' · '),
                  open: {
                    label: `Se kampen: ${winnerNames} slog ${loserNames}`,
                    run: () =>
                      setViewMatch({
                        kind: "result",
                        title: `${winnerNames} slog ${loserNames}`,
                        createdAt: row.created_at,
                        court: row.court,
                        score: row.score,
                        description: row.description,
                        winners,
                        losers,
                      }),
                  },
                });
              }
              const name = row.profiles?.full_name || row.profiles?.name || "En spiller";
              const won = row.result === 'win';
              const change = Number(row.change) || 0;
              const tone = change >= 0 ? theme.green : theme.loss;
              return renderActivityRowCard({
                key: `elo-${i}`,
                isHighlight,
                tone,
                leading: (
                  <div style={{ width: 34, height: 34, borderRadius: 'var(--pm-radius-sm)', background: won ? theme.greenBg : theme.lossBg, color: won ? theme.green : theme.loss, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {won ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
                  </div>
                ),
                title: <><strong>{name}</strong> {won ? "vandt" : "tabte"}</>,
                subtitle: formatTimeAgo(row.created_at),
                stat: <span style={activityStatPillStyle(tone)}>{change >= 0 ? "+" : ""}{change} ELO</span>,
              });
            })}
          </div>
          {(canShowMore || canShowLess) && (
            <div style={{ display: "flex", gap: "8px", marginTop: "10px", flexWrap: "wrap" }}>
              {canShowMore && (
                <button
                  className="pm-ui-btn-chip pm-feed-filter-chip"
                  onClick={() => setVisibleFeedCount((prev) => Math.min(prev + FEED_PAGE_SIZE, filteredFeedRows.length))}
                >
                  Vis flere
                </button>
              )}
              {canShowLess && (
                <button
                  className="pm-ui-btn-chip pm-feed-filter-chip"
                  onClick={() => setVisibleFeedCount(FEED_INITIAL_COUNT)}
                >
                  Vis færre
                </button>
              )}
            </div>
          )}
        </div>
      );

  return (
    <div className="pm-home">
      {showIosInstallHint && (
        <div
          style={{
            background: theme.warmBg,
            border: `1px solid color-mix(in srgb, ${theme.warm} 20%, transparent)`,
            borderRadius: 'var(--pm-radius-sm)',
            padding: '12px 14px',
            marginBottom: '14px',
            fontSize: '13px',
            color: theme.textMid,
            lineHeight: 1.5,
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
          }}
        >
          <span style={{ fontSize: '18px', lineHeight: 1.2 }} aria-hidden="true">📲</span>
          <div style={{ flex: 1 }}>
            <strong style={{ color: theme.text }}>Få notifikationer på din iPhone.</strong>{' '}
            Tryk på <strong>Del</strong>-ikonet nederst i Safari og vælg <strong>“Føj til hjemmeskærm”</strong>. Åbn derefter PadelMakker fra hjemmeskærmen, så kan du slå push-beskeder til.
            <button
              type="button"
              onClick={() => {
                dismissIosInstallHint();
                setShowIosInstallHint(false);
              }}
              style={{
                display: 'block',
                marginBottom: '-18px',
                background: 'transparent',
                border: 'none',
                color: theme.textMid,
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                // Ekstra luft nedad og til højre giver 44x44 trykflade uden at flytte teksten
                // eller ramme linket lige ovenover; den negative margin holder layoutet.
                padding: '8px 16px 18px 0',
                fontFamily: font,
              }}
            >
              Skjul
            </button>
          </div>
        </div>
      )}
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
      {(inviteItems.length > 0 || invitesLoadError) && (
        <div style={{ marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '6px 0 10px' }}>
            <h2 className="pm-home-h">Invitationer</h2>
            {inviteItems.length > 0 && (
              <span style={{ fontSize: 11, fontWeight: 600, padding: '3px 10px', borderRadius: 999, background: 'var(--pm-surface-muted)', color: 'var(--pm-accent)', border: '1px solid var(--pm-americano-tie-border)', whiteSpace: 'nowrap' }}>
                {inviteItems.length} nye
              </span>
            )}
          </div>
          {invitesLoadError ? (
            <div>
              <div className="pm-state-card pm-state-card--error">
                <div className="pm-state-icon" aria-hidden="true"><AlertTriangle size={24} /></div>
                <div className="pm-state-title">Kunne ikke hente invitationer</div>
                <div className="pm-state-copy">{invitesLoadError}</div>
              </div>
            </div>
          ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {inviteItems.map((it) => (
              <div key={it.key} className="pm-home-invite">
                <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                  <div style={{ width: 40, height: 40, borderRadius: '50%', background: it.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, flexShrink: 0 }} aria-hidden="true">
                    {it.icon}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="pm-home-invite-title">{it.title}</div>
                    {it.subtitle ? <div className="pm-home-invite-sub">{it.subtitle}</div> : null}
                  </div>
                  <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: it.bg, color: it.tone, flexShrink: 0 }}>{it.tag}</span>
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
          )}
        </div>
      )}

      {homeTwoColumns ? (
        <div className="pm-home-cols">
          <div className="pm-home-col pm-home-col--main">
            {homeUpcoming}
            {homeOpenMatchesSection}
            {homeFeed}
          </div>
          <aside className="pm-home-col pm-home-col--side" aria-label="Overblik">
            {homeStats}
            {homeRanking}
            {homePlayIntent}
            {homeNearby}
            {homeTiles}
            {homeFilterBanner}
            {homeEloHint}
          </aside>
        </div>
      ) : (
        // Telefonen (ejeren 16. dec. 2026): det vigtigste først. Din næste kamp, kampe
        // du kan melde dig til, dine tal og "Jeg vil spille". Banekortet står længere nede.
        <>
          {homeUpcoming}
          {homeOpenMatchesSection}
          {homeStats}
          {homeRanking}
          {homePlayIntent}
          {homeEloHint}
          {homeNearby}
          {homeTiles}
          {homeFilterBanner}
          {homeFeed}
        </>
      )}

      {/* Modals */}
      <AppModal
        open={Boolean(viewTournament)}
        ariaLabel={viewTournament ? `${getTournamentFormatLabel(viewTournament.format)} resultat` : 'Americano/Mexicano resultat'}
        onClose={closeViewTournament}
        maxWidth="400px"
        zIndex={1000}
      >
        {viewTournament ? (
          <>
            <div style={{ padding: "20px", borderBottom: "1px solid " + theme.border, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ fontSize: "11px", color: theme.textLight, fontWeight: 700, marginBottom: "4px" }}>
                  {getTournamentFormatLabel(viewTournament.format)} resultat
                </div>
                <h3 style={{ fontSize: "18px", fontWeight: 800, color: theme.text, margin: 0 }}>{viewTournament.tournamentName}</h3>
              </div>
              <button type="button" aria-label="Luk Americano/Mexicano-detaljer" onClick={closeViewTournament} style={{ border: "none", background: "none", cursor: "pointer", color: theme.textLight }}><X size={20} aria-hidden="true" /></button>
            </div>
            
            <div style={{ padding: "20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "8px" }}>
              {viewTournament.leaderboard.map((p, idx) => {
                const rank = idx + 1;
                const isWinner = rank === 1;
                const rankIcon = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : null;
                
                return (
                  <div key={idx} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "10px 14px", background: isWinner ? theme.warmBg : theme.surface, borderRadius: 'var(--pm-radius-sm)', border: "1px solid " + (isWinner ? theme.warm : theme.border) }}>
                    <div style={{ width: "24px", fontSize: "14px", fontWeight: 800, color: isWinner ? theme.warm : theme.textLight, textAlign: "center" }}>
                      {rankIcon || rank}
                    </div>
                    <AvatarCircle avatar={p.avatar} name={p.name} size={36} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: "14px", fontWeight: 700, color: theme.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</div>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "2px", minWidth: "78px" }}>
                      <div style={{ fontSize: "15px", fontWeight: 800, color: isWinner ? theme.warm : theme.text }}>
                        {p.points} <span style={{ fontSize: "11px", fontWeight: 600, opacity: 0.6 }}>PTS</span>
                      </div>
                      {Number.isFinite(Number(p.eloChange)) ? (
                        <div
                          style={{
                            fontSize: "11px",
                            fontWeight: 700,
                            color:
                              Number(p.eloChange) > 0
                                ? theme.green
                                : Number(p.eloChange) < 0
                                  ? theme.loss
                                  : theme.textMid,
                          }}
                        >
                          {Number(p.eloChange) > 0 ? "+" : ""}
                          {Number(p.eloChange)} ELO
                        </div>
                      ) : (
                        <div style={{ fontSize: "11px", color: theme.textLight }}>ELO -</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            
            <div style={{ padding: "16px 20px", borderTop: "1px solid " + theme.border }}>
              <button type="button" onClick={closeViewTournament} style={{ ...btn(true), width: "100%", justifyContent: "center" }}>Luk</button>
            </div>
          </>
        ) : null}
      </AppModal>

      <AppModal
        open={Boolean(viewMatch)}
        ariaLabel="Kampdetaljer"
        onClose={closeViewMatch}
        maxWidth="460px"
        zIndex={1000}
      >
        {viewMatch ? (
          <>
            <div style={{ padding: "20px", borderBottom: "1px solid " + theme.border, display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: "11px", color: theme.textLight, fontWeight: 700, marginBottom: "4px" }}>
                  {viewMatch.kind === "result" ? "Kampresultat" : "Åben kamp"}
                </div>
                <h3 style={{ fontSize: "18px", fontWeight: 800, color: theme.text, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {viewMatch.title}
                </h3>
              </div>
              <button type="button" aria-label="Luk kampdetaljer" onClick={closeViewMatch} style={{ border: "none", background: "none", cursor: "pointer", color: theme.textLight }}><X size={20} aria-hidden="true" /></button>
            </div>

            <div style={{ padding: "20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                {viewMatch.kind === "open" ? (
                  (() => {
                    const loc = openMatchLocationChipLabel(viewMatch.court, viewMatch.creatorArea);
                    return loc ? (
                      <span style={{ fontSize: "11px", border: "1px solid " + theme.border, borderRadius: "999px", padding: "4px 10px", color: theme.textMid, background: theme.surfaceAlt }}>
                        {loc}
                      </span>
                    ) : null;
                  })()
                ) : viewMatch.court ? (
                  <span style={{ fontSize: "11px", border: "1px solid " + theme.border, borderRadius: "999px", padding: "4px 10px", color: theme.textMid, background: theme.surfaceAlt }}>
                    {viewMatch.court}
                  </span>
                ) : null}
                {viewMatch.score ? (
                  <span style={{ fontSize: "11px", border: "1px solid " + theme.border, borderRadius: "999px", padding: "4px 10px", color: theme.text, background: theme.surfaceMuted }}>
                    Resultat: {viewMatch.score}
                  </span>
                ) : null}
                {viewMatch.date ? (
                  <span style={{ fontSize: "11px", border: "1px solid " + theme.border, borderRadius: "999px", padding: "4px 10px", color: theme.textMid, background: theme.surfaceAlt }}>
                    {DateTime.fromISO(viewMatch.date).setLocale("da").toFormat("EEE d. MMM")}
                  </span>
                ) : null}
                {viewMatch.time ? (
                  <span style={{ fontSize: "11px", border: "1px solid " + theme.border, borderRadius: "999px", padding: "4px 10px", color: theme.textMid, background: theme.surfaceAlt }}>
                    {matchTimeLabel({ time: viewMatch.time, time_end: viewMatch.timeEnd })}
                  </span>
                ) : null}
                {viewMatch.eloMin != null && viewMatch.eloMax != null ? (
                  <span style={{ fontSize: "11px", border: "1px solid " + `color-mix(in srgb, ${theme.green} 20%, transparent)`, borderRadius: "999px", padding: "4px 10px", color: theme.green, background: theme.greenBg || theme.surfaceAlt }}>
                    {formatMatchLevelRangeLabel(viewMatch.eloMin, viewMatch.eloMax)}
                  </span>
                ) : null}
                {viewMatch.kind === "open" && viewMatch.booked != null ? (
                  <span style={{ fontSize: "11px", border: "1px solid " + theme.border, borderRadius: "999px", padding: "4px 10px", color: viewMatch.booked ? theme.green : theme.warm, background: theme.surfaceAlt }}>
                    {viewMatch.booked ? 'Bane booket' : 'Bane ikke booket'}
                  </span>
                ) : null}
                {viewMatch.createdAt ? (
                  <span style={{ fontSize: "11px", border: "1px solid " + theme.border, borderRadius: "999px", padding: "4px 10px", color: theme.textMid, background: theme.surfaceAlt }}>
                    {formatTimeAgo(viewMatch.createdAt)}
                  </span>
                ) : null}
              </div>

              {viewMatch.kind === "result" ? (
                <>
                  <div className="pm-ui-card" style={{ padding: "12px" }}>
                    <div style={{ fontSize: "11px", color: theme.textLight, fontWeight: 700, marginBottom: "8px" }}>Vindere</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {(viewMatch.winners || []).map((p, idx) => (
                        <div key={`w-${idx}`} style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <AvatarCircle avatar={p.avatar} name={p.name} size={30} emojiSize="15px" style={{ background: theme.surfaceAlt, border: "1px solid " + theme.border }} />
                          <div style={{ flex: 1, minWidth: 0, fontSize: "14px", fontWeight: 700, color: theme.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</div>
                          <div style={{ fontSize: "12px", fontWeight: 700, color: Number(p.change) >= 0 ? theme.green : theme.loss }}>
                            {Number(p.change) >= 0 ? "+" : ""}{Number(p.change) || 0} ELO
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pm-ui-card" style={{ padding: "12px" }}>
                    <div style={{ fontSize: "11px", color: theme.textLight, fontWeight: 700, marginBottom: "8px" }}>Tabere</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {(viewMatch.losers || []).map((p, idx) => (
                        <div key={`l-${idx}`} style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <AvatarCircle avatar={p.avatar} name={p.name} size={30} emojiSize="15px" style={{ background: theme.surfaceAlt, border: "1px solid " + theme.border }} />
                          <div style={{ flex: 1, minWidth: 0, fontSize: "14px", fontWeight: 700, color: theme.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</div>
                          <div style={{ fontSize: "12px", fontWeight: 700, color: Number(p.change) >= 0 ? theme.green : theme.loss }}>
                            {Number(p.change) >= 0 ? "+" : ""}{Number(p.change) || 0} ELO
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {viewMatch.description ? (
                    <div style={{ fontSize: "13px", color: theme.textMid, lineHeight: 1.45 }}>
                      {viewMatch.description}
                    </div>
                  ) : null}
                </>
              ) : (
                <>
                  <div className="pm-ui-card" style={{ padding: "12px", display: "flex", alignItems: "center", gap: "10px" }}>
                    <AvatarCircle avatar={viewMatch.creatorAvatar || "🎾"} name={viewMatch.creatorName} size={34} emojiSize="18px" style={{ background: theme.surfaceAlt, border: "1px solid " + theme.border }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "14px", fontWeight: 700, color: theme.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {viewMatch.creatorName || "Spiller"}
                      </div>
                      <div style={{ fontSize: "12px", color: theme.textMid }}>
                        Opretter · søger spillere til en åben 2v2 kamp
                      </div>
                    </div>
                  </div>

                  <div className="pm-ui-card" style={{ padding: "12px" }}>
                    <div style={{ fontSize: "11px", color: theme.textLight, fontWeight: 700, marginBottom: "8px" }}>
                      Spillere ({viewMatch.playerCount ?? 0}/4)
                    </div>
                    {(viewMatch.players || []).length > 0 ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        {(viewMatch.players || []).map((p, idx) => (
                          <div key={`${p.userId || idx}`} style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                            <AvatarCircle avatar={p.avatar} name={p.name} size={30} emojiSize="15px" style={{ background: theme.surfaceAlt, border: "1px solid " + theme.border }} />
                            <div style={{ flex: 1, minWidth: 0, fontSize: "14px", fontWeight: 600, color: theme.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {p.name}
                            </div>
                            {p.team != null ? (
                              <span style={{ fontSize: "11px", color: theme.textLight, fontWeight: 600 }}>
                                Hold {p.team}
                              </span>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ fontSize: "12px", color: theme.textMid, lineHeight: 1.45 }}>
                        Ingen tilmeldt endnu — bliv den første!
                      </div>
                    )}
                  </div>

                  {viewMatch.description ? (
                    <div className="pm-ui-card" style={{ padding: "12px" }}>
                      <div style={{ fontSize: "11px", color: theme.textLight, fontWeight: 700, marginBottom: "6px" }}>
                        Beskrivelse
                      </div>
                      <div style={{ fontSize: "13px", color: theme.textMid, lineHeight: 1.45 }}>
                        {viewMatch.description}
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </div>

            <div style={{ padding: "16px 20px", borderTop: "1px solid " + theme.border, display: "flex", flexDirection: "column", gap: "8px" }}>
              {viewMatch.kind === "open" && viewMatch.matchId ? (
                <button
                  type="button"
                  onClick={() => openMatchInKampe(viewMatch.matchId)}
                  style={{ ...btn(true), width: "100%", justifyContent: "center" }}
                >
                  Gå til kamp
                </button>
              ) : null}
              {viewMatch.kind === "open" && viewMatch.date ? (
                <button
                  type="button"
                  onClick={() => addMatchToCalendar({
                    id: viewMatch.matchId,
                    title: viewMatch.title || `Padelkamp${viewMatch.court ? ` · ${viewMatch.court}` : ''}`,
                    date: viewMatch.date,
                    time: viewMatch.time,
                    timeEnd: viewMatch.timeEnd,
                    court: viewMatch.court,
                    description: viewMatch.description,
                  })}
                  style={{ ...btn(false), width: "100%", justifyContent: "center", display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  <CalendarPlus size={16} /> Tilføj til kalender
                </button>
              ) : null}
              <button type="button" onClick={closeViewMatch} style={{ ...btn(viewMatch.kind !== "open"), width: "100%", justifyContent: "center" }}>Luk</button>
            </div>
          </>
        ) : null}
      </AppModal>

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

      <AppModal
        open={Boolean(viewLeague)}
        ariaLabel="Ligastilling detaljer"
        onClose={closeViewLeague}
        maxWidth="400px"
        zIndex={1000}
      >
        {viewLeague ? (
          <>
            <div style={{ padding: "20px", borderBottom: "1px solid " + theme.border, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ fontSize: "11px", color: theme.textLight, fontWeight: 700, marginBottom: "4px" }}>Ligaresultat</div>
                <h3 style={{ fontSize: "18px", fontWeight: 800, color: theme.text, margin: 0 }}>{viewLeague.leagueName}</h3>
              </div>
              <button type="button" aria-label="Luk ligastilling detaljer" onClick={closeViewLeague} style={{ border: "none", background: "none", cursor: "pointer", color: theme.textLight }}><X size={20} aria-hidden="true" /></button>
            </div>
            <div style={{ padding: "20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "8px" }}>
              {viewLeague.standings.map((t, idx) => {
                const rankIcon = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : null;
                const isChamp = idx === 0;
                return (
                  <div key={t.id} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "10px 14px", background: isChamp ? theme.greenBg : theme.surface, borderRadius: 'var(--pm-radius-sm)', border: "1px solid " + (isChamp ? `color-mix(in srgb, ${theme.green} 40%, ${theme.border})` : theme.border) }}>
                    <div style={{ width: "24px", fontSize: "14px", fontWeight: 800, color: isChamp ? theme.green : theme.textLight, textAlign: "center", flexShrink: 0 }}>
                      {rankIcon || idx + 1}
                    </div>
                    <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
                      <AvatarCircle avatar={t.player1_avatar} name={t.player1_name} size={28} emojiSize="13px" style={{ background: theme.surfaceMuted, border: "1px solid " + theme.border }} />
                      <AvatarCircle avatar={t.player2_avatar} name={t.player2_name} size={28} emojiSize="13px" style={{ background: theme.surfaceMuted, border: "1px solid " + theme.border }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: "14px", fontWeight: 700, color: theme.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.name}</div>
                      <div style={{ fontSize: "11px", color: theme.textLight }}>{t.player1_name} & {t.player2_name}</div>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      <div style={{ fontSize: "15px", fontWeight: 800, color: isChamp ? theme.green : theme.text }}>{t.points} <span style={{ fontSize: "11px", fontWeight: 600, opacity: 0.6 }}>PTS</span></div>
                      <div style={{ fontSize: "11px", color: theme.textLight }}>{t.wins}W · {t.losses}L</div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div style={{ padding: "16px 20px", borderTop: "1px solid " + theme.border }}>
              <button type="button" onClick={closeViewLeague} style={{ ...btn(true), width: "100%", justifyContent: "center" }}>Luk</button>
            </div>
          </>
        ) : null}
      </AppModal>
    </div>
  );
}
