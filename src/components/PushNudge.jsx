import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { getPushPermission, isPushSubscribed, isPushSupported, subscribeToPush } from '../lib/pushNotifications';
import { IOS_HOME_SCREEN_STEPS, shouldExplainIosPushRequiresHomeScreen } from '../lib/iosInstallPrompt';
import { isPushNudgeSnoozed, pushNudgeMode, snoozePushNudge } from '../lib/pushNudge';
import '../styles/player-rows.css';

const RESULT_TEXT = {
  denied: 'Din telefon sagde nej. Du kan slå beskeder til i telefonens indstillinger.',
  blocked: 'Din browser blokerer for beskeder.',
};

function isBlocked() {
  try { return localStorage.getItem('pm_push_blocked') === '1'; } catch { return false; }
}

/** @param {boolean} subscribed */
function modeNow(subscribed) {
  const supported = isPushSupported();
  return pushNudgeMode({
    supported,
    subscribed,
    permission: supported ? getPushPermission() : 'default',
    blocked: isBlocked(),
    iosNeedsHomeScreen: shouldExplainIosPushRequiresHomeScreen(),
    snoozed: isPushNudgeSnoozed(),
  });
}

/** Har telefonen sagt ja, kan der være slået til i forvejen. Det skal browseren svare på først. */
function mayBeSubscribed() {
  return isPushSupported() && getPushPermission() === 'granted';
}

/**
 * Spørger om beskeder på telefonen dér, hvor man har brug for dem: på ens egen kamp, i Beskeder,
 * på Hjem og på Kampe, når der ingen åbne kampe er. Før lå knappen kun gemt i indstillingerne, og
 * 4 af 153 spillere havde fundet den (målt 22. dec. 2026). "Ikke nu" gælder alle stederne.
 */
export function PushNudge({ userId, title }) {
  // Afgøres med det samme, når det kan, så boksen ikke skubber siden ned, efter den er vist.
  const [mode, setMode] = useState(() => (mayBeSubscribed() ? null : modeNow(false)));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (!mayBeSubscribed()) return undefined;
    let cancelled = false;
    void isPushSubscribed(userId).then((subscribed) => {
      if (!cancelled) setMode(modeNow(subscribed));
    });
    return () => { cancelled = true; };
  }, [userId]);

  if (!userId || !mode) return null;

  const enable = async () => {
    if (busy) return;
    setBusy(true);
    const result = await subscribeToPush(userId);
    setBusy(false);
    if (result === 'blocked') {
      try { localStorage.setItem('pm_push_blocked', '1'); } catch { /* fuldt lager */ }
    }
    setStatus(result === 'granted'
      ? 'Beskeder er slået til. Du kan slå dem fra igen under Notifikationer.'
      : RESULT_TEXT[result] || 'Det lykkedes ikke. Prøv igen.');
    if (result === 'granted') setMode('done');
    else if (RESULT_TEXT[result]) setMode('refused');
  };

  return (
    <section className="pm-push-nudge" aria-label={title}>
      <BellRing size={20} aria-hidden />
      <div className="pm-push-nudge-copy">
        <h3>{title}</h3>
        {status ? <p role="status">{status}</p> : (
          <p>
            {mode === 'install'
              ? `På iPhone skal PadelMakker først ligge på hjemmeskærmen. ${IOS_HOME_SCREEN_STEPS} Åbn så appen derfra.`
              : 'Slå beskeder til, så hører du det med det samme, også når appen er lukket.'}
          </p>
        )}
        {mode === 'done' || mode === 'refused' ? null : (
          <div className="pm-push-nudge-actions">
            {mode === 'enable' ? (
              <button type="button" className="pm-prow-btn" onClick={() => { void enable(); }} disabled={busy}>
                {busy ? 'Vent…' : 'Slå til'}
              </button>
            ) : null}
            <button
              type="button"
              className="pm-push-nudge-later"
              onClick={() => { snoozePushNudge(); setMode(null); }}
            >
              Ikke nu
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
