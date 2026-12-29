import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { REGIONS } from '../lib/platformConstants';
import { notifyMakkerWatchersForProfile, makkerMatchToast } from '../lib/makkerWatchUtils';
import {
  isSeekingUiActive,
  buildSeekingProfilePatch,
  buildExpiredSeekingSyncPatch,
  hasSeekingRegion,
  isMakkerNotifyOn,
  seekingFilterPath,
} from '../lib/activeSeeking';
import { FILTER_RETURN_MAKKERE } from '../lib/filterReturnNavigation';
import { AnswerGroup, AnswerRow, AnswerToggle } from './AnswerList';
import { ChoiceSheet } from './ChoiceSheet';

const REGION_OPTIONS = REGIONS.map((r) => ({ value: r, label: r }));

/**
 * "Synlig som makker" på Makkere: til og fra, og vejen til "Besked om nye makkere". To linjer i et hvidt
 * kort, som i indstillingerne. Før stod en forklaring på tre linjer klemt ind ved siden af kontakten
 * og en knap (ejeren 29. dec. 2026: ikke klumpet).
 *
 * @param {{ user: object, showToast: (msg: string) => void, filterReturnTo?: string }} props
 */
export function ActiveSeekingPanel({ user, showToast, filterReturnTo = FILTER_RETURN_MAKKERE }) {
  const navigate = useNavigate();
  const { updateProfile } = useAuth();
  const [localUser, setLocalUser] = useState(null);
  const [busy, setBusy] = useState(false);
  const [regionOpen, setRegionOpen] = useState(false);
  const expirySyncingRef = useRef(false);

  const displayUser = localUser ?? user;
  const active = isSeekingUiActive(displayUser, 'makker');
  const expiredSyncPatch = useMemo(() => buildExpiredSeekingSyncPatch(displayUser), [displayUser]);

  useEffect(() => { setLocalUser(null); }, [user]);

  // "Søger kamp" fra før udløber efter et døgn. Så ryddes det på profilen.
  useEffect(() => {
    if (!expiredSyncPatch || busy || expirySyncingRef.current) return;
    expirySyncingRef.current = true;
    void updateProfile(expiredSyncPatch)
      .then(() => setLocalUser(null))
      .catch((err) => console.warn('expire seeking sync:', err?.message || err))
      .finally(() => { expirySyncingRef.current = false; });
  }, [expiredSyncPatch, busy, updateProfile]);

  const save = useCallback(async (enabled, region) => {
    setBusy(true);
    try {
      const patch = buildSeekingProfilePatch(displayUser, 'makker', enabled, region);
      setLocalUser({ ...displayUser, ...patch });
      await updateProfile(patch);
      if (!enabled) {
        showToast('Andre kan ikke længere se, at du søger en makker.');
      } else {
        const res = await notifyMakkerWatchersForProfile(displayUser.id);
        showToast(makkerMatchToast(res.matches) || 'Du er synlig som makker, til du slår det fra.');
      }
    } catch (err) {
      setLocalUser(null);
      console.warn('active seeking toggle:', err?.message || err);
      showToast('Det blev ikke gemt. Prøv igen.', 'error');
    } finally {
      setBusy(false);
      setRegionOpen(false);
    }
  }, [displayUser, showToast, updateProfile]);

  const toggle = (on) => {
    if (busy) return;
    if (on && !hasSeekingRegion(displayUser, 'makker')) setRegionOpen(true);
    else void save(on);
  };

  return (
    <div className="pm-synlig">
      <AnswerGroup ariaLabel="Synlig som makker">
        <AnswerToggle label="Synlig som makker" checked={active} onChange={toggle} />
        <AnswerRow
          label="Besked om nye makkere"
          value={isMakkerNotifyOn(displayUser) ? 'Til' : 'Fra'}
          aria-haspopup={undefined}
          onClick={() => navigate(seekingFilterPath('makker'), { state: { filterReturnTo } })}
        />
      </AnswerGroup>
      {/* Uden en region ved vi ikke, hvor man vil have besked fra. Valget slår det til med det samme. */}
      <ChoiceSheet
        open={regionOpen}
        title="Hvor vil du spille?"
        options={REGION_OPTIONS}
        value=""
        onPick={(region) => void save(true, region)}
        onClose={() => setRegionOpen(false)}
      />
    </div>
  );
}
