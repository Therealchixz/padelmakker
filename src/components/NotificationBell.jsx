import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { supabase } from '../lib/supabase';
import { useScreenState } from '../lib/screenCache';
import { Bell, Settings, X } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { ConfirmDialog } from './ConfirmDialog';
import { NotificationList } from './NotificationList';
import { PushOffer } from './PushOffer';
import { EmptyState } from './ScreenState';
import { notificationIds } from '../lib/notificationLook';
import { settleExpiredNotifications } from '../lib/notificationAge';
import { saveNotificationsRead } from '../lib/notificationNews';
import { useSeenNews } from '../lib/useSeenNews';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { mapUserFacingError } from '../lib/userFacingErrors';
import { setAppBadgePart } from '../lib/appBadge';
import {
  deleteNotificationsForUser,
  emitNotificationsSync,
  loadDismissedIds,
  NOTIFICATIONS_SYNC_EVENT,
} from '../lib/notificationDismissStorage';

const NOTIF_REFRESH_INTERVAL_MS = 10000;
const REALTIME_RETRY_DELAY_MS = 1500;
/** Så mange hentes til klokken. Er der flere, står de på siden Notifikationer. */
const BELL_LIMIT = 20;

export function NotificationBell({ tourForceOpen = false }) {
  const ask = useConfirm();
  const { user: authUser, profile } = useAuth();
  const navigate = useNavigate();
  const userId = authUser?.id;
  const [open, setOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  // Klokken sidder i toplinjen på hver side. Tallet huskes, så det ikke forsvinder og kommer igen ved sideskift.
  const [notifs, setNotifs] = useScreenState(`bell-notifs:${userId || ''}`, []);
  const [matchMetaById, setMatchMetaById] = useScreenState(`bell-meta:${userId || ''}`, {});
  const [realtimeVersion, setRealtimeVersion] = useState(0);
  const panelRef = useRef(null);
  const realtimeRetryTimerRef = useRef(null);
  const loadSeqRef = useRef(0);
  const loadRef = useRef(() => {});
  /** Unikt pr. mount — undgår Supabase-kanal-kollision ved dropdown remount. */
  const realtimeInstanceRef = useRef(
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `nb-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
  );

  const unreadCount = notifs.filter(n => !n.read).length;

  // Tallet på appens ikon. Er man logget ud, er der ingen notifikationer, og så forsvinder det.
  useEffect(() => { setAppBadgePart('notifications', userId ? unreadCount : 0); }, [unreadCount, userId]);

  const load = useCallback(async () => {
    if (!userId) {
      setNotifs([]);
      setMatchMetaById({});
      return;
    }
    const seq = ++loadSeqRef.current;
    try {
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(BELL_LIMIT);
      if (loadSeqRef.current !== seq) return;
      if (error) {
        // Behold det, der allerede står der, ved en kort netfejl.
        console.warn("notifications load:", error.message || error);
        return;
      }
      const dismissed = loadDismissedIds(userId);
      // Udløbne kampforslag markeres læst, så de ikke tæller i klokken.
      const { rows: filtered, expiredIds } = settleExpiredNotifications(
        (data || []).filter((n) => !dismissed.has(n.id)),
      );
      if (loadSeqRef.current !== seq) return;
      setNotifs(filtered);
      if (expiredIds.length) {
        void supabase.from("notifications").update({ read: true }).in("id", expiredIds).eq("user_id", userId);
      }

      const matchIds = [...new Set(
        filtered
          .filter((n) => n?.type === "match_chat" && n?.match_id != null)
          .map((n) => String(n.match_id))
      )];

      if (!matchIds.length) {
        if (loadSeqRef.current === seq) setMatchMetaById({});
        return;
      }

      const { data: matchRows, error: matchError } = await supabase
        .from("matches")
        .select("id, date, time, time_end, court_name")
        .in("id", matchIds);
      if (loadSeqRef.current !== seq) return;
      if (matchError) {
        console.warn("notification match meta load:", matchError.message || matchError);
        setMatchMetaById({});
        return;
      }
      const nextMeta = {};
      (matchRows || []).forEach((m) => {
        nextMeta[String(m.id)] = m;
      });
      if (loadSeqRef.current === seq) setMatchMetaById(nextMeta);
    } catch (e) {
      if (loadSeqRef.current !== seq) return;
      console.warn("notifications load:", e);
    }
  }, [userId, setNotifs, setMatchMetaById]);

  loadRef.current = load;

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!tourForceOpen) return;
    setOpen(true);
    void load();
  }, [tourForceOpen, load]);

  /* Realtime på notifications med retry, så mobil ikke kræver app-reopen ved timeout. */
  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    const channelName = `notifs-${userId}-${realtimeInstanceRef.current}-v${realtimeVersion}`;
    const stale = supabase.getChannels().find((ch) => ch.topic === `realtime:${channelName}`);
    if (stale) {
      try { supabase.removeChannel(stale); } catch { /* ignore */ }
    }
    const channel = supabase
      .channel(channelName)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: "user_id=eq." + userId }, () => loadRef.current())
      .subscribe((status) => {
        if (cancelled) return;
        if (status === "SUBSCRIBED") {
          void loadRef.current();
          return;
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          if (realtimeRetryTimerRef.current) clearTimeout(realtimeRetryTimerRef.current);
          realtimeRetryTimerRef.current = setTimeout(() => {
            if (!cancelled) setRealtimeVersion((v) => v + 1);
          }, REALTIME_RETRY_DELAY_MS);
        }
      });
    return () => {
      cancelled = true;
      if (realtimeRetryTimerRef.current) {
        clearTimeout(realtimeRetryTimerRef.current);
        realtimeRetryTimerRef.current = null;
      }
      try { supabase.removeChannel(channel); } catch { /* ignore */ }
    };
  }, [userId, realtimeVersion]);

  // Fallback refresh på mobil: fokus/synlighed/online + let polling mens siden er synlig.
  useEffect(() => {
    const syncIfVisible = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        void load();
      }
    };
    const onVisibilityChange = () => syncIfVisible();

    const intervalId = setInterval(syncIfVisible, NOTIF_REFRESH_INTERVAL_MS);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }
    const onNotificationsSync = () => syncIfVisible();
    if (typeof window !== "undefined") {
      window.addEventListener("focus", syncIfVisible);
      window.addEventListener("pageshow", syncIfVisible);
      window.addEventListener("online", syncIfVisible);
      window.addEventListener(NOTIFICATIONS_SYNC_EVENT, onNotificationsSync);
    }
    return () => {
      clearInterval(intervalId);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", syncIfVisible);
        window.removeEventListener("pageshow", syncIfVisible);
        window.removeEventListener("online", syncIfVisible);
        window.removeEventListener(NOTIFICATIONS_SYNC_EVENT, onNotificationsSync);
      }
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const closeIfOutside = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", closeIfOutside);
    document.addEventListener("touchstart", closeIfOutside, { passive: true });
    return () => {
      document.removeEventListener("mousedown", closeIfOutside);
      document.removeEventListener("touchstart", closeIfOutside);
    };
  }, [open]);

  const markAllRead = async () => {
    if (!userId || unreadCount === 0) return;
    const { error } = await supabase
      .from("notifications")
      .update({ read: true })
      .eq("user_id", userId)
      .eq("read", false);
    if (error) {
      console.warn("notifications markAllRead:", error.message || error);
      void ask({ message: mapUserFacingError(error), notice: true });
      void load();
      return;
    }
    setNotifs(prev => prev.map(n => ({ ...n, read: true })));
    emitNotificationsSync();
  };

  const clearAll = async () => {
    if (!userId || !notifs.length) return;
    const ids = notifs.map((n) => n.id);
    const prevNotifs = notifs;
    setNotifs([]);

    const deleted = await deleteNotificationsForUser(supabase, userId, ids);
    if (!deleted.length) {
      setNotifs(prevNotifs);
      void ask({ message: 'Notifikationerne blev ikke slettet. Prøv igen.', notice: true });
      void load();
    }
  };

  const deleteNotificationItem = async (notif) => {
    if (!userId) return;
    const ids = notificationIds(notif);
    if (!ids.length) return;

    const idSet = new Set(ids);
    const prevNotifs = notifs;
    setNotifs((prev) => prev.filter((n) => !idSet.has(n.id)));

    const deleted = await deleteNotificationsForUser(supabase, userId, ids);
    if (!deleted.length) {
      setNotifs(prevNotifs);
      void ask({ message: 'Notifikationen blev ikke slettet. Prøv igen.', notice: true });
      void load();
    }
  };

  const setReadLocally = useCallback((ids) => {
    const idSet = new Set(ids);
    setNotifs((prev) => prev.map((x) => (idSet.has(x.id) ? { ...x, read: true } : x)));
  }, [setNotifs]);

  // Rundvisningen åbner klokken for at vise den frem. Det tæller ikke som set.
  const seenNow = useSeenNews({ userId, open: (open || sheetOpen) && !tourForceOpen, rows: notifs, onSeen: setReadLocally });

  const markNotifRead = async (n) => {
    const ids = notificationIds(n);
    if (!ids.length || !userId) return;
    if (!(await saveNotificationsRead(supabase, userId, ids))) return;
    setReadLocally(ids);
    emitNotificationsSync();
  };

  const closePanels = () => { setOpen(false); setSheetOpen(false); };

  const openNotificationTarget = async (n, target) => {
    if (!userId) return;
    await markNotifRead(n);
    closePanels();
    navigate(target.path);
  };

  const goTo = (path) => { closePanels(); navigate(path); };

  const panelContent = (
    <>
      <div className="pm-notif-top">
        <h2>Notifikationer</h2>
        <button type="button" onClick={() => goTo('/dashboard/notifikationer/indstillinger')} aria-label="Indstillinger for notifikationer">
          <Settings size={20} aria-hidden />
        </button>
        <button type="button" onClick={closePanels} aria-label="Luk notifikationer">
          <X size={20} aria-hidden />
        </button>
      </div>
      <PushOffer userId={userId} onLeave={closePanels} />
      {notifs.length === 0 ? (
        <EmptyState
          title="Ingen notifikationer endnu"
          copy="Her får du besked, når nogen skriver til dig, melder sig til din kamp eller inviterer dig med."
        />
      ) : (
        <NotificationList
          notifs={notifs}
          unread={unreadCount}
          matchMeta={matchMetaById}
          seenNow={seenNow}
          isAdmin={profile?.role === 'admin'}
          onOpen={(n, target) => void openNotificationTarget(n, target)}
          onRead={(n) => void markNotifRead(n)}
          onReadAll={() => void markAllRead()}
          onDelete={(n) => void deleteNotificationItem(n)}
          onClear={() => setConfirmClear(true)}
        />
      )}
      {notifs.length >= BELL_LIMIT ? (
        <button type="button" className="pm-svar-nulstil pm-notif-flere" onClick={() => goTo('/dashboard/notifikationer')}>Se ældre</button>
      ) : null}
    </>
  );

  return (
    <>
    {confirmClear && (
      <ConfirmDialog
        message="Vil du slette alle notifikationer?"
        confirmLabel="Ja, ryd alle"
        cancelLabel="Fortryd"
        danger
        onConfirm={() => { setConfirmClear(false); clearAll(); }}
        onCancel={() => setConfirmClear(false)}
      />
    )}
    <div ref={panelRef} className="pm-notification-bell-root" data-tour="notification-bell" style={{ position: "relative", flexShrink: 0 }}>
      <button
        className="pm-header-icon-btn"
        type="button"
        onClick={() => {
          if (window.innerWidth < 768) {
            setSheetOpen(true);
            load();
          } else {
            setOpen(!open);
            if (!open) load();
          }
        }}
        aria-label={unreadCount > 0 ? `Notifikationer, ${unreadCount} ulæste` : "Notifikationer"}
        aria-expanded={open || sheetOpen}
      >
        {/* Samme hvide cirkel og blaa tal som Beskeder-knappen ved siden af (pm-header-icon-btn). */}
        <Bell size={20} strokeWidth={2} aria-hidden />
        {unreadCount > 0 && (
          <span className="pm-header-icon-badge" aria-hidden>
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          data-tour="notification-panel"
          className="pm-notification-panel pm-notif-v4 pm-notif-v4--dropdown"
          role="dialog"
          aria-label="Notifikationer"
        >
          {panelContent}
        </div>
      )}
    </div>
    <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} ariaLabel="Notifikationer" className="pm-notif-v4 pm-notif-v4--sheet">
      {panelContent}
    </BottomSheet>
    </>
  );
}
