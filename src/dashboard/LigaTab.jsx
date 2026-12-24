import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { isScreenLoaded, markScreenLoaded, useScreenState } from '../lib/screenCache';
import { mapUserFacingError, REFRESH_FAILED_TOAST } from '../lib/userFacingErrors';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { btn } from '../lib/platformTheme';
import { Plus, Check } from 'lucide-react';
import { ScopeSearchControls } from '../components/ScopeSearchControls';
import { TabbedFilterCard } from '../components/TabbedFilterCard';
import { PlayerProfileModal } from './PlayerProfileModal';
import { openPlayerChat } from '../lib/playerChat';
import { LigaDetailSheet } from './LigaDetailSheet';
import { LigaScheduleSheet } from './LigaScheduleSheet';
import { LigaTeamProfileSheet } from './LigaTeamProfileSheet';
import { LigaSelectedDetail } from './LigaSelectedDetail';
import { teamHasPlayer } from './LigaParts';
import { LigaOverview } from './LigaOverview';
import { KampeListHead, KampeListSkeleton } from '../components/kampe/KampeListParts';
import { KampeDetailState } from '../components/kampe/KampeDetailState';
import { ErrorState } from '../components/ScreenState';
import { LigaTilmeldScreen } from './LigaTilmeldScreen';
import { leagueRanking, leagueTeamRank } from '../lib/ligaSchedule';
import {
  completeLeague, reportLeagueMatch, resultSavedText, startLeague, startLeagueQuestion, undoLeagueStart, withdrawLeagueTeam,
} from '../lib/ligaRun';
import { countLabel } from '../lib/danishCount';
import { leagueRegionLabel } from '../lib/appRegions';
import { notifyLeagueFull } from '../lib/notifyKampeEntityFull';
import { fetchProfilesByIdMap } from '../lib/profileQueries';
import { fetchRowsInChunks } from '../lib/supabaseChunkFetch';
import { useLiveRefetch } from '../lib/useLiveRefetch';
import { sendMatchNoticePushes, sendPushNotificationsForUsers } from '../lib/notifications';
import { CreateLeagueForm } from './CreateLeagueForm';
import { CreatedLeagueReceipt } from './CreatedLeagueReceipt';
import { profileAreaMatchesKampeRegionFilter } from '../lib/kampeListFilterCore';
import { buildAdminChatPath } from '../lib/adminContactUtils';
import { shareLeague, shareResultToastMessage } from '../lib/shareUtils';
import { leaveForm, useGoBack } from '../lib/useCloseOnBack';
import {
  parseKampeDetailRoute,
  buildKampeLigaDetailPath,
  buildKampeLigaSchedulePath,
  buildKampeLigaTeamPath,
  buildKampeListPath,
  KAMPE_FORMAT_PADEL,
} from '../lib/kampeDetailRoutes';

/** Nogen kom først: holdet er allerede væk, eller ligaen er startet imens. */
const GONE_OR_STARTED = 'Holdet er allerede afmeldt, eller ligaen er lige gået i gang.';

function leagueIdsForListPaint(lgList, view, myTeamMap, focusId) {
  const ids = new Set();
  for (const l of lgList || []) {
    const st = String(l.status || '');
    if (st === view) ids.add(l.id);
    if (st === 'active') ids.add(l.id);
    if (myTeamMap?.[l.id]) ids.add(l.id);
  }
  if (focusId) ids.add(focusId);
  return [...ids];
}

function groupLeagueTeamRows(teamRows) {
  const tMap = {};
  const allMap = {};
  for (const t of teamRows || []) {
    if (!allMap[t.league_id]) allMap[t.league_id] = [];
    allMap[t.league_id].push(t);
    if (t.status !== 'ready') continue;
    if (!tMap[t.league_id]) tMap[t.league_id] = [];
    tMap[t.league_id].push(t);
  }
  return { tMap, allMap };
}

function groupLeagueMatchRows(matchRows) {
  const mMap = {};
  for (const m of matchRows || []) {
    if (!mMap[m.league_id]) mMap[m.league_id] = [];
    mMap[m.league_id].push(m);
  }
  return mMap;
}

function matchLeagueIdsForPaint(lgList, ids) {
  const byId = new Map((lgList || []).map((l) => [l.id, l]));
  return ids.filter((id) => {
    const st = String(byId.get(id)?.status || '');
    return st === 'active' || st === 'completed';
  });
}

