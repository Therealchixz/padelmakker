import { useState, useEffect, useCallback } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Settings } from 'lucide-react';
import { BackButton } from '../components/BackButton';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { isScreenLoaded, markScreenLoaded, useScreenState } from '../lib/screenCache';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState, ErrorState } from '../components/ScreenState';
import { SkeletonRows } from '../components/ScreenSkeleton';
import {
  deleteNotificationsForUser,
  emitNotificationsSync,
  loadDismissedIds,
  NOTIFICATIONS_SYNC_EVENT,
} from '../lib/notificationDismissStorage';
import { NotificationList } from '../components/NotificationList';
import { PushOffer } from '../components/PushOffer';
import { notificationIds } from '../lib/notificationLook';
import { saveNotificationsRead } from '../lib/notificationNews';
import { useSeenNews } from '../lib/useSeenNews';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { mapUserFacingError } from '../lib/userFacingErrors';
import { settleExpiredNotifications } from '../lib/notificationAge';

const SETTINGS_PATH = '/dashboard/notifikationer/indstillinger';

export function NotifikationerPage() {
  const { user: authUser, profile } = useAuth();
  const navigate = useNavigate();
  const ask = useConfirm();
  const location = useLocation();
  const userId = authUser?.id;
  const cacheKey = `notifikationer:${userId || ''}`;
  const [notifs, setNotifs] = useScreenState(`${cacheKey}:rows`, []);
  const [unreadTotal, setUnreadTotal] = useScreenState(`${cacheKey}:unread`, 0);
  const [loading, setLoading] = useState(() => !isScreenLoaded(cacheKey));
  const [loadError, setLoadError] = useState('');
  const [matchMetaById, setMatchMetaById] = useScreenState(`${cacheKey}:meta`, {});
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    if (!userId) {
      setNotifs([]);
      setUnreadTotal(0);
      setLoading(false);
      setLoadError('');
      return;
    }
    // Kun første gang vises "Indlæser…"; bagefter bliver listen stående, mens der hentes nyt.
    const hasList = isScreenLoaded(cacheKey);
    if (!hasList) setLoading(true);
    setLoadError('');
    try {
      const [{ data, error }, { count: unreadCount, error: unreadError }] = await Promise.all([
        supabase
          .from('notifications')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(40),
        supabase
          .from('notifications')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId)
          .eq('read', false),
      ]);
      if (error) throw error;
      if (unreadError) throw unreadError;
      const dismissed = loadDismissedIds(userId);
      // Udløbne kampforslag markeres læst, så de ikke står som opgaver.
      const { rows: filtered, expiredIds } = settleExpiredNotifications(
        (data || []).filter((n) => !dismissed.has(n.id)),
      );
      setUnreadTotal(Math.max(0, (unreadCount || 0) - expiredIds.length));
      setNotifs(filtered);
      markScreenLoaded(cacheKey);
      if (expiredIds.length) {
        void supabase.from('notifications').update({ read: true }).in('id', expiredIds).eq('user_id', userId)
          .then(({ error: markErr }) => { if (!markErr) emitNotificationsSync(); });
      }

      const matchIds = [...new Set(
        filtered.filter((n) => n?.type === 'match_chat' && n?.match_id != null).map((n) => String(n.match_id))
      )];
      if (!matchIds.length) { setMatchMetaById({}); return; }
      const { data: matchRows, error: matchError } = await supabase
        .from('matches').select('id, date, time, time_end, court_name').in('id', matchIds);
      if (matchError) throw matchError;
      const nextMeta = {};
      (matchRows || []).forEach((m) => { nextMeta[String(m.id)] = m; });
      setMatchMetaById(nextMeta);
    } catch (err) {
      if (hasList) return;
      setNotifs([]);
      setUnreadTotal(0);
      setMatchMetaById({});
      console.warn('notifikationer:', err?.message || err);
      setLoadError(true);
    } finally { setLoading(false); }
  }, [userId, cacheKey, setNotifs, setUnreadTotal, setMatchMetaById]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const onSync = () => { void load(); };
    window.addEventListener(NOTIFICATIONS_SYNC_EVENT, onSync);
    return () => window.removeEventListener(NOTIFICATIONS_SYNC_EVENT, onSync);
  }, [load]);

  const markAllRead = async () => {
    if (!userId || unreadTotal === 0) return;
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ read: true })
        .eq('user_id', userId)
        .eq('read', false);
      if (error) throw error;
      setNotifs((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadTotal(0);
      emitNotificationsSync();
    } catch (err) {
      console.warn('notifications markAllRead:', err?.message || err);
      void ask({ message: mapUserFacingError(err), notice: true });
      void load();
    }
  };

  const deleteNotif = async (n) => {
    const ids = notificationIds(n);
    if (!ids.length || !userId) return;
    const idSet = new Set(ids);
    const prevNotifs = notifs;
    const unreadRemoved = notifs.filter((x) => idSet.has(x.id) && !x.read).length;
    setNotifs((prev) => prev.filter((x) => !idSet.has(x.id)));
    if (unreadRemoved > 0) setUnreadTotal((prev) => Math.max(0, prev - unreadRemoved));

    const deleted = await deleteNotificationsForUser(supabase, userId, ids);
    if (!deleted.length) {
      setNotifs(prevNotifs);
      if (unreadRemoved > 0) setUnreadTotal((prev) => prev + unreadRemoved);
      void ask({ message: 'Notifikationen blev ikke slettet. Prøv igen.', notice: true });
      void load();
    }
  };

  const clearAll = async () => {
    if (!userId || !notifs.length) return;
    const ids = notifs.map((n) => n.id);
    const prevNotifs = notifs;
    const prevUnread = unreadTotal;
    setNotifs([]);
    setUnreadTotal(0);
    const deleted = await deleteNotificationsForUser(supabase, userId, ids);
    if (!deleted.length) {
      setNotifs(prevNotifs);
      setUnreadTotal(prevUnread);
      void ask({ message: 'Notifikationerne blev ikke slettet. Prøv igen.', notice: true });
      void load();
    }
  };

  const setReadLocally = useCallback((ids) => {
    const idSet = new Set(ids);
    setNotifs((prev) => prev.map((x) => (idSet.has(x.id) ? { ...x, read: true } : x)));
  }, [setNotifs]);

  // Antallet i "Læs alle" hentes igen, når noget er markeret (NOTIFICATIONS_SYNC_EVENT).
  const seenNow = useSeenNews({ userId, open: !loading, rows: notifs, onSeen: setReadLocally });

  const markNotifRead = async (n) => {
    const ids = notificationIds(n);
    if (!ids.length || !userId || n.read) return;
    if (!(await saveNotificationsRead(supabase, userId, ids))) return;
    setReadLocally(ids);
    emitNotificationsSync();
  };

  const openNotif = async (n, target) => {
    if (!userId) return;
    await markNotifRead(n);
    navigate(target.path);
  };

  // Adressen fra før 25. dec. 2026, da indstillingerne lå øverst på denne side.
  if (new URLSearchParams(location.search).get('indstillinger') === '1') return <Navigate to={SETTINGS_PATH} replace />;

  return (
    <div className="pm-notifikationer-page">
      <div className="pm-subpage-head">
        <BackButton />
        <h1 className="pm-subpage-head-title">Notifikationer</h1>
        <button type="button" className="pm-header-icon-btn" onClick={() => navigate(SETTINGS_PATH)} aria-label="Indstillinger for notifikationer">
          <Settings size={20} strokeWidth={2} aria-hidden />
        </button>
      </div>

      <div className="pm-notifikationer-list">
        <PushOffer userId={userId} />
        {loading ? (
          <SkeletonRows label="Henter notifikationer" rows={5} low />
        ) : loadError ? (
          <ErrorState title="Kunne ikke hente notifikationerne" onRetry={() => void load()} />
        ) : notifs.length === 0 ? (
          <EmptyState
            title="Ingen notifikationer endnu"
            copy="Her får du besked, når nogen skriver til dig, melder sig til din kamp eller inviterer dig med."
          />
        ) : (
          <NotificationList
            notifs={notifs}
            unread={unreadTotal}
            matchMeta={matchMetaById}
            seenNow={seenNow}
            isAdmin={profile?.role === 'admin'}
            onOpen={(n, target) => void openNotif(n, target)}
            onRead={(n) => void markNotifRead(n)}
            onReadAll={() => void markAllRead()}
            onDelete={(n) => void deleteNotif(n)}
            onClear={() => setConfirmClear(true)}
          />
        )}
      </div>
      {confirmClear ? (
        <ConfirmDialog
          message="Vil du slette alle notifikationer?"
          confirmLabel="Ja, ryd alle"
          cancelLabel="Fortryd"
          danger
          onConfirm={() => { setConfirmClear(false); void clearAll(); }}
          onCancel={() => setConfirmClear(false)}
        />
      ) : null}
    </div>
  );
}
