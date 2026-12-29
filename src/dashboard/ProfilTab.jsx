import { useState, useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { RankedinButton, RankedinSheet } from '../components/RankedinSheet';
import { useAuth } from '../lib/AuthContext';
import { supabase } from '../lib/supabase';
import { isScreenLoaded, markScreenLoaded, useScreenState } from '../lib/screenCache';
import { useLigaPartnerOpponentStats } from '../lib/ligaRelationStats';
import { statsFromEloHistoryRows, useProfileEloBundle, winStreaksFromEloHistory, usePartnerOpponentStats, sortEloHistoryChronological } from '../lib/eloHistoryUtils';
import { lossPercent } from '../lib/partnerOpponentRanking';
import { useAmericanoPartnerOpponentStats } from '../lib/americanoRelationStats';
import { KeepRoom } from '../components/KeepRoom';
import { EloGraph } from '../components/EloGraph';
import { ScreenHeader } from '../components/ScreenHeader';
import { SkeletonRows } from '../components/ScreenSkeleton';
import { EmailConfirmReminder } from '../components/EmailConfirmReminder';
import { ProfileEditPage } from './ProfileEditPage';
import { isValidProfileRegion } from '../lib/profileUtils';
import { APP_REGIONS } from '../lib/appRegions';
import { buildRegionPatch } from '../lib/sharedAvailability';
import { hasPendingAvatar, applyPendingAvatar } from '../lib/avatarUpload';
import { mapUserFacingError } from '../lib/userFacingErrors';
import { AvatarCircle } from '../components/AvatarCircle';
import { PlayerProfileModal } from './PlayerProfileModal';
import { AnswerGroup, AnswerRow } from '../components/AnswerList';
import { ChoiceSheet } from '../components/ChoiceSheet';
import { PillTabs } from '../components/PillTabs';
import { ProfileBadgeGallery } from '../components/ProfileBadgeGallery';
import { getProfileBadges } from '../lib/profileBadges';
import {
  TOURNAMENT_ELO_GRAPH_EMPTY,
  TOURNAMENT_ELO_GRAPH_LABEL,
  TOURNAMENT_ELO_LABEL,
  TOURNAMENT_MODE_LABEL,
} from '../lib/tournamentCopy';
import { countLabel, kampeCount } from '../lib/danishCount';
import { copenhagenTodayYmd } from '../lib/matchDisplayUtils';
import '../styles/mere.css';
import '../styles/statistik.css';

const PROFILE_OVERVIEW_TABS = [
  { id: '2v2', label: '2v2' },
  { id: 'americano', label: TOURNAMENT_MODE_LABEL },
  { id: 'liga', label: 'Liga' },
];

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

const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const monthLabel = (key) => {
  const [year, month] = key.split("-");
  return `${MONTHS[parseInt(month, 10) - 1]} ${year}`;
};

/** Den måned, hvor man fik mest ELO. */
function bestMonthFromHistory(rows) {
  const months = {};
  for (const row of rows) {
    const key = row.date?.slice(0, 7);
    if (!key) continue;
    months[key] = months[key] || { month: key, wins: 0, games: 0, change: 0 };
    months[key].games += 1;
    if (row.result === "win") months[key].wins += 1;
    months[key].change += row.change || 0;
  }
  return Object.values(months).reduce((best, m) => (!best || m.change > best.change ? m : best), null);
}

function StatCard({ label, children, note = "" }) {
  return (
    <div className="pm-stat-card">
      <span>{label}</span>
      {children}
      {note ? <small>{note}</small> : null}
    </div>
  );
}

const FORM_LETTER = { win: "V", loss: "T" };
const FORM_WORD = { win: "Sejr", loss: "Nederlag" };

/** Makkere og modstandere i ét hvidt kort. Et tryk åbner spillerens profil. */
function RelationCard({ title, people, onOpen }) {
  if (!people.length) return null;
  return (
    <section className="pm-stat-people">
      <h2>{title}</h2>
      <ul>
        {people.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onOpen({ id: p.id, name: p.name, avatar: p.avatar })}>
              <AvatarCircle avatar={p.avatar} name={p.name} size={40} emojiSize="16px" style={{ flexShrink: 0 }} />
              <span className="pm-stat-people-who">
                <b>{p.name}</b>
                <small>{p.count}</small>
              </span>
              <span className={`pm-stat-people-share${p.won ? " is-won" : ""}`}>
                <b>{p.share}</b>
                <small>{p.shareLabel}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * De fire lister ens for 2v2, Americano/Mexicano og Liga.
 * @param {"asPartner"|"asOpponent"} side
 */
function relationPeople(list, side, won, countText) {
  return (list || []).map((p) => ({
    id: p.userId,
    name: p.name,
    avatar: p.emoji,
    won,
    count: countText(p[side].games),
    share: `${won ? Math.round((p[side].wins / p[side].games) * 100) : lossPercent(p[side])}%`,
    shareLabel: won ? "sejre" : "nederlag",
  }));
}

export function ProfilTab({ user, showToast }) {
  const { updateProfile, user: authUser } = useAuth();
  // "Rediger profil" er en side for sig (ogsaa i historikken): tilbage foerer derhen, man kom fra.
  const editing = useLocation().state?.edit === true;
  const eloSyncKey = `${user.elo_rating}|${user.games_played}|${user.games_won}`;
  const { bundleLoading, profileFresh, ratedRows } = useProfileEloBundle(user.id, eloSyncKey);
  const pStats = profileFresh || user;
  const histStats = useMemo(() => statsFromEloHistoryRows(ratedRows, profileFresh), [ratedRows, profileFresh]);
  const elo = histStats?.elo ?? Math.round(Number(pStats.elo_rating) || 1000);
  const games = histStats?.games ?? (pStats.games_played || 0);
  const wins = histStats?.wins ?? (pStats.games_won || 0);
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

  const handlePickRegion = async (area) => {
    try {
      await updateProfile(buildRegionPatch(user, area));
      showToast('Gemt', 'success');
    } catch (e) {
      showToast(mapUserFacingError(e, 'Regionen kunne ikke gemmes. Prøv igen.'), 'error');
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
        showToast('Profilbillede gemt');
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
    if (!user?.id) {
      setLigaStats({ leagues: 0, matches: 0, wins: 0, losses: 0, draws: 0 });
      setLigaLoading(false);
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
  // Elo'en står i det mørke kort, og procenten står sidst.
  const americanoOverviewCards = [
    { label: "Turneringer", value: americanoPlayed },
    { label: "Runder i alt", value: americanoRounds },
    { label: "Runder vundet", value: americanoWins },
    { label: "Runder uafgjort", value: americanoDraws },
    { label: "Runder tabt", value: americanoLosses },
    { label: "Vundet", value: americanoRounds > 0 ? `${americanoWinPct}%` : "—" },
  ];
  const ligaOverviewCards = [
    { label: "Ligaer", value: ligaStats.leagues },
    { label: "Kampe", value: ligaStats.matches },
    { label: "Sejre", value: ligaStats.wins },
    { label: "Tab", value: ligaStats.losses },
    { label: "Uafgjort", value: ligaStats.draws },
    { label: "Vundet", value: ligaStats.matches > 0 ? `${ligaWinPct}%` : "—" },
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
  // Højdepunkterne findes kun for 2v2; for Americano stod overskriften alene uden indhold.
  const showPerformanceSection = is2v2Mode && !statsLoading;
  const relationsLoading = (isAmericanoMode && americanoRelationLoading)
    || (isLigaMode && ligaRelationLoading)
    || (is2v2Mode && partnerOpponentLoading);
  const relationCards = useMemo(() => {
    const runder = (n) => countLabel(n, "runde", "runder");
    const cards = (stats, count) => (stats ? [
      { title: RELATION_SECTION_LABELS.winMostWith, people: relationPeople(stats.bestPartners || stats.partners, "asPartner", true, (n) => `${count(n)} sammen`) },
      { title: RELATION_SECTION_LABELS.loseMostWith, people: relationPeople(stats.toughestPartners || stats.worstPartners, "asPartner", false, (n) => `${count(n)} sammen`) },
      { title: RELATION_SECTION_LABELS.winMostAgainst, people: relationPeople(stats.easiestOpponents || stats.bestOpponents, "asOpponent", true, (n) => `${count(n)} imod`) },
      { title: RELATION_SECTION_LABELS.loseMostAgainst, people: relationPeople(stats.hardestOpponents || stats.opponents, "asOpponent", false, (n) => `${count(n)} imod`) },
    ].filter((c) => c.people.length > 0) : []);
    if (isAmericanoMode) return cards(americanoRelationStats, runder);
    if (isLigaMode) return cards(ligaRelationStats, kampeCount);
    return cards(partnerOpponentStats, kampeCount);
  }, [isAmericanoMode, isLigaMode, americanoRelationStats, ligaRelationStats, partnerOpponentStats]);
  const bestMonth = useMemo(() => bestMonthFromHistory(ratedRows), [ratedRows]);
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

  if (editing) return <ProfileEditPage user={user} showToast={showToast} />;

  const tabLoading = statsLoading || (isLigaMode && ligaLoading);

  return (
    <div className="pm-stat">
      <ScreenHeader title="Min statistik" back />
      <EmailConfirmReminder user={authUser} />
      {!isValidProfileRegion(user.area) ? (
        <AnswerGroup ariaLabel="Din region mangler">
          <AnswerRow label="Region" empty="Vælg region" onClick={() => setRegionOpen(true)} />
        </AnswerGroup>
      ) : null}
      <ChoiceSheet
        open={regionOpen}
        title="Vælg region"
        options={APP_REGIONS.map((r) => ({ value: r, label: r }))}
        value=""
        onPick={handlePickRegion}
        onClose={() => setRegionOpen(false)}
      />

      <div data-tour="profile-main" className="pm-tour-scroll-anchor">
        <PillTabs
          tabs={PROFILE_OVERVIEW_TABS}
          value={overviewMode}
          onChange={setOverviewMode}
          ariaLabel="Statistik-type"
          size="sm"
          className="pm-pill-tabs--fill"
        />

        {/* Tallene vises først, når de er hentet, så de ikke blinker. */}
        {tabLoading ? <SkeletonRows label={`Henter dine tal for ${activeModeLabel}`} rows={3} low /> : null}

        {/* Turnerings-ELO som graf. 2v2-ELO'en og dens graf står på Profil, så den ikke står to steder
            (ejeren 16. dec. 2026). */}
        {!tabLoading && isAmericanoMode && (
          <section className="pm-prof-elo pm-stat-elo">
            <div className="pm-prof-elo-top">
              <span className="pm-prof-elo-label">{TOURNAMENT_ELO_LABEL}</span>
            </div>
            <span className="pm-prof-elo-num">{americanoElo}</span>
            <KeepRoom name="graf" ready={!americanoEloHistoryLoading} guess={170}>
              <EloGraph
                data={americanoEloHistoryRows}
                valueLabel={TOURNAMENT_ELO_GRAPH_LABEL}
                emptyText={TOURNAMENT_ELO_GRAPH_EMPTY}
                dark
              />
            </KeepRoom>
          </section>
        )}
        {!tabLoading && activeOverviewCards.length > 0 ? (
          <div className="pm-prof-tiles pm-stat-tiles">
            {activeOverviewCards.map((s) => (
              <div key={s.label}><b>{s.value}</b><span>{s.label}</span></div>
            ))}
          </div>
        ) : null}

        {showPerformanceSection ? (
          <div className="pm-stat-grid">
            {/* Din bedste stime er det nye her; stimen lige nu står også på Profil. */}
            <StatCard label="Flest sejre i træk" note={`Lige nu: ${twoV2CurrentStreak} i træk`}>
              <b>{twoV2BestStreak}</b>
            </StatCard>
            <StatCard label="Højeste ELO">
              <b>{peakElo || '—'}</b>
            </StatCard>
            <StatCard
              label="Bedste måned"
              note={bestMonth ? `${bestMonth.wins}/${bestMonth.games} sejre · ${bestMonth.change > 0 ? '+' : ''}${bestMonth.change} ELO` : ''}
            >
              {bestMonth ? <b className="is-text">{monthLabel(bestMonth.month)}</b> : <b>—</b>}
            </StatCard>
            <StatCard
              label="Seneste form"
              note={recentForm.length > 1 ? `Seneste ${recentForm.length} kampe` : recentForm.length === 1 ? 'Seneste kamp' : ''}
            >
              {recentForm.length > 0 ? (
                <div className="pm-stat-form">
                  {recentForm.map((r) => (
                    <i key={r.id || r.match_id} className={`is-${r.result === 'win' || r.result === 'loss' ? r.result : 'draw'}`} role="img" aria-label={FORM_WORD[r.result] || 'Uafgjort'}>
                      {FORM_LETTER[r.result] || 'U'}
                    </i>
                  ))}
                </div>
              ) : <b>—</b>}
            </StatCard>
          </div>
        ) : null}
      </div>

      {!profileBadgesLoading && (
        <ProfileBadgeGallery badges={profileBadges} modeLabel={activeModeLabel} />
      )}

      {!tabLoading && relationsLoading ? <SkeletonRows label="Henter makkere og modstandere" rows={2} low /> : null}
      {!tabLoading && !relationsLoading
        ? relationCards.map((c) => <RelationCard key={c.title} title={c.title} people={c.people} onOpen={setViewPlayer} />)
        : null}

      <RankedinButton rankedinId={user.rankedin_id} onOpen={() => setRankedinOpen(true)} />
      {rankedinOpen ? (
        <RankedinSheet rankedinId={user.rankedin_id} playerName="Din profil" onClose={() => setRankedinOpen(false)} />
      ) : null}
      {viewPlayer && <PlayerProfileModal player={viewPlayer} onClose={() => setViewPlayer(null)} showToast={showToast} />}
    </div>
  );
}
