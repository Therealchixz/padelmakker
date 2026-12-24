import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { Search, User, Swords, Trash2, ShieldCheck, ChevronUp, ChevronDown, AlertTriangle, RefreshCw, Flag, AlertCircle, Smartphone, LayoutDashboard, ChevronRight } from 'lucide-react';
import {
  dismissAdminUserReportNotificationsIfQueueEmpty,
  fetchAdminSubTabBadges,
  notifyAdminsNewConsoleFlags,
  reportReasonLabel,
} from '../lib/userModeration';
import {
  resultErrorReasonLabel,
  resultErrorSourceLabel,
} from '../lib/resultErrorReports';
import { AvatarCircle } from '../components/AvatarCircle';
import { PillTabs } from '../components/PillTabs';
import { ScreenHeader } from '../components/ScreenHeader';
import { EmptyState, ErrorState } from '../components/ScreenState';
import { ResultatTavle } from '../components/kampe/ResultatTavle';
import { AppModal } from '../components/AppModal';
import { AdminReportDmViewer } from '../components/AdminReportDmViewer';
import { AdminMatchResultEditor } from '../components/AdminMatchResultEditor';
import { DELETED_PLAYER_NAME, hasDeletedPlayer } from '../lib/deletedPlayer';
import { sendMatchNoticePushes } from '../lib/notifications';
import { AdminAmericanoResultEditor } from '../components/AdminAmericanoResultEditor';
import { AdminLeagueResultEditor } from '../components/AdminLeagueResultEditor';
import { AdminPinField } from '../components/AdminPinField';
import { ADMIN_PIN_SESSION_MINUTES, digitsOnly } from '../lib/adminPinConfig';
import { listMatchPhotoFiles, listPlayerPhotoFiles, removeMatchPhotoFiles } from '../lib/matchPhotos';
import { AdminUserEditModal } from './AdminUserEditModal';
import { AdminMailReturnsCard } from '../components/AdminMailReturnsCard';
import { fetchEloStatsBatchByUserIds, formatEloHistoryDate } from '../lib/eloHistoryUtils';
import { formatSignupDateDa } from '../lib/adminUserFormat';
import { sortAdminUsers, nextSortConfig } from '../lib/adminUserSort';
import { eloOf } from '../lib/matchDisplayUtils';
import { normalizeProfileRow, toPersonNameCase } from '../lib/profileUtils';
import {
  PROFILE_SAFE_SELECT,
  MATCH_PLAYERS_SAFE_SELECT,
  fetchAdminProfilesWithEmailMap,
} from '../lib/profileQueries';
import { explainRatingAdminFlag } from '../lib/ratingAdminFlagExplain';
import { fetchAdminAuditLogRecent, adminAuditActionLabel } from '../lib/adminAuditLog';
import {
  adminMatchStatusBucket,
  adminMatchStatusLabel,
  buildRatingFlagStatusUpdate,
  computeAdminConsoleStats,
  filterRatingAdminFlags,
  parseAdminEloInput,
} from '../lib/adminConsoleUtils';
import { ADMIN_RECENT_DAYS, ADMIN_USER_FILTERS, countAdminUsers, filterAdminUsers } from '../lib/adminUserFilter';
import { setsFromMatchResult } from '../lib/matchResultScore';
import '../styles/admin.css';
import { growthCampaignEntriesToCsv, fetchAdminGrowthCampaignDrawStatus, adminDrawGrowthCampaign, formatCampaignSpotsLabel } from '../lib/growthCampaign';

function adminDisplayName(user) {
  const fullName = String(user?.full_name || '').trim();
  if (fullName) return fullName;
  const name = String(user?.name || '').trim();
  if (name) return name;
  const email = String(user?.email || '').trim();
  if (email) {
    const emailPrefix = email.split('@')[0]?.trim();
    if (emailPrefix) return emailPrefix;
  }
  return 'Spiller';
}

function isSixDigitPin(value) {
  return /^\d{6}$/.test(String(value || ''));
}

const ADMIN_MATCH_STATUS_FILTERS = [
  { id: 'all', label: 'Alle' },
  { id: 'open', label: 'Åbne' },
  { id: 'in_progress', label: 'I gang' },
  { id: 'completed', label: 'Afsluttet' },
  { id: 'cancelled', label: 'Aflyst' },
];

const ADMIN_MATCH_LOAD_ERROR = 'Listen kunne ikke hentes. Tjek forbindelsen, og åbn fanen igen.';

function adminMatchSortMs(row, kind) {
  if (kind === '2v2') {
    return new Date(row.completed_at || row.date || row.created_at || 0).getTime() || 0;
  }
  if (kind === 'americano') {
    return new Date(row.updated_at || row.tournament_date || row.created_at || 0).getTime() || 0;
  }
  return new Date(row.updated_at || row.created_at || row.start_date || 0).getTime() || 0;
}

function adminMatchHasPendingResult(row) {
  return (row.match_results || []).some((r) => !r.confirmed);
}

function sortAndFilterAdminMatches(rows, kind, statusFilter) {
  const sorted = [...rows].sort((a, b) => adminMatchSortMs(b, kind) - adminMatchSortMs(a, kind));
  if (statusFilter === 'all') return sorted;
  if (statusFilter === 'pending_confirm') {
    if (kind !== '2v2') return sorted;
    return sorted.filter(adminMatchHasPendingResult);
  }
  return sorted.filter((row) => adminMatchStatusBucket(row.status, kind) === statusFilter);
}