export function LigaTab({
  user,
  showToast,
  createOpen: createOpenProp,
  onCreateOpenChange,
  embedInKampe = false,
  tabActive = true,
  scope: scopeProp,
  onScopeChange,
  searchQuery: searchQueryProp,
  onSearchQueryChange,
  listRegionFilter = '',
  onFilteredCountChange,
  listHead = undefined,
  onFilterReset = undefined,
}) {
  const isAdmin = user?.role === 'admin';
  const navigate = useNavigate();
  const location = useLocation();
  const embedDetailRoute = embedInKampe ? parseKampeDetailRoute(location.pathname) : null;
  const embedDetailLeagueId = embedDetailRoute?.kind === 'liga' ? embedDetailRoute.id : null
  const embedDetailLeagueIdRef = useRef(embedDetailLeagueId)
  embedDetailLeagueIdRef.current = embedDetailLeagueId;
  const embedLigaSub = embedDetailRoute?.kind === 'liga' ? embedDetailRoute.sub : null;
  const embedTeamId = embedLigaSub && typeof embedLigaSub === 'object' && embedLigaSub.team
    ? String(embedLigaSub.team)
    : null;
  const goBack = useGoBack();
  // Pilen: samme sted hen som telefonens tilbage. Åbnet direkte: listen, og Kampe husker selv,
  // om det var "Alle" eller Liga.
  const closeLigaDetail = useCallback(() => {
    goBack(buildKampeListPath(KAMPE_FORMAT_PADEL));
  }, [goBack]);
  /** Ligaen er slettet eller lukket: forlad siden. */
  const leaveLigaDetail = useCallback(() => {
    goBack(buildKampeListPath(KAMPE_FORMAT_PADEL), { leavePage: true });
  }, [goBack]);
  const openLigaDetail = useCallback((leagueId) => {
    navigate(buildKampeLigaDetailPath(leagueId));
  }, [navigate]);
  const openLigaSchedule = useCallback((leagueId) => {
    if (embedInKampe) navigate(buildKampeLigaSchedulePath(leagueId));
    else setScheduleLeagueId(leagueId);
  }, [embedInKampe, navigate]);
  const closeLigaSchedule = useCallback((leagueId) => {
    if (embedInKampe) goBack(buildKampeLigaDetailPath(leagueId));
    else setScheduleLeagueId(null);
  }, [embedInKampe, goBack]);
  const openLigaTeamProfile = useCallback((leagueId, team, { chat = false } = {}) => {
    if (embedInKampe) navigate(buildKampeLigaTeamPath(leagueId, team.id), chat ? { state: { holdChat: true } } : undefined);
    else {
      setProfileTeam(team);
      setProfileTeamLeagueId(leagueId);
    }
  }, [embedInKampe, navigate]);
  const closeLigaTeamProfile = useCallback((leagueId) => {
    if (embedInKampe) goBack(buildKampeLigaDetailPath(leagueId));
    else {
      setProfileTeam(null);
      setProfileTeamLeagueId(null);
    }
  }, [embedInKampe, goBack]);
  const openAdminChat = async () => {
    try {
      const path = await buildAdminChatPath(supabase, {
        excludeUserId: user?.id,
        onMissing: () => showToast('Ingen admin fundet.'),
      });
      if (path) navigate(path);
    } catch {
      showToast('Kunne ikke finde admin — prøv igen.');
    }
  };
  const ask = useConfirm();
  // Oversigten viser alle statusser paa én side; "view" styrer kun, hvilke hold der hentes foerst.
  const [view, setView] = useState('registration');
  const viewRef = useRef(view);
  viewRef.current = view;
  // Ligaerne huskes (screenCache), så siden står der med det samme, når man kommer tilbage.
  const cacheKey = `liga:${user?.id || ''}`;
  const hasListRef = useRef(isScreenLoaded(cacheKey));
  const [loadedLeagueIds, setLoadedLeagueIds] = useScreenState(`${cacheKey}:loaded-ids`, new Set());
  const loadedLeagueIdsRef = useRef(loadedLeagueIds);
  loadedLeagueIdsRef.current = loadedLeagueIds;
  const [rosterLoading, setRosterLoading] = useState(false);
  const [scopeLocal, setScopeLocal] = useState('alle');
  const [searchLocal, setSearchLocal] = useState('');
  const scope = scopeProp ?? scopeLocal;
  const search = searchQueryProp ?? searchLocal;
  const setScope = onScopeChange ?? setScopeLocal;
  const setSearch = onSearchQueryChange ?? setSearchLocal;
  const [viewPlayer, setViewPlayer] = useState(null);
  const [leagues, setLeagues] = useScreenState(`${cacheKey}:leagues`, []);
  const [teamsByLeague, setTeamsByLeague] = useScreenState(`${cacheKey}:teamsByLeague`, {});
  const [allTeamsByLeague, setAllTeamsByLeague] = useScreenState(`${cacheKey}:allTeamsByLeague`, {});
  const [matchesByLeague, setMatchesByLeague] = useScreenState(`${cacheKey}:matchesByLeague`, {});
  const [myTeamByLeague, setMyTeamByLeague] = useScreenState(`${cacheKey}:myTeamByLeague`, {});
  const [pendingInvites, setPendingInvites] = useScreenState(`${cacheKey}:pendingInvites`, []);
  const [loading, setLoading] = useState(() => !isScreenLoaded(cacheKey));
  const [loadError, setLoadError] = useState(false);
  const [detailFetchStatus, setDetailFetchStatus] = useState('idle');
  const [detailHydrateNonce, setDetailHydrateNonce] = useState(0);
  const [creatorAreasByUserId, setCreatorAreasByUserId] = useScreenState(`${cacheKey}:creatorAreasByUserId`, {});
  const [creatorProfilesByUserId, setCreatorProfilesByUserId] = useScreenState(`${cacheKey}:creatorProfilesByUserId`, {});
  const [busyId, setBusyId] = useState(null);

  // Create league form (admin) — controlled by parent if props provided
  const [createOpenLocal, setCreateOpenLocal] = useState(false);
  const createOpen = createOpenProp !== undefined ? createOpenProp : createOpenLocal;
  const setCreateOpen = onCreateOpenChange !== undefined ? onCreateOpenChange : setCreateOpenLocal;
  // Create team form
  const [teamFormLeagueId, setTeamFormLeagueId] = useState(null);
  const [teamName, setTeamName] = useState('');
  const [selectedPartner, setSelectedPartner] = useState(null);

  // Report result
  const [reportingMatch, setReportingMatch] = useState(null);
  const [selectedLeagueId, setSelectedLeagueId] = useState(null);
  const [scheduleLeagueId, setScheduleLeagueId] = useState(null);
  const [profileTeam, setProfileTeam] = useState(null);
  const [profileTeamLeagueId, setProfileTeamLeagueId] = useState(null);
  const [createdLeagueReceipt, setCreatedLeagueReceipt] = useState(null);

  // Hentes der to gange lige efter hinanden, må det ældste svar ikke lægge sig oven på det nyeste.
  const loadNoRef = useRef(0);
  const load = useCallback(async () => {
    if (!user?.id) return;
    const loadNo = ++loadNoRef.current;
    const isOld = () => loadNo !== loadNoRef.current;
    // Kun første gang vises "Indlæser…". Bagefter bliver siden stående, mens der hentes nyt.
    if (!hasListRef.current) setLoading(true);
    setRosterLoading(false);
    setLoadError(false);
    try {
      const [lgRes, teamsRes] = await Promise.all([
        supabase.from('leagues').select('*').order('created_at', { ascending: false }),
        supabase.from('league_teams').select('*').or(`player1_id.eq.${user.id},player2_id.eq.${user.id}`),
      ]);
      if (lgRes.error) throw lgRes.error;
      if (teamsRes.error) throw teamsRes.error;
      const lgList = [...(lgRes.data || [])];
      const focusId = embedDetailLeagueIdRef.current;
      if (focusId && !lgList.some((l) => String(l.id) === String(focusId))) {
        const { data: extra, error: extraErr } = await supabase
          .from('leagues')
          .select('*')
          .eq('id', focusId)
          .maybeSingle();
        if (extraErr) console.warn('liga focus league:', extraErr.message);
        else if (extra) lgList.unshift(extra);
      }
      if (isOld()) return;
      setLeagues(lgList);

      const creatorIds = [...new Set(lgList.map((l) => l.created_by).filter(Boolean))];
      if (creatorIds.length > 0) {
        const creatorProfiles = await fetchProfilesByIdMap(creatorIds.map(String));
        if (isOld()) return;
        setCreatorProfilesByUserId(creatorProfiles);
        const areaMap = {};
        for (const [id, profile] of Object.entries(creatorProfiles)) {
          areaMap[id] = String(profile?.area || '');
        }
        setCreatorAreasByUserId(areaMap);
      } else {
        setCreatorProfilesByUserId({});
        setCreatorAreasByUserId({});
      }

      const myTeams = teamsRes.data || [];
      // Er ligaen gået i gang, kan man ikke sige ja længere.
      const openIds = new Set(lgList.filter((l) => l.status === 'registration').map((l) => l.id));
      setPendingInvites(myTeams.filter((t) => t.player2_id === user.id && t.status === 'pending' && openIds.has(t.league_id)));
      const myTeamMap = {};
      for (const t of myTeams) {
        if (t.status === 'ready' || t.player1_id === user.id) myTeamMap[t.league_id] = t;
      }
      setMyTeamByLeague(myTeamMap);

      if (lgList.length === 0) {
        setTeamsByLeague({});
        setAllTeamsByLeague({});
        setMatchesByLeague({});
        hasListRef.current = true;
        markScreenLoaded(cacheKey);
        return;
      }

      const needed = leagueIdsForListPaint(lgList, viewRef.current, myTeamMap, focusId);
      const matchIds = matchLeagueIdsForPaint(lgList, needed);
      const [teamRows, matchRows] = await Promise.all([
        needed.length ? fetchRowsInChunks(supabase, 'league_teams', 'league_id', needed) : Promise.resolve([]),
        matchIds.length ? fetchRowsInChunks(supabase, 'league_matches', 'league_id', matchIds) : Promise.resolve([]),
      ]);
      if (isOld()) return;
      const { tMap, allMap } = groupLeagueTeamRows(teamRows);
      setTeamsByLeague(tMap);
      setAllTeamsByLeague(allMap);
      setMatchesByLeague(groupLeagueMatchRows(matchRows));
      setLoadedLeagueIds(new Set(needed));
      hasListRef.current = true;
      markScreenLoaded(cacheKey);
    } catch (e) {
      console.error(e);
      if (isOld()) return;
      if (hasListRef.current) showToast(REFRESH_FAILED_TOAST);
      else setLoadError(true);
    } finally {
      if (!isOld()) setLoading(false);
    }
  }, [
    user?.id, showToast, cacheKey, setLeagues, setCreatorProfilesByUserId, setCreatorAreasByUserId,
    setPendingInvites, setMyTeamByLeague, setTeamsByLeague, setAllTeamsByLeague, setMatchesByLeague, setLoadedLeagueIds,
  ]);

  useEffect(() => { load(); }, [load]);

  // Et resultat, et nyt hold eller næste runde dukker op af sig selv. Er en liga åben, lyttes der
  // kun efter kampe i den.
  useLiveRefetch({
    name: 'liga-liste',
    enabled: tabActive && Boolean(user?.id),
    tables: [
      { table: 'leagues' },
      { table: 'league_teams' },
      ...(embedDetailLeagueId ? [{ table: 'league_matches', filter: `league_id=eq.${embedDetailLeagueId}` }] : []),
    ],
    onChange: () => void load(),
  });

  useEffect(() => {
    if (loading || !user?.id) return undefined;
    const needed = leagueIdsForListPaint(leagues, view, myTeamByLeague, embedDetailLeagueId);
    const missing = needed.filter((id) => !loadedLeagueIdsRef.current.has(id));
    if (missing.length === 0) {
      setRosterLoading(false);
      return undefined;
    }

    let cancelled = false;
    setRosterLoading(true);
    void (async () => {
      try {
        const matchIds = matchLeagueIdsForPaint(leagues, missing);
        const [teamRows, matchRows] = await Promise.all([
          fetchRowsInChunks(supabase, 'league_teams', 'league_id', missing),
          matchIds.length ? fetchRowsInChunks(supabase, 'league_matches', 'league_id', matchIds) : Promise.resolve([]),
        ]);
        if (cancelled) return;
        const { tMap, allMap } = groupLeagueTeamRows(teamRows);
        const mMap = groupLeagueMatchRows(matchRows);
        setTeamsByLeague((prev) => ({ ...prev, ...tMap }));
        setAllTeamsByLeague((prev) => ({ ...prev, ...allMap }));
        setMatchesByLeague((prev) => ({ ...prev, ...mMap }));
        setLoadedLeagueIds((prev) => new Set([...prev, ...missing]));
      } catch (e) {
        console.warn('liga view roster:', e?.message || e);
      } finally {
        if (!cancelled) setRosterLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [view, leagues, loading, user?.id, myTeamByLeague, embedDetailLeagueId, setAllTeamsByLeague, setLoadedLeagueIds, setMatchesByLeague, setTeamsByLeague]);

  /* Hurtig fetch af én liga til detail-rute (chat/notifikation). */
  useEffect(() => {
    if (!embedInKampe || !tabActive || !embedDetailLeagueId || !user?.id) {
      setDetailFetchStatus('idle');
      return undefined;
    }

    let cancelled = false;
    setDetailFetchStatus('loading');

    const hydrateDetailLeague = async () => {
      try {
        const { data: league, error: lErr } = await supabase
          .from('leagues')
          .select('*')
          .eq('id', embedDetailLeagueId)
          .maybeSingle();
        if (cancelled) return;
        if (lErr) throw lErr;
        if (!league) {
          setDetailFetchStatus('missing');
          return;
        }

        setLeagues((prev) => {
          if (prev.some((l) => String(l.id) === String(league.id))) {
            return prev.map((l) => (String(l.id) === String(league.id) ? league : l));
          }
          return [league, ...prev];
        });

        const [teamsRes, matchRes] = await Promise.all([
          supabase.from('league_teams').select('*').eq('league_id', league.id),
          supabase.from('league_matches').select('*').eq('league_id', league.id),
        ]);
        if (cancelled) return;
        if (teamsRes.error) throw teamsRes.error;
        if (matchRes.error) throw matchRes.error;

        const allTeams = teamsRes.data || [];
        const readyTeams = allTeams.filter((t) => t.status === 'ready');
        setAllTeamsByLeague((prev) => ({ ...prev, [league.id]: allTeams }));
        setTeamsByLeague((prev) => ({ ...prev, [league.id]: readyTeams }));
        setMatchesByLeague((prev) => ({ ...prev, [league.id]: matchRes.data || [] }));
        setLoadedLeagueIds((prev) => new Set(prev).add(league.id));

        const myTeam = allTeams.find((t) => (
          (t.status === 'ready' || t.player1_id === user.id)
          && (t.player1_id === user.id || t.player2_id === user.id)
        ));
        if (myTeam) {
          setMyTeamByLeague((prev) => ({ ...prev, [league.id]: myTeam }));
        }

        if (league.created_by) {
          const creatorProfiles = await fetchProfilesByIdMap([String(league.created_by)]);
          if (cancelled) return;
          setCreatorProfilesByUserId((prev) => ({ ...prev, ...creatorProfiles }));
          const creator = creatorProfiles[String(league.created_by)];
          if (creator) {
            setCreatorAreasByUserId((prev) => ({
              ...prev,
              [String(league.created_by)]: String(creator.area || ''),
            }));
          }
        }

        if (!cancelled) setDetailFetchStatus('ready');
      } catch (e) {
        console.warn('liga detail hydrate:', e?.message || e);
        if (!cancelled) setDetailFetchStatus('error');
      }
    };

    void hydrateDetailLeague();
    return () => { cancelled = true; };
  }, [embedInKampe, tabActive, embedDetailLeagueId, detailHydrateNonce, user?.id, setAllTeamsByLeague, setCreatorAreasByUserId, setCreatorProfilesByUserId, setLeagues, setLoadedLeagueIds, setMatchesByLeague, setMyTeamByLeague, setTeamsByLeague]);

  const openProfile = (id, name, avatar) => setViewPlayer({ id, full_name: name, avatar });

  const maybeNotifyLeagueFull = async (leagueId) => {
    const league = leagues.find((l) => l.id === leagueId);
    if (!league?.max_teams || String(league.status || '').toLowerCase() !== 'registration') return;
    // Kun ready-hold tæller som "fuld og klar" — pending invitationer kan stadig afvises.
    const { count, error: cErr } = await supabase
      .from('league_teams')
      .select('*', { count: 'exact', head: true })
      .eq('league_id', leagueId)
      .eq('status', 'ready');
    if (cErr) {
      console.warn('maybeNotifyLeagueFull count:', cErr.message);
      return;
    }
    if ((count ?? 0) >= league.max_teams) {
      void notifyLeagueFull(league);
    }
  };

  const createTeam = async (leagueId) => {
    if (!teamName.trim()) { showToast('Angiv et holdnavn.'); return; }
    if (!selectedPartner) { showToast('Vælg en makker.'); return; }
    setBusyId(leagueId + '-team');
    try {
      const myElo = Math.round(Number(user.elo_rating) || 1000);
      const partnerElo = Math.round(Number(selectedPartner.elo_rating) || 1000);
      const { error } = await supabase.from('league_teams').insert({
        league_id: leagueId,
        name: teamName.trim(),
        player1_id: user.id,
        player2_id: selectedPartner.id,
        player1_name: user.full_name || user.name || 'Spiller',
        player2_name: selectedPartner.full_name || selectedPartner.name || 'Spiller',
        player1_avatar: user.avatar || '🎾',
        player2_avatar: selectedPartner.avatar || '🎾',
        elo_combined: myElo + partnerElo,
        status: 'pending',
      });
      if (error) throw error;
      const leagueName = leagues.find(l => l.id === leagueId)?.name || 'ligaen';
      const inviteTitle = 'Holdinvitation 🎾';
      const inviteBody = `${user.full_name || user.name || 'En spiller'} inviterer dig til holdet "${teamName.trim()}" i ${leagueName}`;
      await supabase.rpc('notify_league_invite', {
        p_user_id: selectedPartner.id,
        p_league_id: leagueId,
        p_title: inviteTitle,
        p_body: inviteBody,
      });
      void sendPushNotificationsForUsers(
        [selectedPartner.id],
        'team_invite',
        inviteTitle,
        inviteBody,
        null,
        { entityType: 'league', entityId: leagueId },
      );
      showToast('Hold tilmeldt — invitation sendt til ' + (selectedPartner.full_name || selectedPartner.name) + '!');
      setTeamFormLeagueId(null);
      setTeamName('');
      setSelectedPartner(null);
      await load();
    } catch (e) {
      showToast(mapUserFacingError(e), 'error');
      void load();
    } finally { setBusyId(null); }
  };

  const acceptInvite = async (team) => {
    setBusyId(team.id + '-accept');
    try {
      const { data: rows, error } = await supabase.from('league_teams').update({ status: 'ready' }).eq('id', team.id).select('id');
      if (error) throw error;
      if (!rows?.length) throw new Error('Holdet er ikke længere tilmeldt ligaen.');
      // Først nu tæller holdet som klar, så det er her, ligaen kan blive fuld.
      void maybeNotifyLeagueFull(team.league_id);
      const acceptTitle = 'Invitation accepteret! 🎾';
      const acceptBody = `${user.full_name || user.name || 'Din makker'} har accepteret invitationen til holdet "${team.name}".`;
      void supabase.rpc('notify_league_invite_accepted', {
        p_team_id: team.id,
        p_title: acceptTitle,
        p_body: acceptBody,
      }).then(({ error: nErr }) => {
        if (nErr) console.warn('notify_league_invite_accepted:', nErr.message || nErr);
      });
      if (team.player1_id && team.league_id) {
        void sendPushNotificationsForUsers(
          [team.player1_id],
          'team_invite_accepted',
          acceptTitle,
          acceptBody,
          null,
          { entityType: 'league', entityId: team.league_id },
        );
      }
      showToast('Du har accepteret invitationen! 🎾');
      await load();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); void load(); }
    finally { setBusyId(null); }
  };

  const declineInvite = async (team) => {
    const ok = await ask({
      message: `Afvis invitation til holdet "${team.name}"?`,
      confirmLabel: 'Ja, afvis',
      danger: true,
    });
    if (!ok) return;
    setBusyId(team.id + '-decline');
    try {
      const declineTitle = 'Invitation afvist';
      const declineBody = `${user.full_name || user.name || 'Din makker'} har afvist invitationen til holdet "${team.name}".`;
      await supabase.rpc('notify_league_invite_declined', {
        p_team_id: team.id,
        p_title: declineTitle,
        p_body: declineBody,
      });
      if (team.player1_id && team.league_id) {
        void sendPushNotificationsForUsers(
          [team.player1_id],
          'team_invite_declined',
          declineTitle,
          declineBody,
          null,
          { entityType: 'league', entityId: team.league_id },
        );
      }
      const { error } = await supabase.from('league_teams').delete().eq('id', team.id);
      if (error) throw error;
      showToast('Invitation afvist.', 'success');
      await load();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const leaveLeague = async (leagueId) => {
    const myTeam = myTeamByLeague[leagueId];
    if (!myTeam) return;
    const league = leagues.find((l) => l.id === leagueId);
    if (String(league?.status || '').toLowerCase() !== 'registration') {
      showToast('Du kan kun afmelde holdet mens ligaen er åben for tilmelding.');
      return;
    }
    const ok = await ask({
      message: 'Afmeld dit hold fra ligaen?',
      confirmLabel: 'Ja, afmeld',
      danger: true,
    });
    if (!ok) return;
    setBusyId(leagueId + '-leave');
    try {
      const { data: rows, error } = await supabase.from('league_teams').delete().eq('id', myTeam.id).select('id');
      if (error) throw error;
      showToast(rows?.length ? 'Hold afmeldt.' : GONE_OR_STARTED);
      await load();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const kickTeam = async (team) => {
    const league = leagues.find((l) => l.id === team.league_id)
      || (selectedLeague?.id === team.league_id ? selectedLeague : null);
    if (String(league?.status || '').toLowerCase() !== 'registration') {
      showToast('Hold kan kun fjernes mens ligaen er åben for tilmelding.');
      return;
    }
    const ok = await ask({
      message: `Smid "${team.name}" ud af ligaen?`,
      confirmLabel: 'Ja, smid ud',
      danger: true,
    });
    if (!ok) return;
    setBusyId(team.id + '-kick');
    try {
      const { data: rows, error } = await supabase.from('league_teams').delete().eq('id', team.id).select('id');
      if (error) throw error;
      showToast(rows?.length ? 'Hold fjernet fra ligaen.' : GONE_OR_STARTED);
      await load();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const shareThisLeague = async (league, teamCount) => {
    const result = await shareLeague({ league, teamCount });
    const msg = shareResultToastMessage(result);
    if (msg) showToast(msg);
  };

  /** Databasen gør arbejdet og skriver beskederne. Her sendes de til telefonerne, og siden hentes igen. */
  const runLeagueStep = async (busyKey, request, doneText) => {
    setBusyId(busyKey);
    try {
      const done = await request();
      void sendMatchNoticePushes(done.notices);
      showToast(doneText(done), 'success');
      await load();
      return true;
    } catch (e) {
      showToast(e?.message || 'Noget gik galt. Prøv igen.', 'error');
      // En anden kom først, eller planen er lagt om: vis, hvordan det ser ud nu.
      if (e?.code && e.code !== 'net') await load();
      return !e?.code || e.code === 'net' ? false : null;
    } finally { setBusyId(null); }
  };

  /** Resultatet tæller med det samme, så der spørges én gang til. Uden score får holdet sejren uden kamp. */
  const reportResult = async (match, winner, score, { correct = false } = {}) => {
    const ok = await ask({
      message: score ? `${winner.name} vandt ${score}. Er det rigtigt?` : `${winner.name} får sejren, uden at kampen bliver spillet. Er det rigtigt?`,
      confirmLabel: 'Ja, gem',
      cancelLabel: 'Ret',
    });
    if (!ok) return;
    const done = await runLeagueStep(
      match.id,
      () => reportLeagueMatch(supabase, { matchId: match.id, winnerId: winner.id, score, correct }),
      (saved) => (correct ? 'Resultatet er rettet.' : resultSavedText(match.round_number, saved)),
    );
    // Er nettet væk, bliver vinduet stående med det, man har tastet.
    if (done !== false) setReportingMatch(null);
  };

  const createLeague = async (row) => {
    setBusyId('create');
    try {
      const { data: created, error } = await supabase.from('leagues').insert(row).select('id').single();
      if (error) throw error;
      await setCreateOpen(false, { created: true });
      setCreatedLeagueReceipt({ ...row, id: created.id, status: 'registration' });
      await load();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const askStartLeague = async (league) => {
    const teams = teamsByLeague[league.id] || [];
    if (teams.length < 2) { showToast('Der skal være mindst 2 hold, hvor begge har sagt ja.'); return; }
    const ok = await ask({
      message: startLeagueQuestion(league, allTeamsByLeague[league.id] || teams),
      confirmLabel: 'Ja, start',
    });
    if (!ok) return;
    await runLeagueStep(
      league.id + '-start',
      () => startLeague(supabase, league.id, teams.length),
      ({ rounds }) => `Ligaen er startet. Der er ${countLabel(rounds, 'runde', 'runder')}.`,
    );
  };

  const askUndoStart = async (league) => {
    const ok = await ask({
      message: `Fortryd starten af "${league.name}"? Kampene bliver slettet, og der åbnes for tilmelding igen.`,
      confirmLabel: 'Ja, fortryd',
      danger: true,
    });
    if (!ok) return;
    await runLeagueStep(league.id + '-undo', () => undoLeagueStart(supabase, league.id), () => 'Ligaen er åben for tilmelding igen.');
  };

  const askCompleteLeague = async (league) => {
    const missing = (matchesByLeague[league.id] || []).filter((m) => m.status === 'pending').length;
    const ok = await ask({
      message: `Afslut "${league.name}" nu? ${missing > 0
        ? `${countLabel(missing, 'kamp', 'kampe')} mangler et resultat og bliver ikke spillet. ` : ''}Stillingen bliver stående, som den er.`,
      confirmLabel: 'Ja, afslut',
      danger: true,
    });
    if (!ok) return;
    await runLeagueStep(league.id + '-complete', () => completeLeague(supabase, league.id), () => 'Ligaen er afsluttet.');
  };

  /** Et hold trækker sig, mens ligaen er i gang: spillede kampe bliver stående, resten går til modstanderne. */
  const askWithdrawTeam = async (league, team, mine) => {
    const ok = await ask({
      message: `${mine ? `Træk ${team.name} fra` : `Tag ${team.name} ud af`} "${league.name}"? De kampe, ${mine ? 'I' : 'holdet'} mangler, tæller som sejre til de andre hold. Det kan ikke fortrydes.`,
      confirmLabel: mine ? 'Ja, træk holdet' : 'Ja, tag holdet ud',
      danger: true,
    });
    if (!ok) return;
    await runLeagueStep(
      league.id + '-withdraw',
      () => withdrawLeagueTeam(supabase, team.id),
      () => (mine ? 'I har trukket jer fra ligaen.' : `${team.name} er taget ud af ligaen.`),
    );
  };

  /** Slet liga: opretteren under tilmelding, admin altid. Holdene får besked først. */
  const deleteLeague = async (league) => {
    const teamCount = (allTeamsByLeague[league.id] || teamsByLeague[league.id] || []).length;
    const ok = await ask({
      message: teamCount > 0
        ? `Slet "${league.name}"? ${teamCount} hold er tilmeldt og får besked om, at ligaen er aflyst. Det kan ikke fortrydes.`
        : `Slet "${league.name}"? Det kan ikke fortrydes.`,
      confirmLabel: 'Ja, slet liga',
      danger: true,
    });
    if (!ok) return;
    setBusyId(league.id + '-delete');
    try {
      const { data: teamRows } = await supabase
        .from('league_teams')
        .select('player1_id, player2_id')
        .eq('league_id', league.id);
      const playerIds = (teamRows || []).flatMap((t) => [t.player1_id, t.player2_id]);
      const { notifyLeagueCancelled } = await import('../lib/notifyKampeEntityRoster');
      await notifyLeagueCancelled(league, user.id, playerIds);
      const { error } = await supabase.from('leagues').delete().eq('id', league.id);
      if (error) throw error;
      closeDetailSheet({ deleted: true });
      showToast('Ligaen er slettet.');
      await load();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const closeDetailSheet = ({ deleted = false } = {}) => {
    const openId = embedInKampe ? embedDetailLeagueId : selectedLeagueId;
    if (teamFormLeagueId === openId) {
      setTeamFormLeagueId(null);
      setTeamName('');
      setSelectedPartner(null);
    }
    if (embedInKampe) (deleted ? leaveLigaDetail : closeLigaDetail)();
    else setSelectedLeagueId(null);
  };

  useEffect(() => {
    const lid = embedDetailLeagueId;
    if (!lid || !tabActive || !embedInKampe) return;
    if (detailFetchStatus === 'loading' || detailFetchStatus === 'error') return;
    if (loading && detailFetchStatus !== 'ready' && detailFetchStatus !== 'missing') return;
    const league = leagues.find((l) => String(l.id) === String(lid));
    if (!league) {
      if (detailFetchStatus === 'idle') return; // hentningen er lige ved at starte
      if (detailFetchStatus !== 'missing') setDetailFetchStatus('missing');
      return;
    }
    if (detailFetchStatus !== 'ready') setDetailFetchStatus('ready');
    if (embedTeamId) {
      const teams = allTeamsByLeague[lid] || [];
      if (teams.length === 0 && (loading || detailFetchStatus === 'loading')) return;
      if (!teams.some((t) => String(t.id) === embedTeamId)) {
        navigate(buildKampeLigaDetailPath(lid), { replace: true });
        return;
      }
    }
    const st = String(league.status || '').toLowerCase();
    if (st === 'registration' || st === 'active' || st === 'completed') {
      setView(st);
    }
  }, [embedDetailLeagueId, embedTeamId, tabActive, embedInKampe, loading, leagues, allTeamsByLeague, navigate, detailFetchStatus]);

  const leagueRegion = useCallback(
    (league) => leagueRegionLabel(league, creatorAreasByUserId[String(league?.created_by)]),
    [creatorAreasByUserId],
  );

  const leaguesMatchingListFilters = useMemo(() => leagues.filter((l) => {
    if (scope === 'mine' && !myTeamByLeague[l.id] && l.created_by !== user.id) return false;
    if (listRegionFilter && !profileAreaMatchesKampeRegionFilter(leagueRegion(l), listRegionFilter)) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!l.name?.toLowerCase().includes(q) && !l.description?.toLowerCase().includes(q)) return false;
    }
    return true;
  }), [leagues, scope, myTeamByLeague, user?.id, listRegionFilter, leagueRegion, search]);

  // Liga-oversigten (H): alle ligaer paa én side, delt efter status.
  const overviewData = useMemo(() => {
    const out = { open: [], active: [], completed: [] };
    for (const league of leaguesMatchingListFilters) {
      const teams = teamsByLeague[league.id] || [];
      const regTeams = allTeamsByLeague[league.id] || [];
      const myTeam = myTeamByLeague[league.id];
      const regionLabel = leagueRegion(league);
      const maxTeams = Number(league.max_teams) || null;
      if (league.status === 'registration') {
        out.open.push({ league, regionLabel, regCount: regTeams.length, maxTeams, joined: !!myTeam });
      } else if (league.status === 'active') {
        const matches = matchesByLeague[league.id] || [];
        const myRank = myTeam ? leagueTeamRank(league, leagueRanking(league, teams, matches), myTeam.id) : null;
        out.active.push({ league, regionLabel, teamCount: teams.length, totalRounds: league.total_rounds, myTeamRank: myRank?.rank ?? null });
      } else if (league.status === 'completed') {
        out.completed.push({ league, regionLabel });
      }
    }
    return out;
  }, [leaguesMatchingListFilters, teamsByLeague, allTeamsByLeague, myTeamByLeague, leagueRegion, matchesByLeague]);

  useEffect(() => {
    onFilteredCountChange?.(overviewData.open.length + overviewData.active.length);
  }, [overviewData.open.length, overviewData.active.length, onFilteredCountChange]);
  const leagueScopeTabs = [
    { id: 'alle', label: 'Alle ligaer' },
    { id: 'mine', label: 'Mine ligaer' },
  ];
  const leagueTopTabs = [{ id: 'liga', label: 'Liga' }];

  const activeLeagueId = embedInKampe ? embedDetailLeagueId : selectedLeagueId;
  const selectedLeague = useMemo(
    () => (activeLeagueId ? leagues.find((l) => l.id === activeLeagueId) : null),
    [activeLeagueId, leagues],
  );
  const scheduleLeagueIdEffective = embedInKampe && embedLigaSub === 'schedule'
    ? embedDetailLeagueId
    : scheduleLeagueId;
  const scheduleLeague = useMemo(
    () => (scheduleLeagueIdEffective ? leagues.find((l) => l.id === scheduleLeagueIdEffective) : null),
    [scheduleLeagueIdEffective, leagues],
  );
  const routeProfileTeam = embedTeamId && selectedLeague
    ? (allTeamsByLeague[selectedLeague.id] || []).find((t) => String(t.id) === embedTeamId)
    : null;
  const activeProfileTeam = routeProfileTeam || profileTeam;
  const showTeamProfile = embedInKampe ? !!routeProfileTeam : !!profileTeam;
  const activeProfileLeagueId = profileTeamLeagueId || embedDetailLeagueId;


  /** "Sig ja" til en holdinvitation: på listen og på ligaens egen side, hvor beskeden fører hen. */
  const inviteCard = (invite) => {
    const league = leagues.find((l) => l.id === invite.league_id);
    const busy = busyId === invite.id + '-accept' || busyId === invite.id + '-decline';
    return (
      <section key={invite.id} className="pm-lh-invite" aria-label={`Holdinvitation: ${invite.name}`}>
        <span className="pm-lh-invite-eyebrow">Holdinvitation</span>
        <h3>{invite.name}</h3>
        <p>{invite.player1_name} vil have dig med i {league?.name || 'en liga'}.</p>
        <div className="pm-lh-invite-actions">
          <button type="button" className="pm-lh-invite-yes" onClick={() => acceptInvite(invite)} disabled={busy}>
            {busyId === invite.id + '-accept' ? 'Siger ja…' : <><Check size={16} strokeWidth={3} aria-hidden /> Sig ja</>}
          </button>
          <button type="button" className="pm-lh-invite-no" onClick={() => declineInvite(invite)} disabled={busy}>
            Nej tak
          </button>
        </div>
      </section>
    );
  };

  return (
    <div>
      {viewPlayer && (
        <PlayerProfileModal
          player={viewPlayer}
          onClose={() => setViewPlayer(null)}
          onMessage={() => openPlayerChat(navigate, viewPlayer)}
        />
      )}

      {!embedInKampe && (
        <TabbedFilterCard
          tabs={leagueTopTabs}
          value="liga"
          onTabChange={() => {}}
          tabAriaLabel="Liga format"
          action={isAdmin ? (
            <button type="button" onClick={() => setCreateOpen((v) => !v)} style={btn(true)}>
              {createOpen ? 'Annullér' : <><Plus size={15} /> Opret liga</>}
            </button>
          ) : null}
          bottom={(
            <ScopeSearchControls
              tabs={leagueScopeTabs}
              value={scope}
              onTabChange={(nextScope) => {
                setScope(nextScope);
                setSearch('');
              }}
              searchValue={search}
              onSearchChange={setSearch}
              searchPlaceholder="Søg liga..."
              tabAriaLabel="Liga scope"
              className="pm-kampe-controls-bottom"
              tabsClassName="pm-kampe-segment"
              searchWrapClassName="pm-kampe-search-wrap"
              searchInputClassName="pm-kampe-search-input"
              searchIconClassName="pm-kampe-search-icon"
            />
          )}
          cardStyle={{ marginBottom: '12px' }}
        />
      )}

      {isAdmin && createOpen ? (
        <CreateLeagueForm user={user} creating={busyId === 'create'} onCreate={(row) => void createLeague(row)} />
      ) : !embedDetailLeagueId ? (
        <>
      {/* Ventende invitationer */}
      {pendingInvites.length > 0 && (
        <div className="pm-lh-invites">
          {pendingInvites.map(inviteCard)}
        </div>
      )}

      {loading || rosterLoading ? (
        <>
          <KampeListHead title="Åbne ligaer" {...listHead} />
          <KampeListSkeleton label="Henter ligaer" />
        </>
      ) : loadError ? (
        <ErrorState title="Kunne ikke hente ligaerne" onRetry={() => void load()} />
      ) : (
        <LigaOverview
          open={overviewData.open}
          active={overviewData.active}
          completed={overviewData.completed}
          isAdmin={isAdmin}
          listHead={listHead}
          onFilterReset={onFilterReset}
          filterHides={(listHead?.filterCount ?? 0) > 0 && leagues.some((l) => l.status === 'registration')}
          onCreate={() => setCreateOpen(true)}
          onSignUp={(id) => setTeamFormLeagueId(id)}
          onOpen={(id) => (embedInKampe ? openLigaDetail(id) : setSelectedLeagueId(id))}
          onContact={openAdminChat}
        />
      )}
        </>
      ) : null}

      {embedDetailLeagueId && !selectedLeague ? (
        <KampeDetailState
          title="Liga"
          status={detailFetchStatus}
          onBack={closeLigaDetail}
          onRetry={() => setDetailHydrateNonce((n) => n + 1)}
          missing={{ title: 'Ligaen blev ikke fundet', copy: 'Den kan være slettet, eller du har ikke adgang til den længere.' }}
          errorTitle="Kunne ikke hente ligaen"
        />
      ) : null}

      {selectedLeague && !(embedInKampe && embedLigaSub) && (() => {
        const teams = teamsByLeague[selectedLeague.id] || [];
        const regTeams = allTeamsByLeague[selectedLeague.id] || [];
        const matches = matchesByLeague[selectedLeague.id] || [];
        const myTeam = myTeamByLeague[selectedLeague.id];
        const invite = pendingInvites.find((t) => t.league_id === selectedLeague.id);
        const isCreator = selectedLeague.created_by === user.id;
        const busy = busyId === selectedLeague.id || (typeof busyId === 'string' && busyId.startsWith(selectedLeague.id + '-'));
        const creatorProfile = creatorProfilesByUserId[String(selectedLeague.created_by)];
        // Pladser reserveres af ready + pending (indtil invitation afvises).
        // "Liga fuld"-notifikation bruger kun ready-hold (se maybeNotifyLeagueFull).
        const shownTeams = selectedLeague.status === 'registration' ? regTeams : teams;

        return (
          <LigaDetailSheet
            onClose={() => closeDetailSheet()}
            league={selectedLeague}
            regionLabel={leagueRegion(selectedLeague)}
            teams={shownTeams}
            matches={matches}
            myTeam={myTeam}
          >
            <LigaSelectedDetail
              key={selectedLeague.id}
              league={selectedLeague}
              user={user}
              teams={teams}
              regTeams={regTeams}
              matches={matches}
              myTeam={myTeam}
              invite={invite ? inviteCard(invite) : null}
              standings={leagueRanking(selectedLeague, teams, matches)}
              creatorLabel={String(creatorProfile?.full_name || creatorProfile?.name || '').trim()}
              creatorInTeams={shownTeams.some((t) => teamHasPlayer(t, selectedLeague.created_by))}
              busyId={busyId}
              busy={busy}
              isAdmin={isAdmin}
              isCreator={isCreator}
              canManageTeams={isAdmin || isCreator}
              onSignUp={() => setTeamFormLeagueId(selectedLeague.id)}
              onShare={() => void shareThisLeague(selectedLeague, regTeams.length)}
              onSchedule={() => openLigaSchedule(selectedLeague.id)}
              onLeaveLeague={() => leaveLeague(selectedLeague.id)}
              onKickTeam={kickTeam}
              onTeamProfile={(t, opts) => openLigaTeamProfile(selectedLeague.id, t, opts)}
              onStartLeague={() => askStartLeague(selectedLeague)}
              onUndoStart={() => askUndoStart(selectedLeague)}
              onCompleteLeague={() => askCompleteLeague(selectedLeague)}
              onWithdraw={() => askWithdrawTeam(selectedLeague, myTeam, true)}
              onDeleteLeague={isAdmin || (isCreator && selectedLeague.status === 'registration') ? () => deleteLeague(selectedLeague) : undefined}
              reportingMatch={reportingMatch}
              setReportingMatch={setReportingMatch}
              onReportResult={reportResult}
            />
          </LigaDetailSheet>
        );
      })()}

      {teamFormLeagueId && leagues.find((l) => l.id === teamFormLeagueId) ? (
        <LigaTilmeldScreen
          league={leagues.find((l) => l.id === teamFormLeagueId)}
          user={user}
          teamName={teamName}
          setTeamName={setTeamName}
          selectedPartner={selectedPartner}
          setSelectedPartner={setSelectedPartner}
          busy={busyId === teamFormLeagueId + '-team'}
          onSubmit={() => createTeam(teamFormLeagueId)}
          onCancel={() => { setTeamFormLeagueId(null); setTeamName(''); setSelectedPartner(null); }}
        />
      ) : null}

      {scheduleLeague ? (
        <LigaScheduleSheet
          onClose={() => closeLigaSchedule(scheduleLeague.id)}
          league={scheduleLeague}
          teams={teamsByLeague[scheduleLeague.id] || []}
          matches={matchesByLeague[scheduleLeague.id] || []}
          myTeam={myTeamByLeague[scheduleLeague.id]}
        />
      ) : null}

      {showTeamProfile && activeProfileTeam ? (
        <LigaTeamProfileSheet
          key={activeProfileTeam.id}
          onClose={() => closeLigaTeamProfile(activeProfileLeagueId)}
          team={activeProfileTeam}
          league={leagues.find((l) => l.id === activeProfileLeagueId) || null}
          teams={teamsByLeague[activeProfileLeagueId] || []}
          matches={matchesByLeague[activeProfileLeagueId] || []}
          onPlayerClick={openProfile}
          onOpenInMessages={(teamId) => navigate(`/dashboard/beskeder?hold=${teamId}`)}
          userId={user.id}
          userName={user.full_name || user.name || 'Spiller'}
          userAvatar={user.avatar}
          canWriteTeamChat={isAdmin || Boolean(myTeamByLeague[activeProfileLeagueId])}
          onWithdraw={isAdmin ? (league) => askWithdrawTeam(league, activeProfileTeam, false) : null}
          busy={typeof busyId === 'string' && busyId.endsWith('-withdraw')}
          showToast={showToast}
        />
      ) : null}

      {createdLeagueReceipt ? (
        <CreatedLeagueReceipt
          league={createdLeagueReceipt}
          showToast={showToast}
          onShare={(league) => void shareThisLeague(league, 0)}
          onOpen={(id) => {
            setCreatedLeagueReceipt(null);
            leaveForm(() => (embedInKampe ? openLigaDetail(id) : setSelectedLeagueId(id)));
          }}
          onClose={() => setCreatedLeagueReceipt(null)}
        />
      ) : null}
    </div>
  );
}
