import { useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { regionDisplayLabel } from '../lib/appRegions';
import { notifyMakkerWatchersForProfile, makkerMatchToast } from '../lib/makkerWatchUtils';
import { isProfileMakkerFeedVisible } from '../lib/seekingFeedTtl';
import {
  isCombinedSeekingEnabled,
  buildSeekingProfilePatch,
  hasSeekingRegion,
} from '../lib/activeSeeking';
import { Bell } from 'lucide-react';
import { AppModal } from './AppModal';

const STORAGE_KEY = 'pm-active-seeking-onboarding-v1';

function shouldOffer(user) {
  try {
    if (localStorage.getItem(STORAGE_KEY) === '1') return false;
  } catch {
    return false;
  }
  if (!user?.id) return false;
  if (isCombinedSeekingEnabled(user, 'makker')) return false;
  return true;
}

function dismiss() {
  try {
    localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    /* ignore */
  }
}

/**
 * Én gang efter onboarding: tilbud om at blive synlig som makker.
 * `deferred` holder den tilbage, mens velkomst/rundvisning kører, så nye
 * brugere ikke får flere vinduer oven i hinanden.
 */
export function ActiveSeekingOnboardingPrompt({ user, showToast, deferred = false }) {
  const { updateProfile } = useAuth();
  const [open, setOpen] = useState(() => shouldOffer(user));
  const [busy, setBusy] = useState(false);

  if (!open || !showToast || deferred) return null;

  const regionLabel = regionDisplayLabel(user?.area) || user?.area || 'dit område';
  const canEnable = hasSeekingRegion(user, 'makker') || Boolean(user?.area);

  const handleYes = async () => {
    if (!canEnable) {
      showToast('Vælg region på profilen først.');
      dismiss();
      setOpen(false);
      return;
    }
    setBusy(true);
    try {
      // Kun makker: kampe klares af "Opret kamp" og besked om nye kampe,
      // som er slået til som standard.
      const wasMakkerOn = isProfileMakkerFeedVisible(user);
      await updateProfile(buildSeekingProfilePatch(user, 'makker', true));
      if (!wasMakkerOn && user?.id) {
        const res = await notifyMakkerWatchersForProfile(user.id);
        const matchMsg = makkerMatchToast(res.matches);
        showToast(matchMsg || 'Du er nu synlig som makker');
      } else {
        showToast('Du er nu synlig som makker');
      }
    } catch (err) {
      console.warn('active seeking onboarding:', err?.message || err);
      showToast('Kunne ikke aktivere — prøv under Aktiv søgning');
    } finally {
      setBusy(false);
      dismiss();
      setOpen(false);
    }
  };

  const handleNo = () => {
    dismiss();
    setOpen(false);
  };

  return (
    <AppModal open={open} onClose={handleNo} ariaLabel="Synlig som makker" maxWidthPreset="sm">
      <div className="pm-vindue">
        <div className="pm-vindue-mark" aria-hidden>
          <Bell size={24} strokeWidth={2.25} />
        </div>
        <h2 className="pm-vindue-title">Søger du en fast makker?</h2>
        <p className="pm-vindue-lead" style={{ marginBottom: 10 }}>
          Bliv synlig som makker i <strong>{regionLabel}</strong>:
        </p>
        <ul className="pm-vindue-list">
          <li>Andre spillere kan se dig under Find makker.</li>
          <li>Du får besked, når en spiller på dit niveau også søger.</li>
        </ul>
        <p className="pm-vindue-note" style={{ marginTop: 0 }}>Du kan slå det fra igen under Makkere.</p>
        <div className="pm-vindue-actions">
          <button type="button" className="pm-knap" disabled={busy} onClick={() => void handleYes()}>
            {busy ? 'Aktiverer…' : 'Ja, vis mig som makker'}
          </button>
          <button type="button" className="pm-knap pm-knap--kant" disabled={busy} onClick={handleNo}>
            Nej tak
          </button>
        </div>
      </div>
    </AppModal>
  );
}