function formatDateTimeDa(value) {
  if (!value) return 'Ukendt';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return 'Ukendt';
  return new Intl.DateTimeFormat('da-DK', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

/** Fælles audit-log-panel — bruges af både Oversigt (begrænset + "Se hele") og Konsol (fuld). */
function AdminAuditLogPanel({ title, emptyText, loading, error, entries, limit = null, onSeeAll = null }) {
  const shown = limit ? entries.slice(0, limit) : entries;
  return (
    <section className="pm-admin-kort">
      <header className="pm-admin-kort-top">
        <h2>{title}</h2>
        <span>{loading ? 'Henter…' : `${entries.length} i alt`}</span>
      </header>
      {error ? <p className="pm-admin-error-msg">{error}</p> : null}
      {!error && entries.length === 0 && !loading ? <p className="pm-admin-stille">{emptyText}</p> : null}
      {entries.length > 0 ? (
        <ul className="pm-admin-log">
          {shown.map((entry) => (
            <li key={entry.id}>
              <b>{adminAuditActionLabel(entry.action)}</b>
              <span>
                {formatDateTimeDa(entry.created_at)}
                {entry.target_user_id ? ` · bruger ${String(entry.target_user_id).slice(0, 8)}` : ''}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {onSeeAll && limit && entries.length > limit ? (
        <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" onClick={onSeeAll}>Se hele admin-loggen</button>
      ) : null}
    </section>
  );
}

/** Hent igen. Står øverst på hver fane. */
function RefreshButton({ onClick, busy }) {
  return (
    <button type="button" className="pm-knap pm-knap--kant pm-knap--lille pm-admin-opdater" onClick={onClick} disabled={busy}>
      <RefreshCw size={16} aria-hidden />
      Opdater
    </button>
  );
}

/** Fejl, hentning og tom liste ser ens ud på alle fanerne. */
function ListState({ error = '', loading, count, empty, onRetry, children }) {
  if (error) return <ErrorState title="Listen kunne ikke hentes" onRetry={onRetry} />;
  if (count > 0) return children;
  if (loading) return <div className="pm-vindue-ghost" role="status" aria-label="Henter" />;
  return <EmptyState copy={empty} />;
}

/** Et kort med en kamp, turnering eller liga: hvad det er, og hvad admin kan gøre ved det. */
function AdminRow({ title, meta, status, children = null, onEdit = null, editLabel, editBusy = false, onDelete, deleteLabel }) {
  return (
    <article className="pm-admin-kort">
      <div className="pm-admin-raekke">
        <div>
          <h3>{title}</h3>
          <p>{meta.filter(Boolean).join(' · ')}</p>
        </div>
        {status}
      </div>
      {children}
      <div className="pm-admin-knapper">
        {onEdit ? <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" onClick={onEdit} disabled={editBusy}>{editLabel}</button> : null}
        <button type="button" className="pm-admin-ikon pm-admin-ikon--roed" onClick={onDelete} aria-label={deleteLabel} title={deleteLabel}>
          <Trash2 size={20} aria-hidden />
        </button>
      </div>
    </article>
  );
}

const teamLine = (players) => players
  .map((p) => (p.is_guest ? `${p.user_name} (gæst)` : p.profiles?.full_name || p.user_name || 'Ukendt'))
  .join(' & ');

const STATUS_TONE = { roed: 'pm-admin-status--roed', groen: 'pm-admin-status--groen', gul: 'pm-admin-status--gul', blaa: 'pm-admin-status--blaa' };
function Status({ tone = '', children }) {
  return <span className={`pm-admin-status ${STATUS_TONE[tone] || ''}`}>{children}</span>;
}

// Konstant - ligger uden for komponenten, saa den ikke genskabes ved hver
// rendering og dermed kan staa i adminSubTabPills' afhaengigheder.
const ADMIN_SUB_TABS = [
  { id: 'oversigt', label: 'Oversigt', shortLabel: 'Oversigt', icon: LayoutDashboard, badgeKey: null },
  { id: 'users', label: 'Brugere', shortLabel: 'Brugere', icon: User, badgeKey: 'users' },
  { id: 'matches', label: 'Kampe', shortLabel: 'Kampe', icon: Swords, badgeKey: 'matches' },
  { id: 'reports', label: 'Anmeldelser', shortLabel: 'Anmeldelser', icon: Flag, badgeKey: 'reports' },
  { id: 'result_errors', label: 'Fejl', shortLabel: 'Fejl', icon: AlertCircle, badgeKey: 'resultErrors' },
  { id: 'console', label: 'Konsol', shortLabel: 'Konsol', icon: AlertTriangle, badgeKey: 'console' },
];

export function AdminTab({ initialSubTab = null }) {
  const { user } = useAuth();
  const ask = useConfirm();
  const [activeSubTab, setActiveSubTab] = useState(
    initialSubTab === 'reports'
      ? 'reports'
      : initialSubTab === 'result_errors'
        ? 'result_errors'
        : 'oversigt'
  ); // 'oversigt' | 'users' | 'matches' | 'console' | 'reports' | 'result_errors'
  const [matchSubTab, setMatchSubTab] = useState('2v2'); // '2v2' | 'americano' | 'liga'
  const [matchStatusFilter, setMatchStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  // Uden disse stod der "Ingen spillere/kampe fundet", når listen slet ikke kunne hentes.
  const [usersError, setUsersError] = useState('');
  const [matchesError, setMatchesError] = useState('');
  const [users, setUsers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [americanoTournaments, setAmericanoTournaments] = useState([]);
  const [ligaLeagues, setLigaLeagues] = useState([]);
  const [search, setSearch] = useState('');
  const [editingUser, setEditingUser] = useState(null);
  const [editingUserOverview, setEditingUserOverview] = useState(null);
  const [editingUserLoading, setEditingUserLoading] = useState(false);
  const [editingUserSaving, setEditingUserSaving] = useState(false);
  const [userFilter, setUserFilter] = useState('all');
  const [playedIds, setPlayedIds] = useState(null);
  const [sortConfig, setSortConfig] = useState({ key: 'full_name', direction: 'asc' });
  const [isMobile, setIsMobile] = useState(window.innerWidth < 640);
  const [deletePinOpen, setDeletePinOpen] = useState(false);
  const [deleteTargetUser, setDeleteTargetUser] = useState(null);
  const [deletePin, setDeletePin] = useState('');
  const [deletePinError, setDeletePinError] = useState('');
  const [deletePinBusy, setDeletePinBusy] = useState(false);
  const [consoleLoading, setConsoleLoading] = useState(false);
  const [consoleError, setConsoleError] = useState('');
  const [ratingFlags, setRatingFlags] = useState([]);
  const [flagSearch, setFlagSearch] = useState('');
  const [flagStatusFilter, setFlagStatusFilter] = useState('open');
  const [flagSourceFilter, setFlagSourceFilter] = useState('all');
  const [flagSeverityFilter, setFlagSeverityFilter] = useState('all');
  const [expandedFlags, setExpandedFlags] = useState({});
  const [flagNotes, setFlagNotes] = useState({});
  const [flagBusyId, setFlagBusyId] = useState(null);
  const [userReports, setUserReports] = useState([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState('');
  const [reportStatusFilter, setReportStatusFilter] = useState('open');
  const [reportBusyId, setReportBusyId] = useState(null);
  const [dmViewerReport, setDmViewerReport] = useState(null);
  const [resultErrorReports, setResultErrorReports] = useState([]);
  const [resultErrorsLoading, setResultErrorsLoading] = useState(false);
  const [resultErrorsError, setResultErrorsError] = useState('');
  const [resultErrorStatusFilter, setResultErrorStatusFilter] = useState('open');
  const [resultErrorBusyId, setResultErrorBusyId] = useState(null);
  const [editMatchTarget, setEditMatchTarget] = useState(null);
  const [editMatchLoading, setEditMatchLoading] = useState(false);
  const [editAmericanoTarget, setEditAmericanoTarget] = useState(null);
  const [editLigaTarget, setEditLigaTarget] = useState(null);
  const usersLoadSeqRef = useRef(0);
  const matchesLoadSeqRef = useRef(0);
  const [subTabBadges, setSubTabBadges] = useState({
    users: 0,
    matches: 0,
    reports: 0,
    console: 0,
    resultErrors: 0,
  });
  const [reviewerMap, setReviewerMap] = useState({});
  const [auditLog, setAuditLog] = useState([]);
  const [auditLogError, setAuditLogError] = useState('');
  const [consoleStats, setConsoleStats] = useState({
    totalPlayers: 0,
    bannedPlayers: 0,
    newPlayers30d: 0,
    newPlayers7d: 0,
    activePlayers30d: 0,
    neverPlayed: null,
    pendingResults: 0,
    openMatches: 0,
    inProgressMatches: 0,
    completedMatches24h: 0,
    americanoOpen: 0,
    americanoActive: 0,
    americanoCompleted7d: 0,
    openFlags: 0,
    highFlags: 0,
  });
  const [campaignExportLoading, setCampaignExportLoading] = useState(false);
  const [campaignExportCount, setCampaignExportCount] = useState(null);
  const [campaignExportError, setCampaignExportError] = useState('');
  const [campaignDrawStatus, setCampaignDrawStatus] = useState(null);
  const [campaignDrawLoading, setCampaignDrawLoading] = useState(false);
  const [campaignDrawError, setCampaignDrawError] = useState('');

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const prevSubTabBadgesRef = useRef(null);
  const badgesSyncedRef = useRef(false);
  const consoleFetchedAtRef = useRef(0);

  const refreshSubTabBadges = useCallback(async () => {
    try {
      let next = await fetchAdminSubTabBadges(user?.id);
      if (next.reports === 0) {
        await dismissAdminUserReportNotificationsIfQueueEmpty(user?.id);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('pm-notifications-sync'));
        }
      }
      const prev = prevSubTabBadgesRef.current;
      if (
        badgesSyncedRef.current
        && prev
        && next.console > prev.console
      ) {
        void notifyAdminsNewConsoleFlags(next.console - prev.console);
      }
      prevSubTabBadgesRef.current = next;
      badgesSyncedRef.current = true;
      setSubTabBadges(next);
    } catch (e) {
      console.warn('admin sub-tab badges:', e);
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return undefined;
    void refreshSubTabBadges();

    const channel = supabase
      .channel('admin-subtab-badges-' + user.id)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'match_results' },
        () => { void refreshSubTabBadges(); },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + user.id },
        () => { void refreshSubTabBadges(); },
      )
      .subscribe();

    const interval = setInterval(() => {
      void refreshSubTabBadges();
    }, 20000);

    return () => {
      clearInterval(interval);
      void supabase.removeChannel(channel);
    };
  }, [user?.id, refreshSubTabBadges]);

  const fetchUsers = useCallback(async () => {
    const seq = ++usersLoadSeqRef.current;
    setLoading(true);
    setUsersError('');
    try {
      const [{ data, error }, playedRes] = await Promise.all([
        supabase.rpc('admin_profiles_with_email'),
        supabase.rpc('admin_players_who_played'),
      ]);
      if (error) throw error;
      if (seq !== usersLoadSeqRef.current) return;
      setPlayedIds(playedRes.error ? null : new Set((playedRes.data || []).map(String)));
      let rows = data || [];
      const ids = rows.map((u) => u.id).filter(Boolean);
      if (ids.length > 0) {
        const eloMap = await fetchEloStatsBatchByUserIds(ids);
        if (seq !== usersLoadSeqRef.current) return;
        rows = rows.map((u) => {
          const snap = eloMap[String(u.id)];
          const elo =
            snap != null && Number.isFinite(Number(snap.elo))
              ? Math.round(Number(snap.elo))
              : Number(u.elo_rating) || 1000;
          return { ...u, elo_rating: elo };
        });
      }
      if (seq !== usersLoadSeqRef.current) return;
      setUsers(rows);
    } catch (err) {
      if (seq !== usersLoadSeqRef.current) return;
      console.warn('AdminTab fetchUsers:', err?.message || err);
      setUsers([]);
      setUsersError('Spillerne kunne ikke hentes. Tryk på Opdater for at prøve igen.');
    } finally {
      if (seq === usersLoadSeqRef.current) setLoading(false);
    }
  }, []);

  const closeUserEditor = useCallback(() => {
    setEditingUser(null);
    setEditingUserOverview(null);
    setEditingUserLoading(false);
  }, []);

  /** Hent frisk profil + ELO — ikke snapshot fra listen. */
  const openUserEditor = useCallback(async (userRow) => {
    if (!userRow?.id) return;
    setEditingUserLoading(true);
    try {
      const uid = String(userRow.id);
      const [profileRes, eloBatch, emailMap] = await Promise.all([
        supabase.from('profiles').select(PROFILE_SAFE_SELECT).eq('id', uid).maybeSingle(),
        fetchEloStatsBatchByUserIds([uid]),
        fetchAdminProfilesWithEmailMap([uid]).catch(() => ({})),
      ]);
      if (profileRes.error) throw profileRes.error;
      const fresh = normalizeProfileRow(profileRes.data || userRow);
      const stats = eloBatch[uid];
      const eloFromHistory =
        stats != null && Number.isFinite(Number(stats.elo))
          ? Math.round(Number(stats.elo))
          : eloOf(fresh);
      const americanoEloDisplay = Math.round(Number(fresh.americano_elo_rating) || 1000);
      const emailFromAdmin = emailMap[uid]?.email;
      const editorState = {
        ...fresh,
        full_name: fresh.full_name || fresh.name || userRow.full_name || userRow.name || '',
        email: userRow.email ?? emailFromAdmin ?? '',
        elo_rating: eloFromHistory,
        americano_elo_rating: americanoEloDisplay,
        games_played: stats?.games ?? fresh.games_played,
        games_won: stats?.wins ?? fresh.games_won,
      };
      setEditingUser(editorState);
      setEditingUserOverview(editorState);
    } catch (err) {
      console.warn('AdminTab openUserEditor:', err?.message || err);
      await ask({ message: 'Kunne ikke hente opdateret profil. Prøv igen.', notice: true });
      setEditingUser(null);
    } finally {
      setEditingUserLoading(false);
    }
  }, [ask]);

  const fetchMatches = useCallback(async () => {
    const seq = ++matchesLoadSeqRef.current;
    setLoading(true);
    setMatchesError('');
    try {
      const MATCH_EMBED = `*, match_results(*), match_players(${MATCH_PLAYERS_SAFE_SELECT}, profiles(full_name, name))`;
      const [recentRes, pendingIdsRes] = await Promise.all([
        supabase
          .from('matches')
          .select(MATCH_EMBED)
          .order('created_at', { ascending: false })
          .limit(100),
        // Let id-opslag: kampe med et ubekræftet resultat kan være ældre end de
        // 100 nyeste, og listen skal altid matche Kampe-badget.
        supabase
          .from('match_results')
          .select('match_id')
          .eq('confirmed', false)
          .limit(200),
      ]);
      if (recentRes.error) throw recentRes.error;
      if (seq !== matchesLoadSeqRef.current) return;
      const byId = new Map();
      for (const m of recentRes.data || []) byId.set(m.id, m);
      const missingIds = [...new Set(
        (pendingIdsRes.error ? [] : pendingIdsRes.data || [])
          .map((r) => r.match_id)
          .filter((id) => id && !byId.has(id)),
      )];
      // Hent kun de ældre pending-kampe der mangler — samme embed, så alle rækker har ens facon.
      if (missingIds.length > 0) {
        const { data: olderPending, error: olderErr } = await supabase
          .from('matches')
          .select(MATCH_EMBED)
          .in('id', missingIds);
        if (seq !== matchesLoadSeqRef.current) return;
        if (!olderErr) for (const m of olderPending || []) byId.set(m.id, m);
      }
      setMatches(Array.from(byId.values()));
    } catch (err) {
      if (seq !== matchesLoadSeqRef.current) return;
      console.warn('AdminTab fetchMatches:', err?.message || err);
      setMatches([]);
      setMatchesError(ADMIN_MATCH_LOAD_ERROR);
    } finally {
      if (seq === matchesLoadSeqRef.current) setLoading(false);
    }
  }, []);

  const fetchAmericano = useCallback(async () => {
    const seq = ++matchesLoadSeqRef.current;
    setLoading(true);
    setMatchesError('');
    try {
      // Tabellen viser ikke andres turneringer, mens de er i gang. Det gør den her.
      const { data, error } = await supabase.rpc('admin_list_americano');
      if (error) throw error;
      if (seq !== matchesLoadSeqRef.current) return;
      setAmericanoTournaments(data || []);
    } catch (err) {
      if (seq !== matchesLoadSeqRef.current) return;
      console.warn('AdminTab fetchAmericano:', err?.message || err);
      setAmericanoTournaments([]);
      setMatchesError(ADMIN_MATCH_LOAD_ERROR);
    } finally {
      if (seq === matchesLoadSeqRef.current) setLoading(false);
    }
  }, []);

  const fetchLiga = useCallback(async () => {
    const seq = ++matchesLoadSeqRef.current;
    setLoading(true);
    setMatchesError('');
    try {
      const { data: leagues, error } = await supabase
        .from('leagues')
        .select('id, name, status, match_system, season_type, start_date, end_date, current_round, total_rounds, created_at, updated_at')
        .order('updated_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      const lIds = (leagues || []).map((l) => l.id);
      let teamCounts = {};
      if (lIds.length) {
        const { data: teams } = await supabase.from('league_teams').select('league_id').in('league_id', lIds);
        for (const t of teams || []) {
          teamCounts[t.league_id] = (teamCounts[t.league_id] || 0) + 1;
        }
      }
      if (seq !== matchesLoadSeqRef.current) return;
      setLigaLeagues((leagues || []).map((l) => ({ ...l, team_count: teamCounts[l.id] || 0 })));
    } catch (err) {
      if (seq !== matchesLoadSeqRef.current) return;
      console.warn('AdminTab fetchLiga:', err?.message || err);
      setLigaLeagues([]);
      setMatchesError(ADMIN_MATCH_LOAD_ERROR);
    } finally {
      if (seq === matchesLoadSeqRef.current) setLoading(false);
    }
  }, []);

  const openMatchResultEditor = useCallback(
    async (matchId) => {
      setEditMatchLoading(true);
      try {
        const { data: m, error } = await supabase
          .from('matches')
          .select(`*, match_results(*), match_players(${MATCH_PLAYERS_SAFE_SELECT}, profiles(full_name, name))`)
          .eq('id', matchId)
          .maybeSingle();
        if (error) throw error;
        if (!m) throw new Error('Kamp ikke fundet');
        const confirmedResult = (m.match_results || []).find((r) => r.confirmed) || null;
        if (!confirmedResult) {
          await ask({ message: 'Ingen bekræftet resultat at rette på denne kamp.', notice: true });
          return;
        }
        if (hasDeletedPlayer(m.match_players)) {
          await ask({ message: 'Resultatet kan ikke rettes, fordi en af spillerne har slettet sin konto. ELO kan ikke regnes om uden alle fire.', notice: true });
          return;
        }
        setEditMatchTarget({
          match: m,
          matchResult: confirmedResult,
          players: m.match_players || [],
        });
      } catch (err) {
        await ask({ message: err?.message || 'Kunne ikke hente kampdata', notice: true });
      } finally {
        setEditMatchLoading(false);
      }
    },
    [ask],
  );

  const fetchAdminConsole = async () => {
    consoleFetchedAtRef.current = Date.now();
    setConsoleLoading(true);
    setConsoleError('');
    try {
      const [
        flagsRes,
        profilesRes,
        matchesRes,
        resultsRes,
        americanoRes,
        playedRes,
      ] = await Promise.all([
        supabase
          .from('rating_admin_flags')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(300),
        supabase
          .from('profiles')
          .select('id, is_banned, created_at, last_active_at'),
        supabase
          .from('matches')
          .select('id, status, completed_at')
          .order('created_at', { ascending: false })
          .limit(500),
        supabase
          .from('match_results')
          .select('id, confirmed')
          .eq('confirmed', false),
        supabase.rpc('admin_list_americano'),
        supabase.rpc('admin_players_who_played'),
      ]);

      if (flagsRes.error) {
        const msg = String(flagsRes.error.message || '');
        if (msg.toLowerCase().includes('rating_admin_flags')) {
          console.warn('AdminTab: rating_admin_flags mangler (supabase/sql/elo_guardrails_admin_flags.sql).');
          setConsoleError('Advarslerne kunne ikke hentes. Prøv igen om lidt.');
          setRatingFlags([]);
        } else {
          setConsoleError('Advarslerne kunne ikke hentes. Prøv igen om lidt.');
          setRatingFlags([]);
        }
      } else {
        setRatingFlags(flagsRes.data || []);
      }

      const flagRows = flagsRes.error ? [] : flagsRes.data || [];
      const profiles = profilesRes.data || [];
      const matchesRows = matchesRes.data || [];
      const pendingResults = resultsRes.data || [];
      const americanoRows = americanoRes.data || [];

      setConsoleStats(
        computeAdminConsoleStats({
          profiles,
          matchesRows,
          pendingResults,
          americanoRows,
          flags: flagRows,
          playedIds: playedRes.error ? null : new Set((playedRes.data || []).map(String)),
        }),
      );

      const reviewerIds = [...new Set(flagRows.map((f) => f.reviewed_by).filter(Boolean))];
      if (reviewerIds.length > 0) {
        const reviewerMapData = await fetchAdminProfilesWithEmailMap(reviewerIds);
        const nextReviewerMap = {};
        for (const row of Object.values(reviewerMapData)) {
          nextReviewerMap[row.id] = adminDisplayName(row);
        }
        setReviewerMap(nextReviewerMap);
      } else {
        setReviewerMap({});
      }

      const { data: auditRows, error: auditErr } = await fetchAdminAuditLogRecent(50);
      if (auditErr) {
        setAuditLogError(auditErr.message || 'Kunne ikke hente admin-log');
        setAuditLog([]);
      } else {
        setAuditLogError('');
        setAuditLog(auditRows || []);
      }
    } catch (err) {
      setConsoleError('Admin-konsol fejl: ' + (err?.message || 'ukendt fejl'));
    } finally {
      setConsoleLoading(false);
    }
  };

  const fetchCampaignEntryCount = async () => {
    try {
      const status = await fetchAdminGrowthCampaignDrawStatus('first_200');
      if (status?.found) {
        setCampaignExportCount(Number(status.spots_taken ?? 0));
        setCampaignDrawStatus(status);
      }
    } catch {
      /* ignore */
    }
  };

  const drawCampaignWinner = async () => {
    const status = campaignDrawStatus ?? await fetchAdminGrowthCampaignDrawStatus('first_200');
    if (!status) {
      setCampaignDrawError('Kunne ikke hente kampagne-status');
      return;
    }
    if (status.draw_completed) return;

    const spots = formatCampaignSpotsLabel(status);
    const needsPartialConfirm = !status.is_full;
    const confirmMsg = needsPartialConfirm
      ? `Kun ${spots} deltagere er tilmeldt (ikke fulde 200). Vil du trække lod alligevel?`
      : `Træk én tilfældig vinder blandt ${spots} deltagere? Dette kan ikke fortrydes.`;

    const ok = await ask({
      message: confirmMsg,
      confirmLabel: needsPartialConfirm ? 'Ja, træk lod nu' : 'Træk lod',
      danger: !needsPartialConfirm,
    });
    if (!ok) return;

    setCampaignDrawLoading(true);
    setCampaignDrawError('');
    try {
      const result = await adminDrawGrowthCampaign({ allowPartial: needsPartialConfirm });
      if (!result?.ok) {
        if (result?.error === 'campaign_not_full') {
          setCampaignDrawError(`Kampagnen er ikke fuld (${result.spots_taken}/${result.spots_total}).`);
        } else if (result?.error === 'no_entries') {
          setCampaignDrawError('Ingen deltagere at trække lod blandt.');
        } else {
          setCampaignDrawError('Lodtrækning mislykkedes.');
        }
        return;
      }
      await fetchCampaignEntryCount();
      await ask({
        message: `Vinder: ${result.winner_name || 'Spiller'} (lod #${result.winner_entry_number}). Vinderen får besked i appen.`,
        notice: true,
      });
    } catch (err) {
      setCampaignDrawError(err?.message || 'Kunne ikke trække lod');
    } finally {
      setCampaignDrawLoading(false);
    }
  };

  const exportCampaignEntries = async () => {
    setCampaignExportLoading(true);
    setCampaignExportError('');
    try {
      const { data, error } = await supabase.rpc('admin_list_growth_campaign_entries', { p_slug: 'first_200' });
      if (error) throw error;
      const rows = Array.isArray(data) ? data : [];
      const csv = growthCampaignEntriesToCsv(rows);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `forste-200-deltagere-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setCampaignExportCount(rows.length);
    } catch (err) {
      setCampaignExportError(err?.message || 'Kunne ikke eksportere kampagne-deltagere');
    } finally {
      setCampaignExportLoading(false);
    }
  };

  /** Databasen sletter og skriver til spillerne i appen. Her kommer beskeden også på telefonen. */
  const deleteAndNotify = async (rpc, args, reload) => {
    const { data, error } = await supabase.rpc(rpc, args);
    if (error || !data?.ok) {
      if (error) console.warn(`${rpc}:`, error.message);
      await ask({ title: 'Der er ikke slettet noget', message: data?.error || 'Prøv igen om lidt.', notice: true });
      return;
    }
    void sendMatchNoticePushes(data.notices);
    reload();
  };

  const deleteAmericano = async ({ id, name, status }) => {
    const ok = await ask({
      message: status === 'completed'
        ? `Slet "${name}"? Den tæller ikke længere med i spillernes ELO, og de får besked i appen. Det kan ikke fortrydes.`
        : `Slet "${name}"? Spillerne får besked om, at den er aflyst. Det kan ikke fortrydes.`,
      confirmLabel: 'Ja, slet',
      danger: true,
    });
    if (!ok) return;
    await deleteAndNotify('admin_delete_americano', { p_tournament_id: id }, fetchAmericano);
  };

  const deleteLiga = async ({ id, name }) => {
    const ok = await ask({
      message: `Slet ligaen "${name}"? Hold og kampe slettes også, og spillerne får besked. Det kan ikke fortrydes.`,
      confirmLabel: 'Ja, slet',
      danger: true,
    });
    if (!ok) return;
    await deleteAndNotify('admin_delete_league', { p_league_id: id }, fetchLiga);
  };

  const fetchUserReports = useCallback(async () => {
    setReportsLoading(true);
    setReportsError('');
    try {
      let query = supabase
        .from('user_reports')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (reportStatusFilter !== 'all') {
        query = query.eq('status', reportStatusFilter);
      }
      const { data, error } = await query;
      if (error) throw error;
      const rows = data || [];
      const ids = [
        ...new Set(
          rows.flatMap((r) => [r.reporter_id, r.reported_id]).filter(Boolean)
        ),
      ];
      let profileMap = {};
      if (ids.length > 0) {
        profileMap = await fetchAdminProfilesWithEmailMap(ids);
      }
      setUserReports(
        rows.map((r) => ({
          ...r,
          reporter: profileMap[r.reporter_id],
          reported: profileMap[r.reported_id],
        }))
      );
    } catch (err) {
      setReportsError(err?.message || 'Kunne ikke hente anmeldelser');
      setUserReports([]);
    } finally {
      setReportsLoading(false);
    }
  }, [reportStatusFilter]);

  const updateUserReportStatus = async (report, nextStatus) => {
    setReportBusyId(report.id);
    try {
      const { error } = await supabase
        .from('user_reports')
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString(),
          resolved_at: nextStatus === 'open' ? null : new Date().toISOString(),
          resolved_by: nextStatus === 'open' ? null : user.id,
        })
        .eq('id', report.id);
      if (error) throw error;
      await fetchUserReports();
      if (nextStatus !== 'open') {
        await dismissAdminUserReportNotificationsIfQueueEmpty(user.id);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('pm-notifications-sync'));
        }
      }
      await refreshSubTabBadges();
    } catch (err) {
      await ask({ message: 'Fejl: ' + (err?.message || 'ukendt'), notice: true });
    } finally {
      setReportBusyId(null);
    }
  };

  const fetchResultErrorReports = useCallback(async () => {
    setResultErrorsLoading(true);
    setResultErrorsError('');
    try {
      let query = supabase
        .from('result_error_reports')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (resultErrorStatusFilter !== 'all') {
        query = query.eq('status', resultErrorStatusFilter);
      }
      const { data, error } = await query;
      if (error) throw error;
      const rows = data || [];
      const reporterIds = [...new Set(rows.map((r) => r.reporter_id).filter(Boolean))];
      let profileMap = {};
      if (reporterIds.length > 0) {
        profileMap = await fetchAdminProfilesWithEmailMap(reporterIds);
      }
      const matchIds = rows.filter((r) => r.source_type === 'match_2v2').map((r) => r.entity_id);
      const tournamentIds = rows.filter((r) => r.source_type === 'americano').map((r) => r.entity_id);
      const leagueIds = rows.filter((r) => r.source_type === 'league').map((r) => r.entity_id);
      const [matchesRes, tournamentsRes, leaguesRes] = await Promise.all([
        matchIds.length
          ? supabase.from('matches').select('id, date, court_name').in('id', matchIds)
          : Promise.resolve({ data: [] }),
        tournamentIds.length
          ? supabase.from('americano_tournaments').select('id, name').in('id', tournamentIds)
          : Promise.resolve({ data: [] }),
        leagueIds.length
          ? supabase.from('leagues').select('id, name').in('id', leagueIds)
          : Promise.resolve({ data: [] }),
      ]);
      const matchMap = Object.fromEntries((matchesRes.data || []).map((m) => [m.id, m]));
      const tournamentMap = Object.fromEntries((tournamentsRes.data || []).map((t) => [t.id, t]));
      const leagueMap = Object.fromEntries((leaguesRes.data || []).map((l) => [l.id, l]));
      setResultErrorReports(
        rows.map((r) => {
          let entityLabel = r.entity_id;
          if (r.source_type === 'match_2v2') {
            const m = matchMap[r.entity_id];
            entityLabel = m
              ? `2v2 · ${formatEloHistoryDate(m.date)}${m.court_name ? ` · ${m.court_name}` : ''}`
              : `2v2 · ${r.entity_id}`;
          } else if (r.source_type === 'americano') {
            entityLabel = tournamentMap[r.entity_id]?.name || `Americano · ${r.entity_id}`;
          } else if (r.source_type === 'league') {
            entityLabel = leagueMap[r.entity_id]?.name || `Liga · ${r.entity_id}`;
          }
          return {
            ...r,
            reporter: profileMap[r.reporter_id],
            entityLabel,
          };
        }),
      );
    } catch (err) {
      setResultErrorsError(err?.message || 'Kunne ikke hente fejlindberetninger');
      setResultErrorReports([]);
    } finally {
      setResultErrorsLoading(false);
    }
  }, [resultErrorStatusFilter]);

  const refreshActiveAdminTab = useCallback(() => {
    if (activeSubTab === 'users') return fetchUsers();
    if (activeSubTab === 'matches') {
      if (matchSubTab === '2v2') return fetchMatches();
      if (matchSubTab === 'americano') return fetchAmericano();
      return fetchLiga();
    }
    if (activeSubTab === 'reports') return fetchUserReports();
    if (activeSubTab === 'result_errors') return fetchResultErrorReports();
    if (activeSubTab === 'console' || activeSubTab === 'oversigt') return fetchAdminConsole();
    return Promise.resolve();
  }, [activeSubTab, matchSubTab, fetchUsers, fetchMatches, fetchAmericano, fetchLiga,
      fetchUserReports, fetchResultErrorReports]);

  const updateResultErrorReportStatus = async (report, nextStatus) => {
    setResultErrorBusyId(report.id);
    try {
      const { error } = await supabase
        .from('result_error_reports')
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString(),
          resolved_at: nextStatus === 'open' ? null : new Date().toISOString(),
          resolved_by: nextStatus === 'open' ? null : user.id,
        })
        .eq('id', report.id);
      if (error) throw error;
      await fetchResultErrorReports();
      await refreshSubTabBadges();
    } catch (err) {
      await ask({ message: 'Fejl: ' + (err?.message || 'ukendt'), notice: true });
    } finally {
      setResultErrorBusyId(null);
    }
  };

  useEffect(() => {
    if (initialSubTab === 'reports') {
      setActiveSubTab('reports');
    } else if (initialSubTab === 'result_errors') {
      setActiveSubTab('result_errors');
    }
  }, [initialSubTab]);

  useEffect(() => {
    if (activeSubTab === 'users') void fetchUsers();
    else if (activeSubTab === 'matches') {
      if (matchSubTab === '2v2') void fetchMatches();
      else if (matchSubTab === 'americano') void fetchAmericano();
      else void fetchLiga();
    } else if (activeSubTab === 'reports') {
      void fetchUserReports();
    } else if (activeSubTab === 'result_errors') {
      void fetchResultErrorReports();
    } else if (activeSubTab === 'console' || activeSubTab === 'oversigt') {
      // Oversigt og Konsol deler samme data — skift mellem dem uden at genhente
      // hele konsol-datasættet, medmindre det er over 30 sekunder gammelt.
      // "Opdater"-knappen og visibilitychange henter altid (via fetchAdminConsole direkte).
      if (Date.now() - consoleFetchedAtRef.current > 30_000) void fetchAdminConsole();
      if (activeSubTab === 'oversigt') void fetchCampaignEntryCount();
    }
  }, [
    activeSubTab,
    matchSubTab,
    fetchUsers,
    fetchMatches,
    fetchAmericano,
    fetchLiga,
    fetchUserReports,
    fetchResultErrorReports,
  ]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      void refreshActiveAdminTab();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [refreshActiveAdminTab]);

  const toggleAdmin = async (user) => {
    const newRole = user.role === 'admin' ? 'player' : 'admin';
    const displayName = adminDisplayName(user);
    const confirmMsg = user.role === 'admin' 
        ? `Er du sikker på, at du vil fjerne admin-rettigheder fra ${displayName}?`
        : `Vil du give admin-rettigheder til ${displayName}?`;
    
    const ok = await ask({
      message: confirmMsg,
      confirmLabel: user.role === 'admin' ? 'Ja, fjern admin' : 'Ja, gør til admin',
      danger: user.role === 'admin',
    });
    if (!ok) return;

    const { error } = await supabase
      .from('profiles')
      .update({ role: newRole })
      .eq('id', user.id);

    if (error) {
      await ask({ notice: true, title: 'Kunne ikke ændre rolle', message: error.message });
      return;
    }
    fetchUsers();
  };

  const togglePhoneExempt = async (targetUser) => {
    if (!targetUser?.id) return;
    const next = !targetUser.phone_verification_exempt;
    const displayName = adminDisplayName(targetUser);
    const ok = await ask({
      message: next
        ? `Slå telefon-krav fra for ${displayName}? (fx testkonto — kan logge ind uden SMS-bekræftet nummer.)`
        : `Kræv telefon-SMS igen for ${displayName}?`,
      confirmLabel: next ? 'Ja, undtag' : 'Ja, kræv telefon',
    });
    if (!ok) return;

    const { data, error } = await supabase.rpc('admin_set_phone_verification_exempt', {
      p_user_id: targetUser.id,
      p_exempt: next,
    });

    if (error) {
      const msg = String(error.message || '');
      await ask({
        message: msg.includes('admin_set_phone_verification_exempt')
          ? 'DB-funktion mangler: kør supabase/sql/phone_verification_exempt.sql og admin_security_phase3_rpc.sql i Supabase.'
          : `Kunne ikke opdatere: ${msg || 'ukendt fejl'}`,
        notice: true,
      });
      return;
    }
    if (data?.error) {
      await ask({ message: String(data.error), notice: true });
      return;
    }
    fetchUsers();
  };

  // Vinduet med koden er selve spørgsmålet: det siger, hvad der sker, og intet slettes uden koden.
  const deleteUser = (targetUser) => {
    if (!targetUser?.id) return;
    setDeleteTargetUser(targetUser);
    setDeletePin('');
    setDeletePinError('');
    setDeletePinOpen(true);
  };

  const closeDeletePinModal = (force = false) => {
    if (deletePinBusy && !force) return;
    setDeletePinOpen(false);
    setDeleteTargetUser(null);
    setDeletePin('');
    setDeletePinError('');
  };

  const confirmDeleteWithPin = async () => {
    if (!deleteTargetUser?.id) return;
    const pin = digitsOnly(deletePin);
    if (!isSixDigitPin(pin)) {
      setDeletePinError('Koden skal være på 6 tal.');
      return;
    }

    setDeletePinBusy(true);
    setDeletePinError('');
    try {
      // Spillerens kampbilleder skal væk, før kontoen slettes; bagefter kan vi ikke nå filerne.
      // Koden prøves først, så en forkert kode ikke koster nogen deres billeder. En admin kan
      // ikke slettes, så dér røres billederne ikke.
      const photoFiles = deleteTargetUser.role === 'admin'
        ? []
        : await listPlayerPhotoFiles(deleteTargetUser.id).catch(() => []);
      if (photoFiles.length) {
        const { data: pinCheck, error: pinErr } = await supabase.rpc('admin_verify_pin', {
          p_pin: pin,
          p_remember_minutes: ADMIN_PIN_SESSION_MINUTES,
        });
        if (pinErr || !pinCheck?.ok) {
          setDeletePinError(pinCheck?.reason === 'locked' ? 'For mange forkerte forsøg. Vent lidt, og prøv igen.' : pinErr ? 'Koden kunne ikke tjekkes. Prøv igen.' : 'Forkert kode. Prøv igen.');
          return;
        }
        await removeMatchPhotoFiles(photoFiles).catch((err) => console.warn('Kampbilleder blev ikke slettet:', err?.message || err));
      }

      const { data, error } = await supabase.rpc('admin_delete_user', {
        p_user_id: deleteTargetUser.id,
        p_pin: pin,
      });

      if (error) {
        const msg = String(error?.message || '');
        console.warn('admin_delete_user:', msg);
        await ask({
          title: 'Spilleren blev ikke slettet',
          message: 'Der er ikke slettet noget. Prøv igen om lidt.',
          notice: true,
        });
        return;
      }

      if (data?.error) {
        setDeletePinError(String(data.error));
        return;
      }

      // De andre har fået beskeden i appen. Her kommer den også på telefonen.
      void sendMatchNoticePushes(data?.notices);

      const displayName = adminDisplayName(deleteTargetUser);
      if (editingUser?.id === deleteTargetUser.id) closeUserEditor();
      closeDeletePinModal(true);
      await ask({ message: `Spiller slettet: ${displayName}`, notice: true });
      fetchUsers();
    } finally {
      setDeletePinBusy(false);
    }
  };

  const deleteMatch = async ({ id: matchId, status }) => {
    const ok = await ask({
      message: status === 'completed'
        ? 'Slet kampen? Den tæller ikke længere med i spillernes ELO, og de får besked i appen. Det kan ikke fortrydes.'
        : status === 'cancelled'
          ? 'Slet kampen? Det kan ikke fortrydes.'
          : 'Slet kampen? Spillerne får besked om, at den er aflyst. Det kan ikke fortrydes.',
      confirmLabel: 'Ja, slet kamp',
      danger: true,
    });
    if (!ok) return;

    await listMatchPhotoFiles(matchId)
      .then(removeMatchPhotoFiles)
      .catch((err) => console.warn('Kampbilleder blev ikke slettet:', err?.message || err));

    await deleteAndNotify('admin_delete_match', { p_match_id: matchId }, fetchMatches);
  };

  const handleUpdateUser = async (e) => {
    e.preventDefault();
    if (!editingUser || editingUserSaving) return;

    // Kun det, admin faktisk har ændret, sendes. Før blev ELO skrevet igen ved hver
    // gemning, så en kamp afsluttet imens blev rullet tilbage, og et tomt felt gav ELO 100.
    const before = editingUserOverview || {};
    const changed = (key) => String(editingUser[key] ?? '').trim() !== String(before[key] ?? '').trim();
    const eloChanged = changed('elo_rating');
    const americanoEloChanged = changed('americano_elo_rating');
    const exemptChanged =
      (editingUser.phone_verification_exempt === true) !== (before.phone_verification_exempt === true);
    const newElo = parseAdminEloInput(editingUser.elo_rating);
    const newAmericanoElo = parseAdminEloInput(editingUser.americano_elo_rating);
    if ((eloChanged && newElo == null) || (americanoEloChanged && newAmericanoElo == null)) {
      await ask({ message: 'ELO skal være et helt tal på mindst 100.', notice: true });
      return;
    }

    try {
      setEditingUserSaving(true);
      const { error: profErr } = await supabase
        .from('profiles')
        .update({
          full_name: toPersonNameCase(editingUser.full_name) || editingUser.full_name,
          name: toPersonNameCase(editingUser.full_name) || editingUser.full_name,
          // Et tomt niveau skal blive ved med at være tomt, ikke 0.
          level: editingUser.level == null || editingUser.level === '' ? null : Number(editingUser.level),
          play_style: editingUser.play_style,
          area: editingUser.area,
          bio: editingUser.bio,
          court_side: editingUser.court_side,
          is_banned: editingUser.is_banned,
          ban_reason: editingUser.ban_reason
        })
        .eq('id', editingUser.id);

      if (profErr) throw profErr;

      if (eloChanged) {
        const { error: eloErr } = await supabase
          .rpc('admin_adjust_elo', { p_user_id: editingUser.id, p_new_elo: newElo });
        if (eloErr) throw eloErr;
      }

      if (americanoEloChanged) {
        const { error: americanoEloErr } = await supabase
          .rpc('admin_adjust_americano_elo', { p_user_id: editingUser.id, p_new_elo: newAmericanoElo });
        if (americanoEloErr) throw americanoEloErr;
      }

      if (exemptChanged) {
        const { data: exemptData, error: exemptRpcErr } = await supabase.rpc(
          'admin_set_phone_verification_exempt',
          {
            p_user_id: editingUser.id,
            p_exempt: editingUser.phone_verification_exempt === true,
          },
        );
        if (exemptRpcErr) throw exemptRpcErr;
        if (exemptData?.error) throw new Error(String(exemptData.error));
      }

      closeUserEditor();
      setTimeout(() => fetchUsers(), 300);
      await ask({ message: 'Spilleren er gemt.', notice: true });
    } catch (err) {
      await ask({ message: 'Fejl ved opdatering: ' + (err.message || 'Ukendt fejl'), notice: true });
    } finally {
      setEditingUserSaving(false);
    }
  };

  const requestSort = (key) => {
    setSortConfig((nu) => nextSortConfig(nu, key));
  };

  const sortedUsers = useMemo(
    () => sortAdminUsers(users, sortConfig, adminDisplayName),
    [users, sortConfig],
  );

  const userCounts = countAdminUsers(users, playedIds);
  const filteredUsers = filterAdminUsers(sortedUsers, userFilter, playedIds).filter((u) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      adminDisplayName(u).toLowerCase().includes(q) ||
      String(u.name || '').toLowerCase().includes(q) ||
      String(u.email || '').toLowerCase().includes(q)
    );
  });

  const filteredFlags = useMemo(
    () =>
      filterRatingAdminFlags(ratingFlags, {
        flagSearch,
        flagStatusFilter,
        flagSourceFilter,
        flagSeverityFilter,
      }),
    [ratingFlags, flagSearch, flagStatusFilter, flagSourceFilter, flagSeverityFilter],
  );

  const statusLabelDa = (status) => {
    if (status === 'open') return 'Åben';
    if (status === 'reviewed') return 'Gennemgået';
    if (status === 'closed') return 'Lukket';
    return status || 'Ukendt';
  };

  const severityLabelDa = (severity) => {
    if (severity === 'high') return 'Høj';
    if (severity === 'medium') return 'Mellem';
    if (severity === 'low') return 'Lav';
    return severity || 'Ukendt';
  };

  const updateFlag = async (flag, nextStatus) => {
    if (!flag?.id) return;
    const note = String(flagNotes[flag.id] || '').trim();
    setFlagBusyId(flag.id);
    try {
      const updates = buildRatingFlagStatusUpdate(nextStatus, {
        userId: user?.id || null,
        note,
      });

      const { error } = await supabase
        .from('rating_admin_flags')
        .update(updates)
        .eq('id', flag.id);
      if (error) {
        await ask({ message: 'Advarslen blev ikke gemt. Prøv igen.', notice: true });
        return;
      }
      await fetchAdminConsole();
      await refreshSubTabBadges();
      if (nextStatus !== 'open') {
        setExpandedFlags((prev) => ({ ...prev, [flag.id]: false }));
      }
    } finally {
      setFlagBusyId(null);
    }
  };

  const filteredMatches = useMemo(
    () => sortAndFilterAdminMatches(matches, '2v2', matchStatusFilter),
    [matches, matchStatusFilter],
  );
  const pendingConfirmCount = useMemo(
    () => matches.filter(adminMatchHasPendingResult).length,
    [matches],
  );
  const filteredAmericano = useMemo(
    () => sortAndFilterAdminMatches(americanoTournaments, 'americano', matchStatusFilter),
    [americanoTournaments, matchStatusFilter],
  );
  const filteredLiga = useMemo(
    () => sortAndFilterAdminMatches(ligaLeagues, 'liga', matchStatusFilter),
    [ligaLeagues, matchStatusFilter],
  );

  /** Oversigtens KPI-kort — hvert kort hopper til sin under-fane. */
  const oversigtKpiCards = useMemo(() => [
    {
      key: 'players',
      label: 'Spillere',
      value: consoleStats.totalPlayers,
      footer: `${consoleStats.bannedPlayers} udelukket`,
      target: 'users',
      filter: 'all',
    },
    {
      key: 'new',
      label: 'Nye spillere',
      value: consoleStats.newPlayers30d,
      footer: `sidste ${ADMIN_RECENT_DAYS} dage, ${consoleStats.newPlayers7d} den sidste uge`,
      target: 'users',
      filter: 'new',
    },
    {
      key: 'active',
      label: 'Aktive spillere',
      value: consoleStats.activePlayers30d,
      footer: `har brugt appen de sidste ${ADMIN_RECENT_DAYS} dage`,
      target: 'users',
      filter: 'active',
    },
    {
      key: 'neverPlayed',
      label: 'Aldrig spillet',
      value: consoleStats.neverPlayed ?? '–',
      footer: `ud af ${consoleStats.totalPlayers} spillere`,
      target: 'users',
      filter: 'never_played',
    },
    {
      key: 'matches',
      label: 'Kampe i gang',
      value: consoleStats.inProgressMatches,
      footer: `${consoleStats.openMatches} ${consoleStats.openMatches === 1 ? 'åben' : 'åbne'}, ${consoleStats.completedMatches24h} spillet det sidste døgn`,
      target: 'matches',
    },
    {
      key: 'tournaments',
      label: 'Aktive turneringer',
      value: consoleStats.americanoActive,
      footer: `${consoleStats.americanoOpen} ${consoleStats.americanoOpen === 1 ? 'åben' : 'åbne'}, ${consoleStats.americanoCompleted7d} spillet den sidste uge`,
      target: 'matches',
    },
    {
      key: 'reports',
      label: 'Anmeldelser',
      value: subTabBadges.reports || 0,
      footer: 'af spillere',
      alert: (subTabBadges.reports || 0) > 0,
      target: 'reports',
    },
    {
      key: 'resultErrors',
      label: 'Fejl i resultater',
      value: subTabBadges.resultErrors || 0,
      footer: `${consoleStats.pendingResults} venter på bekræftelse`,
      alert: (subTabBadges.resultErrors || 0) > 0,
      target: 'result_errors',
    },
    {
      key: 'flags',
      label: 'Advarsler',
      value: consoleStats.openFlags,
      footer: `${consoleStats.highFlags} med høj risiko`,
      alert: consoleStats.openFlags > 0,
      target: 'console',
    },
  ], [consoleStats, subTabBadges]);

  const adminSubTabPills = useMemo(
    () =>
      ADMIN_SUB_TABS.map((t) => {
        const Icon = t.icon;
        const badgeCount = subTabBadges[t.badgeKey] || 0;
        return {
          id: t.id,
          label: (
            <>
              <Icon size={16} aria-hidden />
              {isMobile ? t.shortLabel : t.label}
              {badgeCount > 0 ? (
                <span className="pm-admin-fane-tal" aria-label={`${badgeCount} venter`}>{badgeCount > 9 ? '9+' : badgeCount}</span>
              ) : null}
            </>
          ),
        };
      }),
    [isMobile, subTabBadges],
  );

  const matchTypePills = [
    { id: '2v2', label: '2v2' },
    { id: 'americano', label: 'Americano/Mexicano' },
    { id: 'liga', label: 'Liga' },
  ];

  const matchStatusPills = [
    // Kun 2v2-kampe kan stå som aflyst.
    ...ADMIN_MATCH_STATUS_FILTERS.filter((f) => f.id !== 'cancelled' || matchSubTab === '2v2')
      .map((f) => ({ id: f.id, label: f.label })),
    ...(matchSubTab === '2v2' && pendingConfirmCount > 0
      ? [{ id: 'pending_confirm', label: `Venter (${pendingConfirmCount})` }]
      : []),
  ];

  const reportStatusPills = [
    { id: 'open', label: 'Åbne' },
    { id: 'reviewed', label: 'Gennemgået' },
    { id: 'dismissed', label: 'Afvist' },
    { id: 'all', label: 'Alle' },
  ];

  const resultErrorStatusPills = [
    { id: 'open', label: 'Åbne' },
    { id: 'resolved', label: 'Løst' },
    { id: 'dismissed', label: 'Afvist' },
    { id: 'all', label: 'Alle' },
  ];

  return (
    <div className="pm-admin-page">
      <ScreenHeader title="Admin" back="mobile" />
      <div className="pm-admin-faner" data-no-swipe-back>
        <PillTabs tabs={adminSubTabPills} value={activeSubTab} onChange={setActiveSubTab} ariaLabel="Admin sektion" size="md" />
      </div>

      {activeSubTab === 'oversigt' ? (
        <div className="pm-admin-overview">
          <div className="pm-admin-top">
            <h2>Oversigt</h2>
            <RefreshButton onClick={() => { void fetchAdminConsole(); }} busy={consoleLoading} />
          </div>

          <div className="pm-admin-kpi-grid">
            {oversigtKpiCards.map((card) => (
              <button
                key={card.key}
                type="button"
                className={card.alert ? 'pm-admin-kpi pm-admin-kpi--roed' : 'pm-admin-kpi'}
                onClick={() => {
                  if (card.filter) {
                    setUserFilter(card.filter);
                    setSearch('');
                    if (card.filter === 'new') setSortConfig({ key: 'created_at', direction: 'desc' });
                  }
                  setActiveSubTab(card.target);
                }}
              >
                <span>{card.label}</span>
                <b>{card.value}</b>
                <small>{card.footer}</small>
              </button>
            ))}
          </div>

          <AdminMailReturnsCard />

          <section className="pm-admin-kort">
            <header className="pm-admin-kort-top"><h2>De første 200: lodtrækning</h2></header>
            <p className="pm-admin-stille">
              {campaignDrawStatus
                ? `${formatCampaignSpotsLabel(campaignDrawStatus)} deltagere`
                : campaignExportCount != null
                  ? `${campaignExportCount} deltagere registreret`
                  : 'Hent listen over deltagere, før der trækkes lod.'}
            </p>
            {campaignDrawStatus?.draw_completed ? (
              <p className="pm-admin-vinder">
                Vinder: {campaignDrawStatus.winner_name || 'Spiller'} (lod {campaignDrawStatus.winner_entry_number})
                {campaignDrawStatus.drawn_by_name ? ` · trukket af ${campaignDrawStatus.drawn_by_name}` : ''}
              </p>
            ) : campaignDrawStatus?.can_draw && !campaignDrawStatus?.is_full ? (
              <p className="pm-admin-stille">Der er stadig ledige pladser. Du kan godt trække lod alligevel.</p>
            ) : null}
            {campaignExportError ? <p className="pm-admin-error-msg">{campaignExportError}</p> : null}
            {campaignDrawError ? <p className="pm-admin-error-msg">{campaignDrawError}</p> : null}
            <div className="pm-admin-knapper">
              <button
                type="button"
                className="pm-knap pm-knap--kant pm-knap--lille"
                onClick={() => void exportCampaignEntries()}
                disabled={campaignExportLoading || campaignDrawLoading}
              >
                {campaignExportLoading ? 'Henter…' : 'Hent listen'}
              </button>
              <button
                type="button"
                className="pm-knap pm-knap--lille"
                onClick={() => void drawCampaignWinner()}
                disabled={
                  campaignDrawLoading
                  || campaignExportLoading
                  || campaignDrawStatus?.draw_completed
                  || campaignDrawStatus?.can_draw === false
                }
              >
                {campaignDrawLoading
                  ? 'Trækker lod…'
                  : campaignDrawStatus?.draw_completed
                    ? 'Der er trukket lod'
                    : 'Træk lod'}
              </button>
            </div>
          </section>

          <AdminAuditLogPanel
            title="Seneste aktivitet"
            emptyText="Ingen aktivitet endnu."
            loading={consoleLoading}
            error={auditLogError}
            entries={auditLog}
            limit={8}
            onSeeAll={() => setActiveSubTab('console')}
          />
        </div>
      ) : activeSubTab === 'users' ? (
        <>
          <div className="pm-admin-top pm-admin-soeg">
            <label>
              <Search size={18} aria-hidden />
              <input
                type="search"
                className="pm-vindue-field"
                placeholder="Navn eller mail"
                aria-label="Søg på navn eller mail"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <RefreshButton onClick={() => { void fetchUsers(); }} busy={loading} />
          </div>

          <PillTabs
            tabs={ADMIN_USER_FILTERS.map((f) => ({ id: f.id, label: userCounts[f.id] == null ? f.label : `${f.label} ${userCounts[f.id]}` }))}
            value={userFilter}
            onChange={setUserFilter}
            ariaLabel="Vis spillere"
            className="pm-pill-tabs--fill pm-admin-filter"
          />

          <div className="pm-admin-sorter" role="group" aria-label="Sortér efter" data-no-swipe-back>
            {[['full_name', 'Navn'], ['elo_rating', 'ELO'], ['role', 'Rolle'], ['created_at', 'Oprettet']].map(([key, label]) => (
              <button key={key} type="button" aria-pressed={sortConfig.key === key} onClick={() => requestSort(key)}>
                {label}
                {sortConfig.key !== key ? null : sortConfig.direction === 'asc'
                  ? <ChevronUp size={16} role="img" aria-label="stigende" />
                  : <ChevronDown size={16} role="img" aria-label="faldende" />}
              </button>
            ))}
          </div>

          {usersError ? (
            <ErrorState title="Spillerne kunne ikke hentes" onRetry={() => { void fetchUsers(); }} />
          ) : filteredUsers.length === 0 ? (
            loading
              ? <div className="pm-vindue-ghost" role="status" aria-label="Henter spillere" />
              : <EmptyState title="Ingen spillere" copy={search.trim() ? 'Ingen passer til søgningen.' : 'Der er ingen spillere her.'} />
          ) : (
            <div className="pm-admin-spillere">
              {filteredUsers.map((u) => (
                <article key={u.id} className="pm-admin-kort">
                  <div className="pm-admin-spiller">
                    <AvatarCircle avatar={u.avatar || '🎾'} name={u.full_name || u.name} size={44} style={{ background: 'var(--pm-surface-muted)' }} />
                    <div>
                      <h2>{adminDisplayName(u)}</h2>
                      <p>{u.email}</p>
                      <p className="pm-admin-user-created">Oprettet {formatSignupDateDa(u.created_at)}</p>
                    </div>
                    <p className="pm-admin-elo"><b>{u.elo_rating || 1000}</b> ELO</p>
                  </div>
                  {u.role === 'admin' || u.is_banned || u.phone_verification_exempt ? (
                    <div className="pm-admin-maerker">
                      {u.role === 'admin' ? <Status tone="blaa">Admin</Status> : null}
                      {u.is_banned ? <Status tone="roed">Udelukket</Status> : null}
                      {u.phone_verification_exempt ? <Status>Kræver ikke SMS</Status> : null}
                    </div>
                  ) : null}
                  <div className="pm-admin-knapper">
                    <button type="button" onClick={() => { void openUserEditor(u); }} className="pm-knap pm-knap--kant pm-knap--lille">
                      Ret spiller
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePhoneExempt(u)}
                      className="pm-admin-ikon"
                      aria-pressed={Boolean(u.phone_verification_exempt)}
                      aria-label={u.phone_verification_exempt ? `Kræv SMS af ${adminDisplayName(u)}` : `Undtag ${adminDisplayName(u)} fra SMS`}
                      title={u.phone_verification_exempt ? 'Kræv SMS' : 'Undtag fra SMS (testkonto)'}
                    >
                      <Smartphone size={20} aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleAdmin(u)}
                      className="pm-admin-ikon"
                      aria-pressed={u.role === 'admin'}
                      aria-label={u.role === 'admin' ? `Fjern ${adminDisplayName(u)} som admin` : `Gør ${adminDisplayName(u)} til admin`}
                      title={u.role === 'admin' ? 'Fjern som admin' : 'Gør til admin'}
                    >
                      <ShieldCheck size={20} aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteUser(u)}
                      className="pm-admin-ikon pm-admin-ikon--roed"
                      aria-label={`Slet ${adminDisplayName(u)}`}
                      title="Slet spiller"
                    >
                      <Trash2 size={20} aria-hidden />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      ) : activeSubTab === 'matches' ? (
        <div>
          <div className="pm-admin-top">
            <h2>Kampe</h2>
            <RefreshButton onClick={() => { void refreshActiveAdminTab(); }} busy={loading || editMatchLoading} />
          </div>

          {pendingConfirmCount > 0 ? (
            <button
              type="button"
              className="pm-admin-besked"
              onClick={() => {
                setMatchSubTab('2v2');
                setMatchStatusFilter('pending_confirm');
              }}
            >
              <AlertCircle size={20} aria-hidden />
              <span>
                <b>{pendingConfirmCount} kampresultat{pendingConfirmCount > 1 ? 'er' : ''} venter på bekræftelse</b>
                Tryk for at se kun de kampe.
              </span>
              <ChevronRight size={20} aria-hidden />
            </button>
          ) : null}

          <PillTabs
            tabs={matchTypePills}
            value={matchSubTab}
            onChange={(id) => {
              setMatchSubTab(id);
              setMatchStatusFilter('all');
            }}
            ariaLabel="Slags kamp"
            className="pm-pill-tabs--fill pm-admin-filter"
          />

          <PillTabs
            tabs={matchStatusPills}
            value={matchStatusFilter}
            onChange={setMatchStatusFilter}
            ariaLabel="Status"
            className="pm-pill-tabs--fill pm-admin-filter"
          />

          <div className="pm-admin-liste">
            {matchSubTab === 'americano' ? (
              <ListState error={matchesError} loading={loading} count={filteredAmericano.length} empty="Der er ingen Americano/Mexicano her." onRetry={() => { void refreshActiveAdminTab(); }}>
                {filteredAmericano.map((t) => {
                  const done = t.status === 'completed';
                  const playing = t.status === 'playing' || t.status === 'active';
                  return (
                    <AdminRow
                      key={t.id}
                      title={t.name}
                      meta={[formatEloHistoryDate(t.tournament_date || t.created_at)]}
                      status={<Status tone={playing ? 'groen' : done ? '' : 'blaa'}>{done ? 'Afsluttet' : playing ? 'I gang' : 'Åben'}</Status>}
                      onEdit={done ? () => setEditAmericanoTarget(t) : null}
                      editLabel="Ret resultater"
                      onDelete={() => deleteAmericano(t)}
                      deleteLabel={`Slet ${t.name}`}
                    />
                  );
                })}
              </ListState>
            ) : matchSubTab === 'liga' ? (
              <ListState error={matchesError} loading={loading} count={filteredLiga.length} empty="Der er ingen ligaer her." onRetry={() => { void refreshActiveAdminTab(); }}>
                {filteredLiga.map((l) => {
                  const done = l.status === 'completed';
                  const playing = l.status === 'active';
                  return (
                    <AdminRow
                      key={l.id}
                      title={l.name}
                      meta={[
                        `${l.team_count} hold`,
                        playing ? `Runde ${l.current_round}${l.total_rounds ? ` af ${l.total_rounds}` : ''}` : '',
                        l.start_date ? `${formatEloHistoryDate(l.start_date)}${l.end_date ? ` til ${formatEloHistoryDate(l.end_date)}` : ''}` : '',
                      ]}
                      status={<Status tone={playing ? 'groen' : done ? '' : 'blaa'}>{done ? 'Afsluttet' : playing ? 'I gang' : 'Åben'}</Status>}
                      onEdit={playing || done ? () => setEditLigaTarget(l) : null}
                      editLabel="Ret resultater"
                      onDelete={() => deleteLiga(l)}
                      deleteLabel={`Slet ${l.name}`}
                    />
                  );
                })}
              </ListState>
            ) : (
              <ListState error={matchesError} loading={loading} count={filteredMatches.length} empty="Der er ingen kampe her." onRetry={() => { void refreshActiveAdminTab(); }}>
                {filteredMatches.map((m) => {
                  const players = m.match_players || [];
                  const team1 = teamLine(players.filter((p) => p.team === 1));
                  const team2 = teamLine(players.filter((p) => p.team === 2));
                  const confirmedResult = (m.match_results || []).find((r) => r.confirmed) || null;
                  const pendingResult = (m.match_results || []).find((r) => !r.confirmed) || null;
                  const result = confirmedResult || pendingResult;
                  const sets = result ? setsFromMatchResult(result) : [];
                  return (
                    <AdminRow
                      key={m.id}
                      title={m.date ? `${formatEloHistoryDate(m.date)}${m.time ? ` kl. ${String(m.time).slice(0, 5)}` : ''}` : 'Uden dato'}
                      meta={[
                        m.court_name || 'Ukendt bane',
                        `oprettet ${formatEloHistoryDate(m.created_at)}`,
                        sets.length === 0 && result?.score_display ? `resultat ${result.score_display}` : '',
                      ]}
                      status={pendingResult && !confirmedResult
                        ? <Status tone="roed">Venter på bekræftelse</Status>
                        : <Status tone={m.status === 'in_progress' ? 'groen' : m.status === 'open' ? 'blaa' : ''}>{adminMatchStatusLabel(m.status)}</Status>}
                      onEdit={m.status === 'completed' && confirmedResult ? () => { void openMatchResultEditor(m.id); } : null}
                      editLabel="Ret resultat"
                      editBusy={editMatchLoading}
                      onDelete={() => deleteMatch(m)}
                      deleteLabel="Slet kampen"
                    >
                      <ResultatTavle
                        team1={team1 || 'Ingen spillere endnu'}
                        team2={team2 || 'Ingen spillere endnu'}
                        sets={sets}
                        winner={result?.match_winner}
                      />
                    </AdminRow>
                  );
                })}
              </ListState>
            )}
          </div>
          {editMatchTarget ? (
            <AdminMatchResultEditor
              match={editMatchTarget.match}
              matchResult={editMatchTarget.matchResult}
              players={editMatchTarget.players}
              onClose={() => setEditMatchTarget(null)}
              onSaved={() => {
                setEditMatchTarget(null);
                void fetchMatches();
                void refreshSubTabBadges();
              }}
            />
          ) : null}
          {editAmericanoTarget ? (
            <AdminAmericanoResultEditor
              tournament={editAmericanoTarget}
              onClose={() => setEditAmericanoTarget(null)}
              onSaved={() => {
                setEditAmericanoTarget(null);
                void fetchAmericano();
                void refreshSubTabBadges();
              }}
            />
          ) : null}
          {editLigaTarget ? (
            <AdminLeagueResultEditor
              league={editLigaTarget}
              onClose={() => setEditLigaTarget(null)}
              onSaved={() => {
                void fetchLiga();
                void refreshSubTabBadges();
              }}
            />
          ) : null}
        </div>
      ) : activeSubTab === 'reports' ? (
        <div>
          <div className="pm-admin-top">
            <h2>Anmeldelser af spillere</h2>
            <RefreshButton onClick={() => { void fetchUserReports(); }} busy={reportsLoading} />
          </div>
          <PillTabs tabs={reportStatusPills} value={reportStatusFilter} onChange={setReportStatusFilter} ariaLabel="Status" className="pm-pill-tabs--fill pm-admin-filter" />
          <div className="pm-admin-liste">
            <ListState error={reportsError} loading={reportsLoading} count={reportsLoading ? 0 : userReports.length} empty="Der er ingen anmeldelser her." onRetry={() => { void fetchUserReports(); }}>
              {userReports.map((report) => (
                <article key={report.id} className="pm-admin-kort">
                  <div className="pm-admin-raekke">
                    <div>
                      <h3>{adminDisplayName(report.reported)}</h3>
                      <p>{reportReasonLabel(report.reason)}{report.context && report.context !== 'dm' ? '' : ' i en besked'}</p>
                    </div>
                    <Status tone={report.status === 'open' ? 'roed' : report.status === 'reviewed' ? 'groen' : ''}>
                      {report.status === 'open' ? 'Åben' : report.status === 'reviewed' ? 'Gennemgået' : 'Afvist'}
                    </Status>
                  </div>
                  {report.details ? <blockquote>{report.details}</blockquote> : null}
                  <p className="pm-admin-stille">Anmeldt af {adminDisplayName(report.reporter)}, {formatDateTimeDa(report.created_at)}</p>
                  <div className="pm-admin-knapper">
                    {report.context === 'dm' || !report.context ? (
                      <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" onClick={() => setDmViewerReport(report)}>Se samtalen</button>
                    ) : null}
                    <button
                      type="button"
                      className="pm-knap pm-knap--kant pm-knap--lille"
                      onClick={() => {
                        void openUserEditor({
                          id: report.reported_id,
                          full_name: report.reported?.full_name,
                          name: report.reported?.name,
                          email: report.reported?.email,
                        });
                      }}
                    >
                      Åbn spilleren
                    </button>
                    {report.status !== 'reviewed' ? (
                      <button type="button" className="pm-knap pm-knap--lille" disabled={reportBusyId === report.id} onClick={() => { void updateUserReportStatus(report, 'reviewed'); }}>Gennemgået</button>
                    ) : null}
                    {report.status !== 'dismissed' ? (
                      <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" disabled={reportBusyId === report.id} onClick={() => { void updateUserReportStatus(report, 'dismissed'); }}>Afvis</button>
                    ) : null}
                    {report.status !== 'open' ? (
                      <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" disabled={reportBusyId === report.id} onClick={() => { void updateUserReportStatus(report, 'open'); }}>Genåbn</button>
                    ) : null}
                  </div>
                </article>
              ))}
            </ListState>
          </div>
        </div>
      ) : activeSubTab === 'result_errors' ? (
        <div>
          <div className="pm-admin-top">
            <h2>Fejl i resultater</h2>
            <RefreshButton onClick={() => { void fetchResultErrorReports(); }} busy={resultErrorsLoading} />
          </div>
          <p className="pm-admin-stille">
            Den, der oprettede kampen, kan melde en fejl i op til 24 timer. Du retter selve resultatet under Kampe.
          </p>
          <PillTabs tabs={resultErrorStatusPills} value={resultErrorStatusFilter} onChange={setResultErrorStatusFilter} ariaLabel="Status" className="pm-pill-tabs--fill pm-admin-filter" />
          <div className="pm-admin-liste">
            <ListState error={resultErrorsError} loading={resultErrorsLoading} count={resultErrorsLoading ? 0 : resultErrorReports.length} empty="Der er ingen meldte fejl her." onRetry={() => { void fetchResultErrorReports(); }}>
              {resultErrorReports.map((report) => (
                <article key={report.id} className="pm-admin-kort">
                  <div className="pm-admin-raekke">
                    <div>
                      <h3>{report.entityLabel}</h3>
                      <p>{resultErrorSourceLabel(report.source_type)} · {resultErrorReasonLabel(report.reason)}</p>
                    </div>
                    <Status tone={report.status === 'open' ? 'roed' : report.status === 'resolved' ? 'groen' : ''}>
                      {report.status === 'open' ? 'Åben' : report.status === 'resolved' ? 'Løst' : 'Afvist'}
                    </Status>
                  </div>
                  {report.details ? <blockquote>{report.details}</blockquote> : null}
                  <p className="pm-admin-stille">
                    Meldt af {adminDisplayName(report.reporter)}, {formatDateTimeDa(report.created_at)}
                    {report.entity_completed_at ? `. Spillet færdig ${formatDateTimeDa(report.entity_completed_at)}` : ''}
                  </p>
                  <div className="pm-admin-knapper">
                    <button
                      type="button"
                      className="pm-knap pm-knap--kant pm-knap--lille"
                      onClick={() => {
                        setActiveSubTab('matches');
                        if (report.source_type === 'match_2v2') setMatchSubTab('2v2');
                        else if (report.source_type === 'americano') setMatchSubTab('americano');
                        else setMatchSubTab('liga');
                      }}
                    >
                      Gå til Kampe
                    </button>
                    {report.status !== 'resolved' ? (
                      <button type="button" className="pm-knap pm-knap--lille" disabled={resultErrorBusyId === report.id} onClick={() => updateResultErrorReportStatus(report, 'resolved')}>Løst</button>
                    ) : null}
                    {report.status !== 'dismissed' ? (
                      <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" disabled={resultErrorBusyId === report.id} onClick={() => updateResultErrorReportStatus(report, 'dismissed')}>Afvis</button>
                    ) : null}
                    {report.status !== 'open' ? (
                      <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" disabled={resultErrorBusyId === report.id} onClick={() => updateResultErrorReportStatus(report, 'open')}>Genåbn</button>
                    ) : null}
                  </div>
                </article>
              ))}
            </ListState>
          </div>
        </div>
      ) : (
        <div className="pm-admin-overview">
          <div className="pm-admin-top">
            <h2>Admin-konsol</h2>
            <RefreshButton onClick={() => { void fetchAdminConsole(); }} busy={consoleLoading} />
          </div>

          <section className="pm-admin-kort pm-admin-tal">
            <header className="pm-admin-kort-top"><h2>Tal lige nu</h2></header>
            <dl>
              <div><dt>Spillere</dt><dd>{consoleStats.totalPlayers} i alt, {consoleStats.bannedPlayers} udelukket</dd></div>
              <div><dt>2v2-kampe</dt><dd>{consoleStats.openMatches} åbne, {consoleStats.inProgressMatches} i gang, {consoleStats.completedMatches24h} spillet det sidste døgn</dd></div>
              <div><dt>Americano/Mexicano</dt><dd>{consoleStats.americanoOpen} åbne, {consoleStats.americanoActive} i gang, {consoleStats.americanoCompleted7d} spillet den sidste uge</dd></div>
              <div><dt>Resultater</dt><dd>{consoleStats.pendingResults} venter på bekræftelse</dd></div>
              <div><dt>Åbne advarsler</dt><dd>{consoleStats.openFlags}, heraf {consoleStats.highFlags} med høj risiko</dd></div>
            </dl>
          </section>

          <section className="pm-admin-kort">
            <header className="pm-admin-kort-top">
              <h2>ELO-advarsler</h2>
              <span>{consoleLoading ? 'Henter…' : `${filteredFlags.length} af ${ratingFlags.length}`}</span>
            </header>
            <p className="pm-admin-stille">Kommer, når et resultat eller en ELO ser usædvanlig ud.</p>

            <div className="pm-admin-filtre">
              <input
                type="search"
                className="pm-vindue-field"
                placeholder="Søg i årsag, data, kamp-id"
                aria-label="Søg i advarslerne"
                value={flagSearch}
                onChange={(e) => setFlagSearch(e.target.value)}
              />
              <select className="pm-vindue-field" aria-label="Status" value={flagStatusFilter} onChange={(e) => setFlagStatusFilter(e.target.value)}>
                <option value="open">Kun åbne</option>
                <option value="reviewed">Gennemgået</option>
                <option value="closed">Lukket</option>
                <option value="all">Alle status</option>
              </select>
              <select className="pm-vindue-field" aria-label="Alvorlighed" value={flagSeverityFilter} onChange={(e) => setFlagSeverityFilter(e.target.value)}>
                <option value="all">Alle alvorlighedsgrader</option>
                <option value="high">Høj</option>
                <option value="medium">Mellem</option>
                <option value="low">Lav</option>
              </select>
              <select className="pm-vindue-field" aria-label="Slags kamp" value={flagSourceFilter} onChange={(e) => setFlagSourceFilter(e.target.value)}>
                <option value="all">Alle slags kampe</option>
                <option value="2v2">2v2</option>
                <option value="americano">Americano/Mexicano</option>
              </select>
            </div>

            {consoleError ? <p className="pm-vindue-error" role="alert">{consoleError}</p> : null}
            {!consoleError && filteredFlags.length === 0 ? (
              <p className="pm-admin-stille">Ingen advarsler med det filter.</p>
            ) : null}

            {!consoleError && filteredFlags.map((flag) => {
              const explanation = explainRatingAdminFlag(flag);
              const expanded = !!expandedFlags[flag.id];
              const hasReviewMeta = flag.reviewed_at || flag.reviewed_by || flag.review_note;
              return (
                <article key={flag.id} className="pm-admin-advarsel">
                  <h3>{explanation.title || 'Ukendt årsag'}</h3>
                  <p>{explanation.description}</p>
                  <p className="pm-admin-stille">
                    {[formatDateTimeDa(flag.created_at), flag.source === '2v2' ? '2v2' : flag.source === 'americano' ? 'Americano/Mexicano' : ''].filter(Boolean).join(' · ')}
                  </p>
                  <div className="pm-admin-maerker">
                    <Status tone={flag.status === 'open' ? 'roed' : flag.status === 'reviewed' ? 'groen' : ''}>{statusLabelDa(flag.status)}</Status>
                    <Status tone={flag.severity === 'high' ? 'roed' : flag.severity === 'medium' ? 'gul' : ''}>{severityLabelDa(flag.severity)} risiko</Status>
                  </div>
                  <div className="pm-admin-knapper">
                    <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" aria-expanded={expanded} onClick={() => setExpandedFlags((prev) => ({ ...prev, [flag.id]: !prev[flag.id] }))}>
                      {expanded ? 'Skjul' : 'Detaljer'}
                    </button>
                    {flag.status !== 'reviewed' ? (
                      <button type="button" className="pm-knap pm-knap--lille" disabled={flagBusyId === flag.id} onClick={() => { void updateFlag(flag, 'reviewed'); }}>Gennemgået</button>
                    ) : null}
                    {flag.status !== 'closed' ? (
                      <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" disabled={flagBusyId === flag.id} onClick={() => { void updateFlag(flag, 'closed'); }}>Luk</button>
                    ) : null}
                    {flag.status !== 'open' ? (
                      <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" disabled={flagBusyId === flag.id} onClick={() => { void updateFlag(flag, 'open'); }}>Genåbn</button>
                    ) : null}
                  </div>

                  {expanded ? (
                    <div className="pm-admin-tal pm-admin-advarsel-mere">
                      <p><strong>Forslag:</strong> {explanation.suggestion}</p>
                      <dl>
                        {flag.match_id ? <div><dt>Kamp:</dt><dd>{flag.match_id}</dd></div> : null}
                        {flag.tournament_id ? <div><dt>Americano/Mexicano:</dt><dd>{flag.tournament_id}</dd></div> : null}
                        <div><dt>Teknisk kode:</dt><dd>{explanation.technicalReason || '-'}</dd></div>
                        {hasReviewMeta ? (
                          <>
                            <div><dt>Gennemgået af:</dt><dd>{reviewerMap[flag.reviewed_by] || '-'}</dd></div>
                            <div><dt>Gennemgået tid:</dt><dd>{formatDateTimeDa(flag.reviewed_at)}</dd></div>
                          </>
                        ) : null}
                      </dl>
                      <label>
                        <span className="pm-vindue-label">Note</span>
                        <textarea
                          className="pm-vindue-field"
                          value={flagNotes[flag.id] ?? flag.review_note ?? ''}
                          onChange={(e) => setFlagNotes((prev) => ({ ...prev, [flag.id]: e.target.value }))}
                          placeholder="Hvad fandt du ud af?"
                        />
                      </label>
                      <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" disabled={flagBusyId === flag.id} onClick={() => { void updateFlag(flag, flag.status || 'open'); }}>Gem note</button>
                      <span className="pm-vindue-label">Datafelt</span>
                      <pre>{JSON.stringify(flag.payload || {}, null, 2)}</pre>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </section>

          <AdminAuditLogPanel
            title="Admin-log"
            emptyText="Ingen logposter endnu."
            loading={consoleLoading}
            error={auditLogError}
            entries={auditLog}
          />
        </div>
      )}
      <AdminUserEditModal
        open={Boolean(editingUser) || editingUserLoading}
        loading={editingUserLoading}
        saving={editingUserSaving}
        user={editingUser}
        profileOverview={editingUserOverview}
        formatDateTime={formatDateTimeDa}
        onClose={closeUserEditor}
        onChange={setEditingUser}
        onSubmit={handleUpdateUser}
      />
      <AdminReportDmViewer
        open={!!dmViewerReport}
        onClose={() => setDmViewerReport(null)}
        report={dmViewerReport}
        reporterName={dmViewerReport ? adminDisplayName(dmViewerReport.reporter) : ''}
        reportedName={dmViewerReport ? adminDisplayName(dmViewerReport.reported) : ''}
      />
      <AppModal
        open={deletePinOpen}
        onClose={closeDeletePinModal}
        title="Slet spiller"
        showClose={!deletePinBusy}
        maxWidth="420px"
        zIndex={1001}
      >
        <form className="pm-vindue" onSubmit={(event) => { event.preventDefault(); void confirmDeleteWithPin(); }}>
          <p className="pm-vindue-lead">
            <strong>{adminDisplayName(deleteTargetUser)}</strong> bliver slettet for altid.
          </p>
          <ul className="pm-vindue-list" style={{ marginBottom: 0 }}>
            <li>Spillede kampe bliver stående hos de andre med navnet {`"${DELETED_PLAYER_NAME}"`}.</li>
            <li>Kommende kampe, spilleren selv har oprettet, bliver aflyst. I andres kampe bliver pladsen ledig.</li>
          </ul>
          <AdminPinField
            value={deletePin}
            onChange={(next) => {
              setDeletePin(next);
              if (deletePinError) setDeletePinError('');
            }}
            disabled={deletePinBusy}
            autoFocus
          />
          {deletePinError ? <p className="pm-vindue-error" role="alert">{deletePinError}</p> : null}
          <div className="pm-vindue-actions pm-vindue-actions--row">
            <button type="button" className="pm-knap pm-knap--kant" onClick={() => closeDeletePinModal()} disabled={deletePinBusy}>
              Annuller
            </button>
            <button type="submit" className="pm-knap pm-knap--roed" disabled={deletePinBusy}>
              {deletePinBusy ? 'Sletter…' : 'Slet spiller'}
            </button>
          </div>
        </form>
      </AppModal>
    </div>
  );
}

