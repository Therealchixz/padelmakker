import { useState, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { RankedinButton, RankedinSheet } from '../components/RankedinSheet';
import { useAuth } from '../lib/AuthContext';
import { supabase } from '../lib/supabase';
import { isScreenLoaded, markScreenLoaded, useScreenState } from '../lib/screenCache';
import { theme, btn, inputStyle, tag } from '../lib/platformTheme';
import { resolveDisplayName, displayUserText } from '../lib/platformUtils';
import { useLigaPartnerOpponentStats } from '../lib/ligaRelationStats';
import { intentDisplayLabel } from '../lib/platformConstants';
import { formatPlaytomicLevel } from '../lib/padelLevelUtils';
import { calcAge } from '../lib/profileUtils';
import { statsFromEloHistoryRows, useProfileEloBundle, winStreaksFromEloHistory, usePartnerOpponentStats, sortEloHistoryChronological } from '../lib/eloHistoryUtils';
import { lossPercent } from '../lib/partnerOpponentRanking';
import { useAmericanoPartnerOpponentStats } from '../lib/americanoRelationStats';
import { americanoOutcomeColors } from '../features/americano/americanoOutcomeColors';
import { KeepRoom } from '../components/KeepRoom';
import { EloGraph } from '../components/EloGraph';
import { Settings, TrendingUp, TrendingDown } from 'lucide-react';
import { ScreenHeader } from '../components/ScreenHeader';
import { SkeletonRows } from '../components/ScreenSkeleton';
import { EmailConfirmReminder } from '../components/EmailConfirmReminder';
import { ProfileEditPage } from './ProfileEditPage';
import { aboutTagLabels } from '../lib/aboutTags';
import { isValidProfileRegion } from '../lib/profileUtils';
import { APP_REGIONS } from '../lib/appRegions';
import { buildRegionPatch } from '../lib/sharedAvailability';
import { isSeekingActiveProfile } from '../lib/seekingFeedTtl';
import { hasPendingAvatar, applyPendingAvatar } from '../lib/avatarUpload';
import { mapUserFacingError } from '../lib/userFacingErrors';
import { CityPlaceSearchField } from '../components/CityPlaceSearchField';
import { isValidCityPlace, hasIncompleteCityProfile, resolveCityPlaceFromName } from '../lib/dawaPlaceSearch';
import { AvatarCircle } from '../components/AvatarCircle';
import { PlayerProfileModal } from './PlayerProfileModal';
import { ChoiceSheet } from '../components/ChoiceSheet';
import { PillTabs } from '../components/PillTabs';
import { ProfileBadgeGallery } from '../components/ProfileBadgeGallery';
import { getProfileBadges } from '../lib/profileBadges';
import {
  TWO_V_TWO_ELO_LABEL,
  TOURNAMENT_ELO_GRAPH_EMPTY,
  TOURNAMENT_ELO_GRAPH_LABEL,
  TOURNAMENT_ELO_LABEL,
  TOURNAMENT_MODE_LABEL,
} from '../lib/tournamentCopy';
import { kampeCount } from '../lib/danishCount';
import { copenhagenTodayYmd } from '../lib/matchDisplayUtils';

const PROFILE_OVERVIEW_TABS = [
  { id: '2v2', label: '2v2' },
  { id: 'americano', label: TOURNAMENT_MODE_LABEL },
  { id: 'liga', label: 'Liga' },
];

const profilePromptCardStyle = {
  marginBottom: '16px',
  padding: '12px 14px',
  background: theme.surfaceAlt,
  borderRadius: 'var(--pm-radius-sm)',
  border: `1px solid ${theme.border}`,
};

function formatUpdatedAtDa(value) {
  if (!value) return "ukendt";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "ukendt";
  // Samme skrivemaade som resten af appen: "17. nov. kl. 00:45".
  const day = date.toLocaleDateString("da-DK", { day: "numeric", month: "short" });
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${day} kl. ${hh}:${mm}`;
}

const PROFILE_MODE_LABELS = {
  "2v2": "2v2",
  americano: TOURNAMENT_MODE_LABEL,
  liga: "Liga",
};

const RELATION_SECTION_LABELS = {
  winMostWith: "Vinder mest med",
  loseMostWith: "Taber mest med",
  winMostAgainst: "Vinder mest mod",
  loseMostAgainst: "Taber mest mod",
};

function RelationRow({ emoji, name, subtitle, statValue, statColor, statLabel, avatarStyle, onOpen }) {
  const interactive = typeof onOpen === "function";
  const handleKeyDown = interactive
    ? (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }
    : undefined;
  return (
    <div
      className="pm-hit-44"
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={interactive ? onOpen : undefined}
      onKeyDown={handleKeyDown}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "10px",
        cursor: interactive ? "pointer" : undefined,
      }}
    >
      <AvatarCircle avatar={emoji} name={name} size={40} emojiSize="16px" style={{ ...avatarStyle, flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: "13px", fontWeight: 600, color: theme.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</div>
        <div style={{ fontSize: "13px", lineHeight: 1.38, color: theme.textLight }}>{subtitle}</div>
      </div>
      <div style={{ textAlign: "right", flexShrink: 0 }}>
        <div style={{ fontSize: "15px", fontWeight: 800, color: statColor }}>{statValue}</div>
        <div style={{ fontSize: "13px", lineHeight: 1.38, color: theme.textLight }}>{statLabel}</div>
      </div>
    </div>
  );
}

export function ProfilTab({ user, showToast }) {
  const { updateProfile, user: authUser } = useAuth();
  const navigate = useNavigate();
  const displayName = resolveDisplayName(user, authUser);
  // "Rediger profil" er en side for sig (ogsaa i historikken): tilbage foerer derhen, man kom fra.
  const editing = useLocation().state?.edit === true;
  const openEdit = () => navigate('/dashboard/profil', { state: { edit: true } });
  const eloSyncKey = `${user.elo_rating}|${user.games_played}|${user.games_won}`;
  const { bundleLoading, profileFresh, ratedRows } = useProfileEloBundle(user.id, eloSyncKey);
  const pStats = profileFresh || user;
  const histStats = useMemo(() => statsFromEloHistoryRows(ratedRows, profileFresh), [ratedRows, profileFresh]);
  const elo = histStats?.elo ?? Math.round(Number(pStats.elo_rating) || 1000);
  const games = histStats?.games ?? (pStats.games_played || 0);
  const wins = histStats?.wins ?? (pStats.games_won || 0);
  const eloHistory = ratedRows;
  const statsLoading = bundleLoading;

  // Ekstra statistik beregnet fra allerede indlæste ratedRows
  const peakElo = useMemo(() => {
    if (ratedRows.length === 0) return null;
    const sorted = sortEloHistoryChronological(ratedRows);
    let running = Math.round(Number(sorted[0].old_rating) || 1000);
    let peak = running;
    for (const row of sorted) {
      const ch = row.change != null && Number.isFinite(Number(row.change))
        ? Number(row.change)
        : Math.round(Number(row.new_rating || 0) - Number(row.old_rating || 0));
      running = Math.max(100, Math.round(running + ch));
      peak = Math.max(peak, running);
    }
    return peak;
  }, [ratedRows]);
  const recentForm = ratedRows.slice(-5).reverse();
  const { currentStreak: twoV2CurrentStreak, bestStreak: twoV2BestStreak } = useMemo(() => winStreaksFromEloHistory(ratedRows), [ratedRows]);

  const todayEloChange = useMemo(() => {
    const todayStr = copenhagenTodayYmd();
    return ratedRows
      .filter((r) => (r.date || '').slice(0, 10) === todayStr)
      .reduce((sum, r) => sum + (Number(r.change) || 0), 0);
  }, [ratedRows]);

  const { partnerOpponentStats, partnerOpponentLoading } = usePartnerOpponentStats(user.id, ratedRows);
  const americanoStatsEnabled =
    (Number(pStats?.americano_played) || 0) > 0
    || (Number(pStats?.americano_wins) || 0)
      + (Number(pStats?.americano_draws) || 0)
      + (Number(pStats?.americano_losses) || 0) > 0;
  const { americanoRelationStats, americanoRelationLoading } = useAmericanoPartnerOpponentStats(
    user?.id,
    americanoStatsEnabled,
  );
  const { ligaRelationStats, ligaRelationLoading } = useLigaPartnerOpponentStats(user?.id, !!user?.id);

  const [rankedinOpen, setRankedinOpen] = useState(false);
  const [regionOpen, setRegionOpen] = useState(false);
  const [quickCityPlace, setQuickCityPlace] = useState(() => (
    isValidCityPlace(user) ? {
      city: user.city,
      latitude: user.latitude,
      longitude: user.longitude,
      label: user.city,
    } : null
  ));
  const [quickCitySaving, setQuickCitySaving] = useState(false);

  useEffect(() => {
    if (!editing) {
      setQuickCityPlace(isValidCityPlace(user) ? {
        city: user.city,
        latitude: user.latitude,
        longitude: user.longitude,
        label: user.city,
      } : null);
    }
    // Felterne opregnes frem for hele `user`: isValidCityPlace laeser praecis
    // city/latitude/longitude, og hele objektet ville nulstille feltet hver gang
    // profilen genindlaeses af andre grunde.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.city, user?.latitude, user?.longitude, editing]);

  const handleConfirmStoredCity = async () => {
    const name = String(user?.city || '').trim();
    if (!name || isValidCityPlace(user)) return;
    setQuickCitySaving(true);
    try {
      const resolved = await resolveCityPlaceFromName(name);
      if (!resolved) {
        showToast('Kunne ikke finde byen automatisk — vælg fra listen.', 'error');
        return;
      }
      await updateProfile({
        city: resolved.city,
        latitude: resolved.latitude,
        longitude: resolved.longitude,
      });
      setQuickCityPlace(resolved);
      showToast('By bekræftet — afstande vises nu på Makkere', 'success');
    } catch (e) {
      showToast(mapUserFacingError(e, 'Byen kunne ikke gemmes. Prøv igen.'), 'error');
    } finally {
      setQuickCitySaving(false);
    }
  };

  const handlePickRegion = async (area) => {
    try {
      await updateProfile(buildRegionPatch(user, area));
      showToast('Gemt', 'success');
    } catch (e) {
      showToast(mapUserFacingError(e, 'Regionen kunne ikke gemmes. Prøv igen.'), 'error');
    }
  };

  const handleQuickCitySave = async () => {
    if (!isValidCityPlace(quickCityPlace)) {
      showToast('Vælg din by fra listen', 'error');
      return;
    }
    const sameCity = String(user?.city || '').trim() === String(quickCityPlace.city || '').trim();
    const sameCoords =
      Number(user?.latitude) === Number(quickCityPlace.latitude)
      && Number(user?.longitude) === Number(quickCityPlace.longitude);
    if (sameCity && sameCoords) return;
    setQuickCitySaving(true);
    try {
      await updateProfile({
        city: quickCityPlace.city,
        latitude: quickCityPlace.latitude,
        longitude: quickCityPlace.longitude,
      });
      showToast('By gemt', 'success');
    } catch (e) {
      showToast(mapUserFacingError(e, 'Byen kunne ikke gemmes. Prøv igen.'), 'error');
    } finally {
      setQuickCitySaving(false);
    }
  };

  /* Automatisk upload af billede valgt under oprettelse — gemmes i sessionStorage */
  useEffect(() => {
    if (!user?.id || !hasPendingAvatar()) return;
    let cancelled = false;
    (async () => {
      const url = await applyPendingAvatar(user.id, authUser?.email);
      if (cancelled || !url) return;
      try {
        await updateProfile({ avatar: url });
        showToast('Profilbillede gemt! 📸');
      } catch (e) {
        console.warn('Auto-avatar apply fejlede:', e.message);
      }
    })();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const [viewPlayer, setViewPlayer] = useState(null);
  // Starter altid på 2v2. Før blev den sidste fane husket for altid (ejeren 22. dec. 2026).
  const [overviewMode, setOverviewMode] = useState("2v2");
  // Huskes (screenCache), så grafen og tallene står der med det samme, når man kommer tilbage.
  const americanoKey = `profil-americano:${user.id}`;
  const ligaKey = `profil-liga:${user.id}`;
  const [americanoEloHistoryRows, setAmericanoEloHistoryRows] = useScreenState(americanoKey, []);
  const [americanoEloHistoryLoading, setAmericanoEloHistoryLoading] = useState(() => !isScreenLoaded(americanoKey));
  const [ligaLoading, setLigaLoading] = useState(() => !isScreenLoaded(ligaKey));
  const [ligaStats, setLigaStats] = useScreenState(ligaKey, {
    leagues: 0,
    matches: 0,
    wins: 0,
    losses: 0,
    draws: 0,
  });
  const [overviewLastUpdated, setOverviewLastUpdated] = useState({
    "2v2": null,
    americano: null,
    liga: null,
  });

  useEffect(() => {
    if (!user?.id) {
      setAmericanoEloHistoryRows([]);
      setAmericanoEloHistoryLoading(false);
      return;
    }
    let cancelled = false;
    if (!isScreenLoaded(americanoKey)) setAmericanoEloHistoryLoading(true);
    (async () => {
      try {
        const { data, error } = await supabase
          .from('americano_elo_history')
          .select('id, old_rating, new_rating, change, created_at')
          .eq('user_id', user.id)
          .order('created_at', { ascending: true });
        if (error) throw error;
        if (cancelled) return;
        const mapped = (data || []).map((row) => ({
          id: row.id,
          old_rating: row.old_rating,
          new_rating: row.new_rating,
          change: row.change,
          date: row.created_at,
          match_id: row.id,
        }));
        setAmericanoEloHistoryRows(mapped);
        markScreenLoaded(americanoKey);
      } catch (error) {
        console.warn('americano_elo_history load:', error?.message || error);
        if (!cancelled && !isScreenLoaded(americanoKey)) setAmericanoEloHistoryRows([]);
      } finally {
        if (!cancelled) setAmericanoEloHistoryLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id, pStats?.americano_elo_rating, americanoKey, setAmericanoEloHistoryRows]);

  useEffect(() => {
    if (statsLoading || !user?.id) return;
    const now = new Date();
    setOverviewLastUpdated((prev) => ({
      ...prev,
      "2v2": now,
      americano: now,
    }));
  }, [
    statsLoading,
    user?.id,
    eloSyncKey,
    pStats?.americano_played,
    pStats?.americano_wins,
    pStats?.americano_draws,
    pStats?.americano_losses,
    pStats?.americano_elo_rating,
  ]);

  useEffect(() => {
    if (!user?.id) {
      setLigaStats({ leagues: 0, matches: 0, wins: 0, losses: 0, draws: 0 });
      setLigaLoading(false);
      setOverviewLastUpdated((prev) => ({ ...prev, liga: null }));
      return;
    }

    let cancelled = false;
    if (!isScreenLoaded(ligaKey)) setLigaLoading(true);

    (async () => {
      try {
        const { data: teamRows, error: teamError } = await supabase
          .from("league_teams")
          .select("id, league_id")
          .or(`player1_id.eq.${user.id},player2_id.eq.${user.id}`);

        if (teamError) throw teamError;

        const teams = teamRows || [];
        const teamIds = teams.map((t) => t.id).filter(Boolean);
        const leagueIds = [...new Set(teams.map((t) => t.league_id).filter(Boolean))];

        if (teamIds.length === 0) {
          if (!cancelled) {
            setLigaStats({ leagues: leagueIds.length, matches: 0, wins: 0, losses: 0, draws: 0 });
            markScreenLoaded(ligaKey);
            setLigaLoading(false);
          }
          return;
        }

        const [team1Res, team2Res] = await Promise.all([
          supabase
            .from("league_matches")
            .select("id, team1_id, team2_id, winner_id, status")
            .eq("status", "reported")
            .in("team1_id", teamIds),
          supabase
            .from("league_matches")
            .select("id, team1_id, team2_id, winner_id, status")
            .eq("status", "reported")
            .in("team2_id", teamIds),
        ]);

        if (team1Res.error) throw team1Res.error;
        if (team2Res.error) throw team2Res.error;

        const uniqueMatches = new Map();
        for (const m of [...(team1Res.data || []), ...(team2Res.data || [])]) {
          uniqueMatches.set(m.id, m);
        }

        const myTeamIds = new Set(teamIds);
        let matches = 0;
        let winsCount = 0;
        let lossesCount = 0;
        let drawsCount = 0;

        for (const m of uniqueMatches.values()) {
          const involved = myTeamIds.has(m.team1_id) || (m.team2_id && myTeamIds.has(m.team2_id));
          if (!involved) continue;
          matches += 1;

          if (!m.winner_id) {
            drawsCount += 1;
            continue;
          }

          if (myTeamIds.has(m.winner_id)) winsCount += 1;
          else lossesCount += 1;
        }

        if (!cancelled) {
          setLigaStats({
            leagues: leagueIds.length,
            matches,
            wins: winsCount,
            losses: lossesCount,
            draws: drawsCount,
          });
          markScreenLoaded(ligaKey);
        }
      } catch (error) {
        console.warn("Liga overview stats fejlede:", error?.message || error);
        if (!cancelled && !isScreenLoaded(ligaKey)) {
          setLigaStats({ leagues: 0, matches: 0, wins: 0, losses: 0, draws: 0 });
        }
      } finally {
        if (!cancelled) {
          setLigaLoading(false);
          setOverviewLastUpdated((prev) => ({ ...prev, liga: new Date() }));
        }
      }
    })();

    return () => { cancelled = true; };
  }, [user?.id, ligaKey, setLigaStats]);

  const winPct = games > 0 ? Math.round((wins / games) * 100) : 0;
  const americanoElo = Math.round(Number(pStats.americano_elo_rating) || 1000);
  const americanoPlayed = Number(pStats.americano_played) || 0;
  const americanoWins = Number(pStats.americano_wins) || 0;
  const americanoDraws = Number(pStats.americano_draws) || 0;
  const americanoLosses = Number(pStats.americano_losses) || 0;
  const americanoRounds = americanoWins + americanoDraws + americanoLosses;
  const americanoWinPct = americanoRounds > 0 ? Math.round((americanoWins / americanoRounds) * 100) : 0;
  const ligaWinPct = ligaStats.matches > 0 ? Math.round((ligaStats.wins / ligaStats.matches) * 100) : 0;
  const americanoOverviewCards = [
    { label: TOURNAMENT_ELO_LABEL, value: americanoElo, color: theme.text },
    { label: "Americano/Mexicano", value: americanoPlayed, color: theme.text },
    { label: "Runder i alt", value: americanoRounds, color: theme.text },
    { label: "Runder vundet", value: americanoWins, color: americanoOutcomeColors.win.text },
    { label: "Runder uafgjort", value: americanoDraws, color: americanoOutcomeColors.tie.text },
    { label: "Runder tabt", value: americanoLosses, color: americanoOutcomeColors.loss.text },
    { label: "Vundet", value: americanoRounds > 0 ? americanoWinPct + "%" : "—", color: theme.text },
  ];
  const ligaOverviewCards = [
    { label: "Ligaer", value: ligaStats.leagues, color: theme.text },
    { label: "Kampe", value: ligaStats.matches, color: theme.text },
    { label: "Sejre", value: ligaStats.wins, color: theme.green },
    { label: "Tab", value: ligaStats.losses, color: theme.loss },
    { label: "Uafgjort", value: ligaStats.draws, color: theme.textLight },
    { label: "Vundet", value: ligaStats.matches > 0 ? ligaWinPct + "%" : "--", color: theme.text },
  ];
  // 2v2-tallene (kampe, sejre, procent, i træk) står allerede på Profil, så her vises kun
  // Americano- og liga-tallene, som ikke står andre steder (ejeren 16. dec. 2026).
  const activeOverviewCards =
    overviewMode === "americano"
      ? americanoOverviewCards
      : overviewMode === "liga"
        ? ligaOverviewCards
        : [];
  const is2v2Mode = overviewMode === "2v2";
  const isAmericanoMode = overviewMode === "americano";
  const isLigaMode = overviewMode === "liga";
  const activeModeLabel = PROFILE_MODE_LABELS[overviewMode] || overviewMode;
  const activeEloGraphData = isAmericanoMode ? americanoEloHistoryRows : eloHistory;
  const activeEloGraphLoading = isAmericanoMode ? americanoEloHistoryLoading : statsLoading;
  const activeEloGraphLabel = isAmericanoMode ? TOURNAMENT_ELO_GRAPH_LABEL : TWO_V_TWO_ELO_LABEL;
  const activeEloGraphEmptyText = isAmericanoMode
    ? TOURNAMENT_ELO_GRAPH_EMPTY
    : `Spil mindst 2 kampe for at se din ${TWO_V_TWO_ELO_LABEL}-graf.`;
  // Højdepunkterne findes kun for 2v2; for Americano stod overskriften alene uden indhold.
  const showPerformanceSection = is2v2Mode && !statsLoading;
  const show2v2RelationsSection =
    is2v2Mode
    && !statsLoading
    && !partnerOpponentLoading
    && partnerOpponentStats
    && (partnerOpponentStats.partners.length > 0 || partnerOpponentStats.opponents.length > 0);
  const showAmericanoRelationsSection =
    isAmericanoMode
    && !americanoRelationLoading
    && americanoRelationStats
    && (
      americanoRelationStats.bestPartners.length > 0
      || americanoRelationStats.toughestPartners.length > 0
      || americanoRelationStats.hardestOpponents.length > 0
      || americanoRelationStats.easiestOpponents.length > 0
    );
  const showLigaRelationsSection =
    isLigaMode
    && !ligaRelationLoading
    && ligaRelationStats
    && (
      ligaRelationStats.bestPartners.length > 0
      || ligaRelationStats.toughestPartners.length > 0
      || ligaRelationStats.hardestOpponents.length > 0
      || ligaRelationStats.easiestOpponents.length > 0
    );
  const showRelationsSection =
    show2v2RelationsSection || showAmericanoRelationsSection || showLigaRelationsSection;
  const profileBadges = useMemo(() => {
    const ctx = {
      games,
      wins,
      winPct,
      elo,
      peakElo,
      currentStreak: twoV2CurrentStreak,
      bestStreak: twoV2BestStreak,
      todayEloChange,
      maxPartnerGames: partnerOpponentStats?.maxPartnerGames || 0,
      americanoPlayed,
      americanoRounds,
      americanoWins,
      americanoWinPct,
      americanoElo,
      leagues: ligaStats.leagues,
      ligaMatches: ligaStats.matches,
      ligaWins: ligaStats.wins,
      ligaWinPct,
    };
    if (overviewMode === 'americano') return getProfileBadges('americano', ctx);
    if (overviewMode === 'liga') return getProfileBadges('liga', ctx);
    return getProfileBadges('2v2', ctx);
  }, [
    overviewMode,
    games,
    wins,
    winPct,
    elo,
    peakElo,
    twoV2CurrentStreak,
    twoV2BestStreak,
    todayEloChange,
    partnerOpponentStats?.maxPartnerGames,
    americanoPlayed,
    americanoRounds,
    americanoWins,
    americanoWinPct,
    americanoElo,
    ligaStats.leagues,
    ligaStats.matches,
    ligaStats.wins,
    ligaWinPct,
  ]);

  const profileBadgesLoading =
    overviewMode === '2v2'
      ? statsLoading
      : overviewMode === 'americano'
        ? statsLoading
        : ligaLoading;

  const activeOverviewUpdatedAt = formatUpdatedAtDa(overviewLastUpdated[overviewMode]);

  return (
    <div>
      {!editing ? (
      <div>
        <div data-tour="profile-main" className="pm-tour-scroll-anchor">
        <ScreenHeader title="Min statistik" back />
        <EmailConfirmReminder user={authUser} />
        <div className="pm-profile-top">
        {/* Profile card – centered pf-head layout matching mockup */}
        <div className="pm-profile-card" style={{ background: theme.surface, borderRadius: theme.radius, padding: "0 0 16px", boxShadow: theme.shadow, border: "1px solid " + theme.border, marginBottom: "16px", overflow: 'hidden', position: 'relative' }}>
          {/* Edit button floating in top-right corner */}
          <div style={{ position: 'absolute', top: 14, right: 14, zIndex: 1 }}>
            <button
              onClick={openEdit}
              style={{ ...btn(false), padding: "5px 10px", fontSize: "12px", color: theme.textMid, background: theme.surfaceAlt, borderColor: theme.border }}
            >
              <Settings size={12} /> Rediger
            </button>
          </div>
          {/* Centered header: avatar + name + location + tags */}
          <div style={{ textAlign: 'center', padding: '18px 18px 14px' }}>
            <div style={{ position: 'relative', display: 'inline-block', margin: '0 auto' }}>
              <AvatarCircle
                avatar={user.avatar} name={user.full_name || user.name}
                size={96}
                emojiSize="29px"
                style={{ border: '3px solid ' + theme.surface, boxShadow: theme.shadow }}
              />
              {user.level != null && user.level !== '' && (
                <div style={{ position: 'absolute', bottom: 2, right: 2, width: 22, height: 22, borderRadius: '50%', background: theme.navy, color: 'var(--pm-on-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid ' + theme.surface }}>
                  <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 13 4 4L19 7"/></svg>
                </div>
              )}
            </div>
            <h2 className="pm-v4-display" style={{ fontSize: 24, color: theme.text, margin: '12px 0 0' }}>{displayName}</h2>
            <p style={{ color: theme.textLight, fontSize: 13, marginTop: 3 }}>
              {user.city ? `${user.city}, ` : ''}{user.area || authUser?.email}
            </p>
            <div style={{ display: 'flex', gap: 7, marginTop: 9, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center' }}>
              {!statsLoading && is2v2Mode && elo != null ? (
                <span style={tag(theme.surfaceMuted, theme.text)}>{TWO_V_TWO_ELO_LABEL} {elo}</span>
              ) : null}
              {user.level != null && user.level !== '' ? (
                <span style={tag(theme.surfaceMuted, theme.text)}>
                  Niveau {formatPlaytomicLevel(user.level)}
                </span>
              ) : null}
              {!statsLoading && isAmericanoMode && <span style={tag(theme.surfaceMuted, theme.textMid)}>{TOURNAMENT_ELO_LABEL} {americanoElo}</span>}
              {!statsLoading && isLigaMode && !ligaLoading && ligaStats.matches > 0 && (
                <span style={tag(theme.surfaceMuted, theme.textMid)}>{ligaStats.matches} ligakampe</span>
              )}
              {user.birth_year && <span style={tag(theme.surfaceMuted, theme.textMid)}>{calcAge(user.birth_year, user.birth_month, user.birth_day)} år</span>}
              {user.play_style && <span style={tag(theme.surfaceMuted, theme.textMid)}>{user.play_style}</span>}
              {user.court_side && <span style={tag(theme.surfaceMuted, theme.textMid)}>{user.court_side}</span>}
              {user.intent_now && <span style={tag(theme.surfaceMuted, theme.textMid)}>{intentDisplayLabel(user.intent_now)}</span>}
              {aboutTagLabels(user.about_tags).map((label) => <span key={label} style={tag(theme.surfaceMuted, theme.textMid)}>{label}</span>)}
              {isSeekingActiveProfile(user) && <span style={tag(theme.greenBg, theme.green)}>Søger makker</span>}
            </div>
          </div>


          <div style={{ padding: '0 18px' }}>
          {user.bio && <p style={{ fontSize: "13px", color: theme.textMid, lineHeight: 1.5, marginBottom: "16px", fontStyle: "italic" }}>&ldquo;{displayUserText(user.bio)}&rdquo;</p>}
          {!editing ? <RankedinButton rankedinId={user.rankedin_id} onOpen={() => setRankedinOpen(true)} /> : null}
          {rankedinOpen ? (
            <RankedinSheet rankedinId={user.rankedin_id} playerName="Din profil" onClose={() => setRankedinOpen(false)} />
          ) : null}

          {!editing && !isValidProfileRegion(user.area) ? (
            <div style={profilePromptCardStyle}>
              <div style={{ fontSize: '13px', fontWeight: 700, color: theme.text, marginBottom: '4px' }}>
                Vælg region
              </div>
              <p style={{ fontSize: '13px', color: theme.textLight, lineHeight: 1.45, marginBottom: '10px' }}>
                Din profil mangler en region. Det er påkrævet, så andre kan finde dig i det rigtige område.
              </p>
              <button
                type="button"
                onClick={() => setRegionOpen(true)}
                style={{ ...btn(true), padding: '8px 14px', fontSize: '12px' }}
              >
                Vælg region
              </button>
            </div>
          ) : null}
          <ChoiceSheet
            open={regionOpen}
            title="Vælg region"
            options={APP_REGIONS.map((r) => ({ value: r, label: r }))}
            value=""
            onPick={handlePickRegion}
            onClose={() => setRegionOpen(false)}
          />

          {!editing && isValidProfileRegion(user.area) && !isValidCityPlace(user) ? (
            <div style={profilePromptCardStyle}>
              <div style={{ fontSize: '13px', fontWeight: 700, color: theme.text, marginBottom: '4px' }}>
                {hasIncompleteCityProfile(user) ? 'Bekræft din by' : 'Tilføj din by'}
              </div>
              <p style={{ fontSize: '13px', color: theme.textLight, lineHeight: 1.55, marginBottom: '10px' }}>
                {hasIncompleteCityProfile(user) ? (
                  <>
                    Du har angivet &quot;{user.city}&quot;, men vi mangler præcis placering for at vise ca. afstand til andre makkere.
                    Vælg byen fra listen — eller bekræft automatisk.
                  </>
                ) : (
                  <>
                    Vi bruger din by til at vise ca. afstand til andre makkere (fx &quot;ca. 12 km&quot;) og til at tippe dig om åbne kampe i nærheden.
                    Vi følger dig ikke med GPS — du vælger bare hvor du typisk spiller fra.
                  </>
                )}
              </p>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <div style={{ flex: '1 1 180px' }}>
                  <CityPlaceSearchField
                    id="profil-quick-city"
                    value={quickCityPlace}
                    onChange={setQuickCityPlace}
                    seedQuery={user?.city || ''}
                    inputStyle={{ ...inputStyle, marginBottom: 0 }}
                    placeholder="Søg efter by eller postnummer…"
                  />
                </div>
                {hasIncompleteCityProfile(user) ? (
                  <button
                    type="button"
                    onClick={handleConfirmStoredCity}
                    disabled={quickCitySaving}
                    style={{ ...btn(false), padding: '8px 14px', fontSize: '12px', opacity: quickCitySaving ? 0.6 : 1 }}
                  >
                    {quickCitySaving ? 'Gemmer…' : `Bekræft ${user.city}`}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={handleQuickCitySave}
                  disabled={quickCitySaving || !isValidCityPlace(quickCityPlace)}
                  style={{ ...btn(true), padding: '8px 14px', fontSize: '12px', opacity: quickCitySaving ? 0.6 : 1 }}
                >
                  {quickCitySaving ? 'Gemmer…' : 'Gem by'}
                </button>
              </div>
            </div>
          ) : null}

          <div className="pm-profile-overview-tabs">
          <PillTabs
            tabs={PROFILE_OVERVIEW_TABS}
            value={overviewMode}
            onChange={setOverviewMode}
            ariaLabel="Statistik-type"
            size="sm"
            className="pm-pill-tabs--fill"
          />
          </div>

          {/* Stats — først når frisk profil + historik er hentet (ingen flash) */}
          {statsLoading || (overviewMode === "liga" && ligaLoading) ? (
            <div style={{ marginBottom: 20 }}><SkeletonRows label={`Henter dine tal for ${activeModeLabel}`} rows={3} low onCard /></div>
          ) : (
          <>
          {/* Kun hvornår tallene sidst blev opdateret; "Datakilde: …" var teknisk sprog. */}
          {activeOverviewCards.length > 0 && activeOverviewUpdatedAt !== 'ukendt' ? (
            <div style={{ fontSize: 13, color: theme.textLight, marginBottom: 10, lineHeight: 1.45 }}>
              Opdateret {activeOverviewUpdatedAt}
            </div>
          ) : null}
          {activeOverviewCards.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 11, marginBottom: 20 }}>
            {activeOverviewCards.map((s, i) => (
              <div key={i} style={{ textAlign: 'center', padding: '13px 15px', background: 'var(--pm-surface-muted)', borderRadius: 'var(--pm-radius-sm)', border: '1px solid var(--pm-americano-tie-border)' }}>
                <div style={{ fontSize: '13px', lineHeight: 1.38, fontWeight: 600, color: theme.textLight, letterSpacing: '0.03em' }}>{s.label}</div>
                {s.form ? (
                  <div style={{ display: 'flex', gap: 4, justifyContent: 'center', marginTop: 9 }}>
                    {s.form.length > 0 ? s.form.map((r, j) => (
                      <div key={j} style={{ width: 21, height: 21, borderRadius: '50%', background: r.result === 'win' ? 'var(--pm-green)' : r.result === 'loss' ? 'var(--pm-red)' : 'var(--pm-border)', color: 'var(--pm-on-accent)', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {r.result === 'win' ? 'V' : r.result === 'loss' ? 'T' : 'U'}
                      </div>
                    )) : <div style={{ fontSize: '13px', color: theme.textLight, marginTop: 4 }}>—</div>}
                  </div>
                ) : (
                  <div style={{ fontFamily: 'var(--pm-font-brand)', fontSize: 22, fontWeight: 800, letterSpacing: '-0.03em', color: s.color || theme.text, marginTop: 4 }}>{s.value}</div>
                )}
              </div>
            ))}
          </div>
          ) : null}
          {/* Turnerings-ELO som graf. 2v2-ELO'en og dens graf står på Profil, så den ikke står to steder
              (ejeren 16. dec. 2026). */}
          {isAmericanoMode && (
            <div style={{ margin: '0 0 20px', borderRadius: 'var(--pm-radius-sm)', padding: '17px', background: 'linear-gradient(150deg, var(--pm-navy-deep), var(--pm-navy-soft))', color: 'var(--pm-on-accent)', boxShadow: theme.shadowLg }}>
              <div style={{ fontSize: '13px', lineHeight: 1.38, fontWeight: 700, color: 'var(--pm-hero-subtitle)', marginBottom: '6px' }}>
                Aktuel {isAmericanoMode ? TOURNAMENT_ELO_LABEL : TWO_V_TWO_ELO_LABEL}
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: '12px' }}>
                <div className="pm-v4-num" style={{ fontSize: '48px' }}>
                  {(is2v2Mode ? elo : americanoElo) ?? '—'}
                </div>
                {is2v2Mode && todayEloChange !== 0 && (
                  <div style={{ fontSize: '13px', fontWeight: 700, color: todayEloChange > 0 ? 'var(--pm-success-border)' : 'var(--pm-danger-border)', letterSpacing: '-0.2px' }}>
                    {todayEloChange > 0 ? <TrendingUp size={14} aria-hidden style={{ verticalAlign: '-2px' }} /> : <TrendingDown size={14} aria-hidden style={{ verticalAlign: '-2px' }} />} {todayEloChange > 0 ? '+' : ''}{todayEloChange} i dag
                  </div>
                )}
              </div>
              <KeepRoom name="graf" ready={!activeEloGraphLoading} guess={170}>
                <EloGraph
                  data={activeEloGraphData}
                  valueLabel={activeEloGraphLabel}
                  emptyText={activeEloGraphEmptyText}
                  dark
                />
              </KeepRoom>
            </div>
          )}
          </>
          )}

          {!profileBadgesLoading && (
            <ProfileBadgeGallery badges={profileBadges} modeLabel={activeModeLabel} />
          )}

        </div>
        </div>
        </div>

        {showPerformanceSection ? (
        <>
        <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, margin: "14px 18px 8px" }}>
          Højdepunkter · {activeModeLabel}
        </div>
        {/* Ekstra statistik — kun 2v2: samlet 2×2 gitter */}
        {!statsLoading && is2v2Mode && (() => {
          const { currentStreak, bestStreak } = winStreaksFromEloHistory(eloHistory);

          const monthStats = {};
          eloHistory.forEach(h => {
            const key = h.date?.slice(0, 7);
            if (!key) return;
            if (!monthStats[key]) monthStats[key] = { wins: 0, games: 0, change: 0 };
            monthStats[key].games++;
            if (h.result === "win") monthStats[key].wins++;
            monthStats[key].change += (h.change || 0);
          });
          const months = Object.entries(monthStats);
          const bestMonth = months.length > 0
            ? months.reduce((best, [k, v]) => v.change > (best.change || -Infinity) ? { month: k, ...v } : best, { change: -Infinity })
            : null;
          const monthNames = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
          const fmtMonth = (m) => { const [y, mo] = m.split("-"); return monthNames[parseInt(mo, 10) - 1] + " " + y; };

          const statCard = (children) => (
            <div style={{ background: theme.surface, borderRadius: theme.radius, padding: "14px 16px", boxShadow: theme.shadow, border: "1px solid " + theme.border }}>
              {children}
            </div>
          );

          return (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "16px" }}>
              {statCard(<>
                {/* Din bedste stime er det nye her; stimen lige nu står også på Profil. */}
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "6px" }}>Flest sejre i træk</div>
                <div className="pm-v4-num" style={{ fontSize: "32px", color: theme.text }}>{bestStreak}</div>
                <div style={{ fontSize: "13px", lineHeight: 1.38, color: theme.textMid, marginTop: "4px" }}>Lige nu: {currentStreak} i træk</div>
              </>)}
              {statCard(<>
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "6px" }}>Bedste måned</div>
                {bestMonth && bestMonth.month ? (
                  <>
                    <div style={{ fontSize: "15px", fontWeight: 800, color: theme.text, letterSpacing: "-0.02em" }}>{fmtMonth(bestMonth.month)}</div>
                    <div style={{ fontSize: "13px", lineHeight: 1.38, color: theme.textMid, marginTop: "4px" }}>
                      {bestMonth.wins}/{bestMonth.games} sejre · {bestMonth.change > 0 ? "+" : ""}{bestMonth.change} ELO
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: "13px", color: theme.textMid, marginTop: "2px" }}>Ingen data endnu</div>
                )}
              </>)}
              {statCard(<>
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "6px" }}>Højeste ELO</div>
                {peakElo ? (
                  <>
                    <div className="pm-v4-num" style={{ fontSize: "30px", color: theme.text }}>🏆 {peakElo}</div>
                    <div style={{ fontSize: "13px", lineHeight: 1.38, color: theme.textMid, marginTop: "4px" }}>Bedste nogensinde</div>
                  </>
                ) : (
                  <div style={{ fontSize: "22px", fontWeight: 800, color: theme.textLight }}>—</div>
                )}
              </>)}
              {statCard(<>
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "10px" }}>Seneste form</div>
                {recentForm.length > 0 ? (
                  <>
                    <div style={{ display: "flex", gap: "5px", alignItems: "center", justifyContent: "center", marginBottom: "6px" }}>
                      {recentForm.map((r, i) => (
                        <div key={i} title={r.result === 'win' ? 'Sejr' : r.result === 'loss' ? 'Nederlag' : 'Uafgjort'} style={{
                          width: "24px", height: "24px", borderRadius: "50%", flexShrink: 0,
                          background: r.result === 'win' ? 'var(--pm-form-win)' : r.result === 'loss' ? 'var(--pm-form-loss)' : 'var(--pm-form-draw)',
                          display: "flex", alignItems: "center", justifyContent: "center",
                          fontSize: "13px", fontWeight: 700, color: "var(--pm-on-accent)",
                          lineHeight: 1.38,
                        }}>
                          {r.result === 'win' ? 'V' : r.result === 'loss' ? 'T' : 'U'}
                        </div>
                      ))}
                    </div>
                    <div style={{ fontSize: "13px", lineHeight: 1.38, color: theme.textMid }}>{recentForm.length === 1 ? "Seneste kamp" : `Seneste ${recentForm.length} kampe`}</div>
                  </>
                ) : (
                  <div style={{ fontSize: "13px", color: theme.textMid }}>Ingen kampe endnu</div>
                )}
              </>)}
            </div>
          );
        })()}
        </>
        ) : null}

        {showRelationsSection && (
          <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, margin: "14px 18px 8px" }}>
            Relationer · {activeModeLabel}
          </div>
        )}
        {isAmericanoMode && americanoRelationLoading && (
          <div style={{ textAlign: "center", padding: "16px", color: theme.textLight, fontSize: "13px", marginBottom: "16px" }}>
            Henter makkere og modstandere…
          </div>
        )}
        {isAmericanoMode && !americanoRelationLoading && americanoRelationStats
          && !showAmericanoRelationsSection && americanoRounds > 0 && (
          <div style={{ fontSize: "13px", color: theme.textMid, marginBottom: "16px", lineHeight: 1.45 }}>
            Spil kampe på banen med makkere og modstandere i afsluttede Americano/Mexicano — så vises dine relationer her.
          </div>
        )}
        {isLigaMode && ligaRelationLoading && (
          <div style={{ textAlign: "center", padding: "16px", color: theme.textLight, fontSize: "13px", marginBottom: "16px" }}>
            Henter hold og modstandere…
          </div>
        )}
        {isLigaMode && !ligaRelationLoading && ligaRelationStats
          && !showLigaRelationsSection && ligaStats.matches > 0 && (
          <div style={{ fontSize: "13px", color: theme.textMid, marginBottom: "16px", lineHeight: 1.45 }}>
            Spil rapporterede ligakampe med makkere og modstandere — så vises dine relationer her.
          </div>
        )}
        {/* Relationer — kun 2v2 */}
        {show2v2RelationsSection && partnerOpponentStats && (
          <>
            {partnerOpponentStats.partners.length > 0 && (
              <div style={{ background: theme.surface, borderRadius: theme.radius, padding: "18px", boxShadow: theme.shadow, border: "1px solid " + theme.border, marginBottom: "10px" }}>
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "14px" }}>{RELATION_SECTION_LABELS.winMostWith}</div>
                {partnerOpponentStats.partners.map((p, i) => (
                  <div key={p.userId} style={{ marginBottom: i < partnerOpponentStats.partners.length - 1 ? "10px" : 0 }}>
                    <RelationRow
                      emoji={p.emoji}
                      name={p.name}
                      subtitle={`${kampeCount(p.asPartner.games)} sammen`}
                      statValue={`${Math.round((p.asPartner.wins / p.asPartner.games) * 100)}%`}
                      statColor={theme.green}
                      statLabel="sejr"
                      avatarStyle={{ background: theme.surfaceMuted, border: "1px solid " + theme.border }}
                      onOpen={() => setViewPlayer({ id: p.userId, name: p.name, avatar: p.emoji })}
                    />
                  </div>
                ))}
              </div>
            )}
            {(partnerOpponentStats.worstPartners || []).length > 0 && (
              <div style={{ background: theme.surface, borderRadius: theme.radius, padding: "18px", boxShadow: theme.shadow, border: "1px solid " + theme.border, marginBottom: "10px" }}>
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "14px" }}>{RELATION_SECTION_LABELS.loseMostWith}</div>
                {partnerOpponentStats.worstPartners.map((p, i) => (
                  <div key={p.userId} style={{ marginBottom: i < partnerOpponentStats.worstPartners.length - 1 ? "10px" : 0 }}>
                    <RelationRow
                      emoji={p.emoji}
                      name={p.name}
                      subtitle={`${kampeCount(p.asPartner.games)} sammen`}
                      statValue={`${lossPercent(p.asPartner)}%`}
                      statColor={theme.warm}
                      statLabel="nederlag som makker"
                      avatarStyle={{ background: theme.warmBg, border: "1px solid " + `color-mix(in srgb, ${theme.warm} 25%, transparent)` }}
                      onOpen={() => setViewPlayer({ id: p.userId, name: p.name, avatar: p.emoji })}
                    />
                  </div>
                ))}
              </div>
            )}
            {(partnerOpponentStats.bestOpponents || []).length > 0 && (
              <div style={{ background: theme.surface, borderRadius: theme.radius, padding: "18px", boxShadow: theme.shadow, border: "1px solid " + theme.border, marginBottom: "10px" }}>
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "14px" }}>{RELATION_SECTION_LABELS.winMostAgainst}</div>
                {partnerOpponentStats.bestOpponents.map((p, i) => (
                  <div key={p.userId} style={{ marginBottom: i < partnerOpponentStats.bestOpponents.length - 1 ? "10px" : 0 }}>
                    <RelationRow
                      emoji={p.emoji}
                      name={p.name}
                      subtitle={`${kampeCount(p.asOpponent.games)} imod`}
                      statValue={`${Math.round((p.asOpponent.wins / p.asOpponent.games) * 100)}%`}
                      statColor={theme.green}
                      statLabel="din sejr"
                      avatarStyle={{ background: theme.greenBg, border: "1px solid " + `color-mix(in srgb, ${theme.green} 25%, transparent)` }}
                      onOpen={() => setViewPlayer({ id: p.userId, name: p.name, avatar: p.emoji })}
                    />
                  </div>
                ))}
              </div>
            )}
            {(() => {
              const hardOpponents = partnerOpponentStats.opponents;
              if (hardOpponents.length === 0) return null;
              return (
                <div style={{ background: theme.surface, borderRadius: theme.radius, padding: "18px", boxShadow: theme.shadow, border: "1px solid " + theme.border, marginBottom: "16px" }}>
                  <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "14px" }}>{RELATION_SECTION_LABELS.loseMostAgainst}</div>
                  {hardOpponents.map((p, i) => {
                    const theirWinPct = lossPercent(p.asOpponent);
                    return (
                      <div key={p.userId} style={{ marginBottom: i < hardOpponents.length - 1 ? "10px" : 0 }}>
                        <RelationRow
                          emoji={p.emoji}
                          name={p.name}
                          subtitle={`${kampeCount(p.asOpponent.games)} imod`}
                          statValue={`${theirWinPct}%`}
                          statColor={theme.loss}
                          statLabel="de vinder"
                          avatarStyle={{ background: theme.surfaceMuted, border: `1px solid ${theme.border}` }}
                          onOpen={() => setViewPlayer({ id: p.userId, name: p.name, avatar: p.emoji })}
                        />
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </>
        )}

        {/* Americano: makker/modstander pr. runde */}
        {showAmericanoRelationsSection && americanoRelationStats && (
          <>
            {americanoRelationStats.bestPartners.length > 0 && (
              <div style={{ background: theme.surface, borderRadius: theme.radius, padding: "18px", boxShadow: theme.shadow, border: "1px solid " + theme.border, marginBottom: "10px" }}>
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "14px" }}>{RELATION_SECTION_LABELS.winMostWith}</div>
                {americanoRelationStats.bestPartners.map((p, i) => (
                  <div key={p.userId} style={{ marginBottom: i < americanoRelationStats.bestPartners.length - 1 ? "10px" : 0 }}>
                    <RelationRow
                      emoji={p.emoji}
                      name={p.name}
                      subtitle={`${p.asPartner.rounds} runder sammen`}
                      statValue={`${Math.round((p.asPartner.wins / p.asPartner.rounds) * 100)}%`}
                      statColor={americanoOutcomeColors.win.text}
                      statLabel="sejr på banen"
                      avatarStyle={{ background: theme.surfaceMuted, border: "1px solid " + theme.border }}
                      onOpen={() => setViewPlayer({ id: p.userId, name: p.name, avatar: p.emoji })}
                    />
                  </div>
                ))}
              </div>
            )}
            {americanoRelationStats.toughestPartners.length > 0 && (
              <div style={{ background: theme.surface, borderRadius: theme.radius, padding: "18px", boxShadow: theme.shadow, border: "1px solid " + theme.border, marginBottom: "10px" }}>
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "14px" }}>{RELATION_SECTION_LABELS.loseMostWith}</div>
                {americanoRelationStats.toughestPartners.map((p, i) => (
                  <div key={`tough-${p.userId}`} style={{ marginBottom: i < americanoRelationStats.toughestPartners.length - 1 ? "10px" : 0 }}>
                    <RelationRow
                      emoji={p.emoji}
                      name={p.name}
                      subtitle={`${p.asPartner.rounds} runder sammen`}
                      statValue={`${Math.round((1 - p.asPartner.wins / p.asPartner.rounds) * 100)}%`}
                      statColor={theme.warm}
                      statLabel="nederlag som makker"
                      avatarStyle={{ background: theme.warmBg, border: "1px solid " + `color-mix(in srgb, ${theme.warm} 25%, transparent)` }}
                      onOpen={() => setViewPlayer({ id: p.userId, name: p.name, avatar: p.emoji })}
                    />
                  </div>
                ))}
              </div>
            )}
            {americanoRelationStats.hardestOpponents.length > 0 && (
              <div style={{ background: theme.surface, borderRadius: theme.radius, padding: "18px", boxShadow: theme.shadow, border: "1px solid " + theme.border, marginBottom: "10px" }}>
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "14px" }}>{RELATION_SECTION_LABELS.loseMostAgainst}</div>
                {americanoRelationStats.hardestOpponents.map((p, i) => {
                  const theirWinPct = Math.round((1 - p.asOpponent.wins / p.asOpponent.rounds) * 100);
                  return (
                    <div key={`hard-${p.userId}`} style={{ marginBottom: i < americanoRelationStats.hardestOpponents.length - 1 ? "10px" : 0 }}>
                      <RelationRow
                        emoji={p.emoji}
                        name={p.name}
                        subtitle={`${p.asOpponent.rounds} runder imod`}
                        statValue={`${theirWinPct}%`}
                        statColor={americanoOutcomeColors.loss.text}
                        statLabel="de vinder"
                        avatarStyle={{ background: theme.surfaceMuted, border: `1px solid ${theme.border}` }}
                        onOpen={() => setViewPlayer({ id: p.userId, name: p.name, avatar: p.emoji })}
                      />
                    </div>
                  );
                })}
              </div>
            )}
            {americanoRelationStats.easiestOpponents.length > 0 && (
              <div style={{ background: theme.surface, borderRadius: theme.radius, padding: "18px", boxShadow: theme.shadow, border: "1px solid " + theme.border, marginBottom: "16px" }}>
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "14px" }}>{RELATION_SECTION_LABELS.winMostAgainst}</div>
                {americanoRelationStats.easiestOpponents.map((p, i) => (
                  <div key={`easy-${p.userId}`} style={{ marginBottom: i < americanoRelationStats.easiestOpponents.length - 1 ? "10px" : 0 }}>
                    <RelationRow
                      emoji={p.emoji}
                      name={p.name}
                      subtitle={`${p.asOpponent.rounds} runder imod`}
                      statValue={`${Math.round((p.asOpponent.wins / p.asOpponent.rounds) * 100)}%`}
                      statColor={americanoOutcomeColors.win.text}
                      statLabel="din sejr"
                      avatarStyle={{ background: theme.surfaceMuted, border: "1px solid " + theme.border }}
                      onOpen={() => setViewPlayer({ id: p.userId, name: p.name, avatar: p.emoji })}
                    />
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {showLigaRelationsSection && ligaRelationStats && (
          <>
            {ligaRelationStats.bestPartners.length > 0 && (
              <div style={{ background: theme.surface, borderRadius: theme.radius, padding: "18px", boxShadow: theme.shadow, border: "1px solid " + theme.border, marginBottom: "10px" }}>
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "14px" }}>{RELATION_SECTION_LABELS.winMostWith}</div>
                {ligaRelationStats.bestPartners.map((p, i) => (
                  <div key={p.userId} style={{ marginBottom: i < ligaRelationStats.bestPartners.length - 1 ? "10px" : 0 }}>
                    <RelationRow
                      emoji={p.emoji}
                      name={p.name}
                      subtitle={`${kampeCount(p.asPartner.matches)} sammen`}
                      statValue={`${Math.round((p.asPartner.wins / p.asPartner.matches) * 100)}%`}
                      statColor={theme.green}
                      statLabel="sejr"
                      avatarStyle={{ background: theme.surfaceMuted, border: "1px solid " + theme.border }}
                      onOpen={() => setViewPlayer({ id: p.userId, name: p.name, avatar: p.emoji })}
                    />
                  </div>
                ))}
              </div>
            )}
            {ligaRelationStats.toughestPartners.length > 0 && (
              <div style={{ background: theme.surface, borderRadius: theme.radius, padding: "18px", boxShadow: theme.shadow, border: "1px solid " + theme.border, marginBottom: "10px" }}>
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "14px" }}>{RELATION_SECTION_LABELS.loseMostWith}</div>
                {ligaRelationStats.toughestPartners.map((p, i) => (
                  <div key={`liga-tough-${p.userId}`} style={{ marginBottom: i < ligaRelationStats.toughestPartners.length - 1 ? "10px" : 0 }}>
                    <RelationRow
                      emoji={p.emoji}
                      name={p.name}
                      subtitle={`${kampeCount(p.asPartner.matches)} sammen`}
                      statValue={`${Math.round((1 - p.asPartner.wins / p.asPartner.matches) * 100)}%`}
                      statColor={theme.warm}
                      statLabel="nederlag som makker"
                      avatarStyle={{ background: theme.warmBg, border: "1px solid " + `color-mix(in srgb, ${theme.warm} 25%, transparent)` }}
                      onOpen={() => setViewPlayer({ id: p.userId, name: p.name, avatar: p.emoji })}
                    />
                  </div>
                ))}
              </div>
            )}
            {ligaRelationStats.hardestOpponents.length > 0 && (
              <div style={{ background: theme.surface, borderRadius: theme.radius, padding: "18px", boxShadow: theme.shadow, border: "1px solid " + theme.border, marginBottom: "10px" }}>
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "14px" }}>{RELATION_SECTION_LABELS.loseMostAgainst}</div>
                {ligaRelationStats.hardestOpponents.map((p, i) => {
                  const theirWinPct = Math.round((1 - p.asOpponent.wins / p.asOpponent.matches) * 100);
                  return (
                    <div key={`liga-hard-${p.userId}`} style={{ marginBottom: i < ligaRelationStats.hardestOpponents.length - 1 ? "10px" : 0 }}>
                      <RelationRow
                        emoji={p.emoji}
                        name={p.name}
                        subtitle={`${kampeCount(p.asOpponent.matches)} imod`}
                        statValue={`${theirWinPct}%`}
                        statColor={theme.loss}
                        statLabel="de vinder"
                        avatarStyle={{ background: theme.surfaceMuted, border: `1px solid ${theme.border}` }}
                        onOpen={() => setViewPlayer({ id: p.userId, name: p.name, avatar: p.emoji })}
                      />
                    </div>
                  );
                })}
              </div>
            )}
            {ligaRelationStats.easiestOpponents.length > 0 && (
              <div style={{ background: theme.surface, borderRadius: theme.radius, padding: "18px", boxShadow: theme.shadow, border: "1px solid " + theme.border, marginBottom: "16px" }}>
                <div style={{ fontSize: "13px", lineHeight: 1.38, fontWeight: 700, color: theme.textLight, marginBottom: "14px" }}>{RELATION_SECTION_LABELS.winMostAgainst}</div>
                {ligaRelationStats.easiestOpponents.map((p, i) => (
                  <div key={`liga-easy-${p.userId}`} style={{ marginBottom: i < ligaRelationStats.easiestOpponents.length - 1 ? "10px" : 0 }}>
                    <RelationRow
                      emoji={p.emoji}
                      name={p.name}
                      subtitle={`${kampeCount(p.asOpponent.matches)} imod`}
                      statValue={`${Math.round((p.asOpponent.wins / p.asOpponent.matches) * 100)}%`}
                      statColor={theme.green}
                      statLabel="din sejr"
                      avatarStyle={{ background: theme.surfaceMuted, border: "1px solid " + theme.border }}
                      onOpen={() => setViewPlayer({ id: p.userId, name: p.name, avatar: p.emoji })}
                    />
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        </div>
      </div>
      ) : (
        <ProfileEditPage user={user} showToast={showToast} />
      )}
      {viewPlayer && <PlayerProfileModal player={viewPlayer} onClose={() => setViewPlayer(null)} showToast={showToast} />}
    </div>
  );
}

