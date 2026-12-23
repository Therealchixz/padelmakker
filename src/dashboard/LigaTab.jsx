import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { isScreenLoaded, markScreenLoaded, useScreenState } from '../lib/screenCache';
import { mapUserFacingError, REFRESH_FAILED_TOAST } from '../lib/userFacingErrors';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { theme, btn, font } from '../lib/platformTheme';
import { Plus, Check, Copy, ArrowRight } from 'lucide-react';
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
import { assignDivisionsByElo } from '../lib/ligaStandings';
import {
  buildInitialLeagueMatches,
  buildNextLeagueRound,
  divisionGroupsFromTeams,
  leagueRanking,
  leagueTeamRank,
  resolveLigaMatchSystem,
} from '../lib/ligaSchedule';
import { leagueRegionLabel } from '../lib/appRegions';
import { ligaMatchSystemLabel } from '../lib/ligaDisplayUtils';
import { notifyLeagueFull } from '../lib/notifyKampeEntityFull';
import { fetchProfilesByIdMap } from '../lib/profileQueries';
import { fetchRowsInChunks } from '../lib/supabaseChunkFetch';
import { notifyLeagueStarted } from '../lib/notifyKampeEntityStarted';
import { sendPushNotificationsForUsers } from '../lib/notifications';
import { CreateLeagueForm } from './CreateLeagueForm';
import { formatMatchDateDa } from '../lib/matchDisplayUtils';
import { profileAreaMatchesKampeRegionFilter } from '../lib/kampeListFilterCore';
import { buildAdminChatPath } from '../lib/adminContactUtils';
import { shareLeague, shareResultToastMessage } from '../lib/shareUtils';
import { useCloseOnBack, useGoBack } from '../lib/useCloseOnBack';
import {
  parseKampeDetailRoute,
  buildKampeLigaDetailPath,
  buildKampeLigaSchedulePath,
  buildKampeLigaTeamPath,
  buildKampeListPath,
  KAMPE_FORMAT_PADEL,
} from '../lib/kampeDetailRoutes';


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
  embedDetailLeagueIdRef.current = embedDetailLeagueId;;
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
  const openLigaTeamProfile = useCallback((leagueId, team) => {
    if (embedInKampe) navigate(buildKampeLigaTeamPath(leagueId, team.id));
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
  useCloseOnBack(Boolean(createdLeagueReceipt), () => setCreatedLeagueReceipt(null));
  const [ligaReceiptUrlCopied, setLigaReceiptUrlCopied] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id) return;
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
      setLeagues(lgList);

      const creatorIds = [...new Set(lgList.map((l) => l.created_by).filter(Boolean))];
      if (creatorIds.length > 0) {
        const creatorProfiles = await fetchProfilesByIdMap(creatorIds.map(String));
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
      setPendingInvites(myTeams.filter(t => t.player2_id === user.id && t.status === 'pending'));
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
      const { tMap, allMap } = groupLeagueTeamRows(teamRows);
      setTeamsByLeague(tMap);
      setAllTeamsByLeague(allMap);
      setMatchesByLeague(groupLeagueMatchRows(matchRows));
      setLoadedLeagueIds(new Set(needed));
      hasListRef.current = true;
      markScreenLoaded(cacheKey);
    } catch (e) {
      console.error(e);
      if (hasListRef.current) showToast(REFRESH_FAILED_TOAST);
      else setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [
    user?.id, showToast, cacheKey, setLeagues, setCreatorProfilesByUserId, setCreatorAreasByUserId,
    setPendingInvites, setMyTeamByLeague, setTeamsByLeague, setAllTeamsByLeague, setMatchesByLeague, setLoadedLeagueIds,
  ]);

  useEffect(() => { load(); }, [load]);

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
      showToast(e.message.includes('unique') ? 'En af spillerne er allerede tilmeldt denne liga.' : mapUserFacingError(e));
    } finally { setBusyId(null); }
  };

  const acceptInvite = async (team) => {
    setBusyId(team.id + '-accept');
    try {
      const { error } = await supabase.from('league_teams').update({ status: 'ready' }).eq('id', team.id);
      if (error) throw error;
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
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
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
      const { error } = await supabase.from('league_teams').delete().eq('id', myTeam.id);
      if (error) throw error;
      showToast('Hold afmeldt.');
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
      const { error } = await supabase.from('league_teams').delete().eq('id', team.id);
      if (error) throw error;
      showToast('Hold fjernet fra ligaen.');
      await load();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const shareThisLeague = async (league, teamCount) => {
    const result = await shareLeague({ league, teamCount });
    const msg = shareResultToastMessage(result);
    if (msg) showToast(msg);
  };

  /** Resultatet tæller med det samme og kan kun rettes af admin, så der spørges én gang til. */
  const reportResult = async (match, winner, score) => {
    const ok = await ask({
      message: `${winner.name} vandt ${score}. Resultatet kan ikke ændres bagefter. Er det rigtigt?`,
      confirmLabel: 'Ja, gem',
      cancelLabel: 'Ret',
    });
    if (!ok) return;
    setBusyId(match.id);
    try {
      const { error } = await supabase.from('league_matches').update({
        winner_id: winner.id,
        score_text: score || null,
        status: 'reported',
        reported_by: user.id,
      }).eq('id', match.id);
      if (error) throw error;
      showToast('Resultatet er gemt.', 'success');
      setReportingMatch(null);
      await load();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const createLeague = async (row) => {
    setBusyId('create');
    try {
      const { data: created, error } = await supabase.from('leagues').insert(row).select('id').single();
      if (error) throw error;
      await setCreateOpen(false, { created: true });
      setCreatedLeagueReceipt({ ...row, id: created.id });
      await load();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const startLeague = async (league) => {
    const teams = teamsByLeague[league.id] || [];
    if (teams.length < 2) { showToast('Mindst 2 hold kræves for at starte.'); return; }
    const system = resolveLigaMatchSystem(league);
    const systemLabel = ligaMatchSystemLabel(system);
    const ok = await ask({
      message: system === 'round_robin'
        ? `Start "${league.name}" (${systemLabel}) og generér hele kampprogrammet?`
        : `Start "${league.name}" (${systemLabel}) og generér runde 1?`,
      confirmLabel: 'Ja, start',
    });
    if (!ok) return;
    setBusyId(league.id + '-start');
    try {
      const numDiv = Math.min(Number(league.num_divisions) || 1, teams.length);
      let teamsWithDiv = teams.map(t => ({ ...t, division: Number(t.division) || 1 }));
      if (numDiv > 1) {
        const divMap = assignDivisionsByElo(teams, numDiv);
        teamsWithDiv = teams.map(t => ({ ...t, division: divMap.get(t.id) || 1 }));
        await Promise.all([...divMap].map(([teamId, d]) =>
          supabase.from('league_teams').update({ division: d }).eq('id', teamId)));
      }
      const groups = divisionGroupsFromTeams(teamsWithDiv, numDiv);
      const { rows, totalRounds } = buildInitialLeagueMatches({
        league,
        teamsByDivision: groups,
      });
      if (!rows.length) {
        showToast('Kunne ikke generere kampe — tjek at hver division har mindst 2 hold.');
        return;
      }
      const { error: mErr } = await supabase.from('league_matches').insert(rows);
      if (mErr) throw mErr;
      const { error: uErr } = await supabase.from('leagues').update({ status: 'active', current_round: 1, total_rounds: totalRounds }).eq('id', league.id);
      if (uErr) throw uErr;
      void notifyLeagueStarted(league, user.id);
      showToast(
        system === 'round_robin'
          ? `Liga startet — ${totalRounds} runder genereret (${systemLabel}).`
          : `Liga startet — runde 1 af ${totalRounds} genereret (${systemLabel}).`,
      );
      await load();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const nextRound = async (league) => {
    const teams = teamsByLeague[league.id] || [];
    const allMatches = matchesByLeague[league.id] || [];
    const pending = allMatches.filter(m => m.round_number === league.current_round && m.status === 'pending');
    if (pending.length > 0) {
      showToast(`${pending.length} kamp${pending.length > 1 ? 'e' : ''} mangler stadig resultat i runde ${league.current_round}.`);
      return;
    }
    const totalRounds = league.total_rounds;
    if (totalRounds && league.current_round >= totalRounds) {
      const ok = await ask({
        message: `Alle ${totalRounds} planlagte runder er spillet! Afslut ligaen nu?`,
        confirmLabel: 'Ja, afslut',
      });
      if (ok) await completeLeague(league, { skipConfirm: true });
      return;
    }
    const round = (Number(league.current_round) || 1) + 1;
    const numDiv = Math.min(Number(league.num_divisions) || 1, teams.length);
    const groups = divisionGroupsFromTeams(teams, numDiv);
    const plan = buildNextLeagueRound({
      league,
      teamsByDivision: groups,
      allMatches,
    });

    if (plan.done) {
      const doneMsg = plan.reason === 'champion'
        ? 'Knockout er færdig — der er en vinder. Vil du afslutte ligaen og låse resultatet?'
        : plan.reason === 'no_pairings'
          ? 'Der er ingen gyldige kampe tilbage.\n\nVil du afslutte ligaen og låse ranglisten?'
          : `Programmet er færdigt.\n\nVil du afslutte ligaen nu?`;
      const ok = await ask({ message: doneMsg, confirmLabel: 'Ja, afslut' });
      if (ok) await completeLeague(league, { skipConfirm: true });
      return;
    }

    const system = resolveLigaMatchSystem(league);
    const okGen = await ask({
      message: plan.advanceOnly
        ? `Gå videre til runde ${round}${totalRounds ? ` af ${totalRounds}` : ''}?`
        : `Generér runde ${round}${totalRounds ? ` af ${totalRounds}` : ''} (${ligaMatchSystemLabel(system)})?`,
      confirmLabel: plan.advanceOnly ? 'Ja, videre' : 'Ja, generér',
    });
    if (!okGen) return;
    setBusyId(league.id + '-next');
    try {
      if (!plan.advanceOnly && Array.isArray(plan.rows) && plan.rows.length > 0) {
        const { error: mErr } = await supabase.from('league_matches').insert(plan.rows);
        if (mErr) throw mErr;
      }
      const { error: uErr } = await supabase.from('leagues').update({ current_round: round }).eq('id', league.id);
      if (uErr) throw uErr;
      showToast(
        plan.advanceOnly
          ? `Runde ${round}${totalRounds ? ` af ${totalRounds}` : ''} er nu aktiv.`
          : `Runde ${round}${totalRounds ? ` af ${totalRounds}` : ''} genereret!`,
      );
      await load();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
  };

  const completeLeague = async (league, opts = {}) => {
    if (!opts.skipConfirm) {
      const ok = await ask({
        message: `Afslut "${league.name}"? Ranglisten låses.`,
        confirmLabel: 'Ja, afslut',
        danger: true,
      });
      if (!ok) return;
    }
    setBusyId(league.id + '-complete');
    try {
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from('leagues')
        .update({ status: 'completed', completed_at: nowIso, updated_at: nowIso })
        .eq('id', league.id);
      if (error) throw error;
      showToast('Liga afsluttet!');
      const { notifyLeagueCompleted } = await import('../lib/notifyKampeEntityComplete');
      void notifyLeagueCompleted(league, user.id);
      await load();
    } catch (e) { showToast(mapUserFacingError(e), 'error'); }
    finally { setBusyId(null); }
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
              onTeamProfile={(t) => openLigaTeamProfile(selectedLeague.id, t)}
              onStartLeague={() => startLeague(selectedLeague)}
              onNextRound={() => nextRound(selectedLeague)}
              onCompleteLeague={() => completeLeague(selectedLeague)}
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
          showToast={showToast}
        />
      ) : null}

      {/* Liga oprettet kvittering */}
      {createdLeagueReceipt && (() => {
        const r = createdLeagueReceipt;
        const ligaUrl = typeof window !== 'undefined'
          ? `${window.location.origin}${buildKampeLigaDetailPath(r.id)}`
          : buildKampeLigaDetailPath(r.id);
        const handleCopy = () => {
          if (!ligaUrl) return;
          navigator.clipboard?.writeText(ligaUrl).then(() => {
            setLigaReceiptUrlCopied(true);
            setTimeout(() => setLigaReceiptUrlCopied(false), 2000);
          }).catch(() => showToast('Kopiering mislykkedes'));
        };
        return (
          <div style={{ position: 'fixed', inset: 0, zIndex: 1200, background: theme.bg, display: 'flex', flexDirection: 'column', fontFamily: font }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', padding: 'max(10px, calc(env(safe-area-inset-top) + 8px)) 14px 10px', borderBottom: '1px solid ' + theme.border, background: theme.surface, flexShrink: 0 }}>
              <h2 style={{ flex: 1, fontSize: 17, fontWeight: 800, letterSpacing: '-0.02em', margin: 0, textAlign: 'center' }}>PadelMakker</h2>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', paddingBottom: 80 }}>
              {/* Checkmark */}
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 24 }}>
                <div style={{ width: 72, height: 72, borderRadius: '50%', background: theme.navy, color: 'var(--pm-on-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Check size={32} strokeWidth={2.8} />
                </div>
              </div>

              {/* Title */}
              <div style={{ textAlign: 'center', padding: '16px 32px 0' }}>
                <div style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.3px', color: theme.text }}>Liga oprettet!</div>
                <p style={{ fontSize: 13, color: theme.textMid, marginTop: 6, marginBottom: 0 }}>Ligaen er synlig i oversigten, og hold kan tilmelde sig nu.</p>
              </div>

              {/* Summary card */}
              <div style={{ margin: '16px 18px 0', background: theme.surface, borderRadius: 'var(--pm-radius-sm)', border: '1px solid ' + theme.border, padding: '14px 16px' }}>
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ background: theme.navy, color: 'var(--pm-on-accent)', borderRadius: 6, padding: '3px 9px', fontSize: 12, fontWeight: 700, letterSpacing: 0 }}>Liga</span>
                  {Number(r.num_divisions) > 1 ? (
                    <span style={{ background: theme.navyBg || 'var(--pm-navy-bg)', color: theme.navy, borderRadius: 6, padding: '3px 9px', fontSize: 12, fontWeight: 600 }}>{r.num_divisions} divisioner</span>
                  ) : null}
                  <span style={{ background: theme.greenBg, color: theme.green, borderRadius: 6, padding: '3px 9px', fontSize: 12, fontWeight: 600 }}>Tilmelding åben</span>
                </div>
                <div style={{ fontSize: 14, fontWeight: 700, color: theme.text, marginTop: 10 }}>{r.name}</div>
                {(() => {
                  const sys = ligaMatchSystemLabel(r.match_system);
                  const rows = [];
                  if (sys) {
                    rows.push([
                      'Kampsystem',
                      r.match_system === 'knockout'
                        ? sys
                        : `${sys} · ${r.points_win ?? 3} sejr · ${r.points_draw ?? 1} tiebreak-tab · ${r.points_loss ?? 0} nederlag`,
                    ]);
                  }
                  if (r.start_date || r.end_date) rows.push(['Sæson', `${r.start_date ? formatMatchDateDa(r.start_date) : '?'}${r.end_date ? ` – ${formatMatchDateDa(r.end_date)}` : ''}`]);
                  if (r.registration_deadline) rows.push(['Tilmeldingsfrist', formatMatchDateDa(r.registration_deadline)]);
                  if (r.region) rows.push(['Region', r.region]);
                  if (r.max_teams) rows.push(['Maks. hold', String(r.max_teams)]);
                  return rows.map(([label, value]) => (
                    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12, marginTop: 6 }}>
                      <span style={{ color: theme.textLight, flexShrink: 0 }}>{label}</span>
                      <span style={{ color: theme.text, fontWeight: 600, textAlign: 'right' }}>{value}</span>
                    </div>
                  ));
                })()}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 13, paddingTop: 12, borderTop: '1px solid ' + theme.border }}>
                  <span style={{ fontSize: 12, color: theme.textMid }}>Hold tilmeldt</span>
                  <span style={{ fontSize: 12, color: theme.textMid, fontWeight: 600 }}>0 hold</span>
                </div>
              </div>

              {/* Share section */}
              <div style={{ fontSize: 11, fontWeight: 700, color: theme.textMid, padding: '16px 18px 8px' }}>
                Del liga
              </div>
              <div style={{ margin: '0 18px 12px', background: theme.surface, borderRadius: 'var(--pm-radius-sm)', border: '1px solid ' + theme.border, display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px' }}>
                <span style={{ flex: 1, fontSize: 12, color: theme.textMid, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {ligaUrl || 'padelmakker.dk/liga/…'}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, padding: '5px 10px', borderRadius: 999, border: '1px solid ' + theme.border, background: theme.surfaceAlt, color: ligaReceiptUrlCopied ? theme.green : theme.textMid, cursor: 'pointer', flexShrink: 0, fontFamily: font }}
                >
                  <Copy size={12} />
                  {ligaReceiptUrlCopied ? 'Kopieret!' : 'Kopiér'}
                </button>
              </div>

              {/* Action buttons */}
              <div style={{ padding: '0 18px' }}>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof navigator !== 'undefined' && navigator.share) {
                      void navigator.share({ title: r.name, url: ligaUrl }).catch(() => {});
                    } else {
                      handleCopy();
                    }
                  }}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', padding: '11px 16px', borderRadius: 'var(--pm-radius-sm)', border: '1px solid ' + theme.border, background: theme.surface, color: theme.text, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: font }}
                >
                  Invitér hold til ligaen
                </button>
              </div>
            </div>

            {/* CTA bar */}
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '12px 18px calc(12px + env(safe-area-inset-bottom))', background: theme.surface, borderTop: '1px solid ' + theme.border }}>
              <button
                type="button"
                onClick={() => setCreatedLeagueReceipt(null)}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', padding: '13px 16px', borderRadius: 'var(--pm-radius-sm)', border: 'none', background: theme.navy, color: 'var(--pm-on-accent)', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: font }}
              >
                Gå til liga-oversigt
                <ArrowRight size={16} strokeWidth={2.4} />
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
