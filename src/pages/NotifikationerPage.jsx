import { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, Bell, AlertTriangle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { isScreenLoaded, markScreenLoaded, useScreenState } from '../lib/screenCache';
import { theme, font, btn } from '../lib/platformTheme';
import { notificationKampeTarget } from '../lib/kampeFocusNavigation';
import { notificationCtaLabel } from '../lib/notificationCta';
import { SwipeToDelete } from '../components/SwipeToDelete';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { formatMatchDateHeadlineDa, matchTimeLabel } from '../lib/matchDisplayUtils';
import {
  deleteNotificationsForUser,
  emitNotificationsSync,
  loadDismissedIds,
  NOTIFICATIONS_SYNC_EVENT,
} from '../lib/notificationDismissStorage';
import { NotificationPushControls } from '../components/NotificationPushControls';
import { NotificationSettingsDisclosure } from '../components/NotificationSettingsPanel';
import { resolveNotificationClickTarget } from '../lib/notificationClickTarget';
import { formatNotificationAge, isExpiredActionNotification, settleExpiredNotifications } from '../lib/notificationAge';

export function NotifikationerPage({ onBack }) {
  const { user: authUser, profile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Fra Profil ("Indstillinger for notifikationer") eller tilbage fra Kampfilter (?indstillinger=1).
  const openSettings = Boolean(location.state?.openSettings)
    || new URLSearchParams(location.search).get('indstillinger') === '1';
  const userId = authUser?.id;
  const cacheKey = `notifikationer:${userId || ''}`;
  const [notifs, setNotifs] = useScreenState(`${cacheKey}:rows`, []);
  const [unreadTotal, setUnreadTotal] = useScreenState(`${cacheKey}:unread`, 0);
  const [loading, setLoading] = useState(() => !isScreenLoaded(cacheKey));
  const [loadError, setLoadError] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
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
      setLoadError(err?.message || 'Kunne ikke hente notifikationer.');
    } finally { setLoading(false); }
  }, [userId, cacheKey, setNotifs, setUnreadTotal, setMatchMetaById]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const onSync = () => { void load(); };
    window.addEventListener(NOTIFICATIONS_SYNC_EVENT, onSync);
    return () => window.removeEventListener(NOTIFICATIONS_SYNC_EVENT, onSync);
  }, [load]);

  const displayNotifs = useMemo(() => {
    const rows = [];
    const groupedByMatchId = new Map();
    for (const n of notifs) {
      const isMatchChat = n?.type === 'match_chat' && n?.match_id != null;
      if (!isMatchChat) { rows.push(n); continue; }
      const key = String(n.match_id);
      const existing = groupedByMatchId.get(key);
      if (!existing) {
        const group = { id: `match_chat:${key}`, type: 'match_chat_group', match_id: key, created_at: n.created_at, notifIds: [n.id], totalCount: 1, unreadCount: n.read ? 0 : 1, read: Boolean(n.read) };
        groupedByMatchId.set(key, group);
        rows.push(group);
      } else {
        existing.notifIds.push(n.id);
        existing.totalCount += 1;
        if (!n.read) existing.unreadCount += 1;
        existing.read = existing.unreadCount === 0;
      }
    }
    return rows;
  }, [notifs]);

  const goBack = useCallback(() => {
    if (typeof onBack === 'function') {
      onBack();
      return;
    }
    navigate('/dashboard/hjem', { replace: true });
  }, [navigate, onBack]);

  const markAllRead = async () => {
    if (!userId || unreadTotal === 0 || markingAll) return;
    setMarkingAll(true);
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
      void load();
    } finally {
      setMarkingAll(false);
    }
  };

  const deleteNotif = async (n) => {
    const ids = Array.isArray(n?.notifIds) ? n.notifIds : [n?.id].filter(Boolean);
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
      void load();
    }
  };

  const markNotifRead = async (n) => {
    const ids = Array.isArray(n?.notifIds) ? n.notifIds : [n?.id].filter(Boolean);
    if (!ids.length || !userId || n.read) return;
    const idSet = new Set(ids);
    const unreadMarked = notifs.filter((x) => idSet.has(x.id) && !x.read).length;
    await supabase.from('notifications').update({ read: true }).in('id', ids).eq('user_id', userId);
    setNotifs((prev) => prev.map((x) => (idSet.has(x.id) ? { ...x, read: true } : x)));
    if (unreadMarked > 0) setUnreadTotal((prev) => Math.max(0, prev - unreadMarked));
    emitNotificationsSync();
  };

  const openNotif = async (n) => {
    if (!userId) return;
    const target = resolveNotificationClickTarget(n, { isAdmin: profile?.role === 'admin' });
    await markNotifRead(n);
    if (target) navigate(target.path);
  };

  const matchLabel = (matchId) => {
    const m = matchMetaById[String(matchId)];
    if (!m) return 'Din kamp';
    const court = m.court_name?.trim() || 'Ukendt bane';
    // Samme datoform som resten af appen ("torsdag 17. dec."), og tidsrummet holdes på én linje.
    const datePart = m.date ? formatMatchDateHeadlineDa(m.date).replace(/^./, (c) => c.toLowerCase()) : '';
    const timePart = matchTimeLabel(m).replace(/–/g, '–\u2060');
    if (datePart && timePart && timePart !== '—') return `${court} · ${datePart} kl. ${timePart}`;
    return datePart ? `${court} · ${datePart}` : court;
  };

  return (
    <div className="pm-notifikationer-page" style={{ background: theme.bg, fontFamily: font }}>
      <div className="pm-subpage-head">
        <button
          type="button"
          className="pm-subpage-head-back"
          onClick={goBack}
          aria-label="Tilbage til Hjem"
        >
          <ChevronLeft size={20} aria-hidden />
        </button>
        <h1 className="pm-subpage-head-title">Notifikationer</h1>
        <button
          type="button"
          className="pm-subpage-head-action pm-notifikationer-mark-all"
          onClick={() => void markAllRead()}
          disabled={unreadTotal === 0 || markingAll}
          aria-label="Markér alle notifikationer som læst"
          style={{
            opacity: unreadTotal === 0 || markingAll ? 0.45 : 1,
            cursor: unreadTotal === 0 || markingAll ? 'default' : 'pointer',
          }}
        >
          {markingAll ? 'Markerer…' : 'Læs alle'}
        </button>
      </div>

      <NotificationPushControls
        userId={userId}
        notificationPrefs={profile?.notification_prefs}
        variant="page"
        onAfterTest={() => void load()}
      />

      {/* På telefonen findes indstillingerne kun her (klokken åbner denne side). */}
      <NotificationSettingsDisclosure variant="page" defaultOpen={openSettings} />

      {/* Samme rolige rækker som i klokken (ejeren 16. dec. 2026): prik for ulæst, titel,
          tekst, en lille blå "Se kampen →" og tid. Svip til venstre for at slette; før stod
          der en skraldespand og "Tryk for at …" på hver. */}
      <div className="pm-notifikationer-list pm-notif-v4 pm-notif-v4--page">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '32px 16px', color: theme.textLight, fontSize: 13 }}>Indlæser…</div>
        ) : loadError ? (
          <div className="pm-state-card pm-state-card--error">
            <div className="pm-state-icon" aria-hidden="true"><AlertTriangle size={24} /></div>
            <div className="pm-state-title">Kunne ikke hente notifikationer</div>
            <div className="pm-state-copy">{loadError}</div>
            <div className="pm-state-actions">
              <button type="button" onClick={() => void load()} style={{ ...btn(true), fontSize: '13px' }}>
                Prøv igen
              </button>
            </div>
          </div>
        ) : displayNotifs.length === 0 ? (
          <div className="pm-notif-v4-empty">
            <Bell size={22} aria-hidden="true" />
            <span><b>Ingen notifikationer</b><br />Du er helt à jour.</span>
          </div>
        ) : (
          <>
            <div className="pm-notif-v4-list">
              {displayNotifs.map((n) => {
                const isMatchChatGroup = n.type === 'match_chat_group';
                const count = n.unreadCount > 0 ? n.unreadCount : n.totalCount;
                const title = isMatchChatGroup
                  ? (n.unreadCount > 0 ? 'Nye beskeder i kamp-chat' : 'Beskeder i kamp-chat')
                  : n.title;
                const body = isMatchChatGroup
                  ? `${matchLabel(n.match_id)} · ${count} ${count === 1 ? 'besked' : 'beskeder'}`
                  : n.body;
                const clickTarget = resolveNotificationClickTarget(n, { isAdmin: profile?.role === 'admin' });
                const kampeTarget = notificationKampeTarget(n);
                const isExpired = isExpiredActionNotification(n);
                const content = (
                  <>
                    <span className={'pm-notif-v4-dot' + (n.read ? '' : ' is-unread')} aria-hidden />
                    <span className="pm-notif-v4-main">
                      <span className="pm-notif-v4-t">{!n.read ? <span className="pm-sr-only">Ulæst: </span> : null}{title}</span>
                      {body ? <span className="pm-notif-v4-b">{body}</span> : null}
                      {isExpired ? (
                        <span className="pm-notif-v4-cta is-muted">Udløbet</span>
                      ) : clickTarget ? (
                        <span className="pm-notif-v4-cta">{notificationCtaLabel(n, clickTarget, kampeTarget)}</span>
                      ) : null}
                    </span>
                    <span className="pm-notif-v4-time">{formatNotificationAge(n.created_at)}</span>
                  </>
                );
                return (
                  <SwipeToDelete key={n.id} onDelete={() => void deleteNotif(n)} label={`Slet notifikation: ${title}`}>
                    {clickTarget ? (
                      <button type="button" className="pm-notif-v4-item" onClick={() => void openNotif(n)}>{content}</button>
                    ) : !n.read ? (
                      // Uden noget at åbne markerer et tryk den som læst (stod før som tekst på kortet).
                      <button type="button" className="pm-notif-v4-item" onClick={() => void markNotifRead(n)} aria-label={`${title}. Markér som læst`}>{content}</button>
                    ) : (
                      <div className="pm-notif-v4-item">{content}</div>
                    )}
                  </SwipeToDelete>
                );
              })}
            </div>
            <div className="pm-notif-v4-foot">
              <span className="pm-notif-v4-hint">Svip til venstre for at slette</span>
              <button type="button" className="pm-notif-v4-link pm-notif-v4-link--muted" onClick={() => setConfirmClear(true)}>
                Ryd alle
              </button>
            </div>
          </>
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
