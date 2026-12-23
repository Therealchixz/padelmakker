import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Smartphone } from 'lucide-react';
import { font, theme } from '../lib/platformTheme';
import {
  isPushSupported,
  getPushPermission,
  subscribeToPush,
  unsubscribeFromPush,
  isPushSubscribed,
} from '../lib/pushNotifications';
import { createNotification } from '../lib/notifications';
import { normalizeNotificationPrefs } from '../lib/notificationPreferences';
import {
  dismissIosInstallHint,
  shouldExplainIosPushRequiresHomeScreen,
  shouldShowIosInstallHint,
} from '../lib/iosInstallPrompt';
import { clockDa } from '../lib/clockDa';

/**
 * Aktiver / Slå fra / Test for lock-screen push.
 * Bruges både i desktop-dropdown og på mobil-siden /dashboard/notifikationer.
 */
export function NotificationPushControls({
  userId,
  notificationPrefs,
  variant = 'dropdown',
  onAfterTest,
}) {
  const isPage = variant === 'page';
  const [pushSupported, setPushSupported] = useState(() => isPushSupported());
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);
  const [pushTestLoading, setPushTestLoading] = useState(false);
  const [pushMessage, setPushMessage] = useState(null);
  const [pushBlocked, setPushBlocked] = useState(() => {
    try { return localStorage.getItem('pm_push_blocked') === '1'; } catch { return false; }
  });
  const [showIosInstallHint, setShowIosInstallHint] = useState(() => (
    isPage
      ? shouldExplainIosPushRequiresHomeScreen()
      : shouldShowIosInstallHint()
  ));
  const [permission, setPermission] = useState(() => {
    try { return getPushPermission(); } catch { return 'default'; }
  });
  const messageTimerRef = useRef(null);

  useEffect(() => {
    setPushSupported(isPushSupported());
    setShowIosInstallHint(
      isPage
        ? shouldExplainIosPushRequiresHomeScreen()
        : shouldShowIosInstallHint(),
    );
    try { setPermission(getPushPermission()); } catch { /* ignore */ }
    const supported = isPushSupported();
    if (!supported) return;
    isPushSubscribed().then((subscribed) => {
      setPushSubscribed(subscribed);
    });
  }, [userId, isPage]);

  const showPushMessage = (msg) => {
    if (messageTimerRef.current) clearTimeout(messageTimerRef.current);
    setPushMessage(msg);
    messageTimerRef.current = setTimeout(() => {
      setPushMessage(null);
      messageTimerRef.current = null;
    }, 3000);
  };

  useEffect(() => () => {
    if (messageTimerRef.current) clearTimeout(messageTimerRef.current);
  }, []);

  const handleEnablePush = async () => {
    if (!userId || pushLoading) return;
    setPushLoading(true);
    try {
      const result = await subscribeToPush(userId);
      const subscribed = await isPushSubscribed();
      setPushSubscribed(subscribed);
      try { setPermission(getPushPermission()); } catch { /* ignore */ }
      if (subscribed) {
        showPushMessage('Notifikationer er slået til!');
      } else if (result === 'denied') {
        showPushMessage('Tilladelse afvist — tjek telefonens indstillinger');
      } else if (result === 'blocked') {
        try { localStorage.setItem('pm_push_blocked', '1'); } catch { /* ignore */ }
        setPushBlocked(true);
      } else if (result === 'timeout') {
        showPushMessage('Timeout — prøv igen');
      } else if (result === 'db_error') {
        showPushMessage('Push aktiveret i browser, men kunne ikke gemmes — prøv igen');
      } else {
        showPushMessage('Kunne ikke aktivere — prøv igen');
      }
    } finally {
      setPushLoading(false);
    }
  };

  const handleDisablePush = async () => {
    if (pushLoading) return;
    setPushLoading(true);
    try {
      await unsubscribeFromPush();
      setPushSubscribed(false);
      showPushMessage('Notifikationer er slået fra');
    } finally {
      setPushLoading(false);
    }
  };

  const handleRetryBlocked = () => {
    try { localStorage.removeItem('pm_push_blocked'); } catch { /* ignore */ }
    setPushBlocked(false);
  };

  const handleSendPushTest = async () => {
    if (!userId || pushTestLoading) return;
    setPushTestLoading(true);
    try {
      const sentAt = clockDa(new Date());
      const prefs = normalizeNotificationPrefs(notificationPrefs);
      let pushOutcome = null;
      const notifyError = await createNotification(
        userId,
        'match_invite',
        'Test-notifikation fra PadelMakker',
        `Push virker. Test sendt kl. ${sentAt}.`,
        null,
        {
          notificationPrefs: prefs,
          onPushResult: (r) => { pushOutcome = r; },
          pushPolicy: {
            channel: 'system',
            level: 'critical',
            silent: false,
            urgency: 'high',
            cooldownSeconds: 0,
            aggregate: false,
            renotify: true,
          },
        },
      );
      if (notifyError) {
        showPushMessage('Test fejlede — prøv igen');
        return;
      }
      // Beskeden blev gemt. Men den siger kun "tjek lock screen", hvis push'en
      // faktisk gik af sted — ellers loej knappen om hvad der var sket.
      if (pushOutcome && !pushOutcome.ok) {
        showPushMessage(
          pushOutcome.reason === 'skipped'
            ? 'Beskeden er oprettet, men push er slået fra i dine indstillinger'
            : 'Beskeden er oprettet, men push kunne ikke sendes',
        );
        onAfterTest?.();
        return;
      }
      showPushMessage('Test sendt — tjek lock screen nu');
      onAfterTest?.();
    } finally {
      setPushTestLoading(false);
    }
  };

  const pad = isPage ? '14px 16px' : '10px 14px';
  const actionBtn = (primary) => ({
    background: primary ? theme.accent : theme.surface,
    color: primary ? theme.onAccent : theme.textMid,
    border: primary ? 'none' : '1px solid ' + theme.border,
    borderRadius: isPage ? 10 : 6,
    padding: isPage ? '10px 14px' : '5px 10px',
    fontSize: isPage ? 13 : 11,
    fontWeight: 700,
    cursor: (pushLoading || pushTestLoading) ? 'default' : 'pointer',
    opacity: (pushLoading || pushTestLoading) ? 0.6 : 1,
    whiteSpace: 'nowrap',
    fontFamily: font,
    minHeight: isPage ? 44 : undefined,
  });

  const hintBox = (icon, children, onDismiss) => (
    <div
      className="pm-push-controls-hint"
      style={{
        padding: pad,
        borderBottom: '1px solid ' + theme.border,
        background: theme.surfaceMuted,
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
      }}
    >
      <span style={{ display: 'inline-flex', color: theme.textMid }} aria-hidden>{icon}</span>
      <span style={{ flex: 1, fontSize: isPage ? 13 : 12, color: theme.textMid, lineHeight: 1.45 }}>
        {children}
      </span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          style={{ background: 'transparent', border: 'none', color: theme.textLight, fontSize: 16, lineHeight: 1, cursor: 'pointer', padding: 0, fontFamily: font }}
          aria-label="Luk"
        >
          ×
        </button>
      )}
    </div>
  );

  return (
    <div className={`pm-push-controls pm-push-controls--${variant}`}>
      {showIosInstallHint && hintBox(
        <Smartphone size={18} />,
        <>
          Vil du have notifikationer på iPhone? Tryk på <strong>Del</strong>-ikonet
          nederst og vælg <strong>“Føj til hjemmeskærm”</strong>. Åbn derefter
          PadelMakker fra hjemmeskærmen — så vises <strong>Aktiver</strong> og{' '}
          <strong>Slå fra</strong> her.
        </>,
        isPage ? null : () => { dismissIosInstallHint(); setShowIosInstallHint(false); },
      )}

      {pushBlocked && hintBox(
        <BellOff size={18} />,
        <>
          Push er blokeret i denne browser.{' '}
          <button
            type="button"
            onClick={handleRetryBlocked}
            style={{ background: 'none', border: 'none', padding: 0, color: theme.accent, fontWeight: 700, cursor: 'pointer', fontFamily: font, fontSize: 'inherit' }}
          >
            Prøv igen
          </button>
        </>,
      )}

      {pushSupported && !pushBlocked && permission === 'denied' && hintBox(
        <BellOff size={18} />,
        <>
          Notifikationer er slået fra i telefonens indstillinger. Åbn{' '}
          <strong>Indstillinger → PadelMakker → Notifikationer</strong> og slå dem til.
        </>,
      )}

      {pushSupported && !pushBlocked && permission !== 'denied' && (
        <div
          style={{
            padding: pad,
            borderBottom: '1px solid ' + theme.border,
            background: pushSubscribed ? `color-mix(in srgb, ${theme.greenBg} 45%, transparent)` : theme.surface,
            display: 'flex',
            alignItems: isPage ? 'flex-start' : 'center',
            flexDirection: isPage ? 'column' : 'row',
            gap: isPage ? 12 : 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 0 }}>
            <span style={{ display: 'inline-flex', color: pushSubscribed ? theme.green : theme.textMid }} aria-hidden>{pushSubscribed ? <Bell size={18} /> : <BellOff size={18} />}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: isPage ? 13 : 12, fontWeight: 700, color: theme.text, lineHeight: 1.35 }}>
                {pushSubscribed ? 'Notifikationer er slået til på telefonen' : 'Få notifikationer på telefonen'}
              </div>
              <div style={{ fontSize: isPage ? 12 : 11, color: theme.textMid, lineHeight: 1.4, marginTop: 2 }}>
                {pushMessage || (pushSubscribed
                  ? 'Du kan altid slå dem fra igen her.'
                  : 'Virker også når appen er lukket.')}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: isPage ? '100%' : undefined }}>
            {pushSubscribed && (
              <button
                type="button"
                onClick={handleSendPushTest}
                disabled={pushLoading || pushTestLoading}
                style={{ ...actionBtn(false), flex: isPage ? 1 : undefined }}
              >
                {pushTestLoading ? '...' : 'Test'}
              </button>
            )}
            <button
              type="button"
              onClick={pushSubscribed ? handleDisablePush : handleEnablePush}
              disabled={pushLoading || pushTestLoading}
              style={{ ...actionBtn(!pushSubscribed), flex: isPage ? 1 : undefined }}
            >
              {pushLoading ? '…' : pushSubscribed ? 'Slå fra' : 'Slå til'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
