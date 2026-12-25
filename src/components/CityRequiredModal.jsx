import { useState } from 'react';
import { AppModal } from './AppModal';
import { CityPlaceSearchField } from './CityPlaceSearchField';
import { inputStyle } from '../lib/platformTheme';
import {
  isValidCityPlace,
  hasIncompleteCityProfile,
  resolveCityPlaceFromName,
} from '../lib/dawaPlaceSearch';
import { mapUserFacingError } from '../lib/userFacingErrors';

/**
 * Blokerende modal: kræver by + koordinater før dashboard kan bruges.
 * Vis når profil mangler DAWA-sted (ingen by eller by uden lat/lng).
 */
export function CityRequiredModal({ open, user, onSaved, showToast }) {
  const incomplete = hasIncompleteCityProfile(user);
  const [place, setPlace] = useState(null);
  const [saving, setSaving] = useState(false);

  const savePlace = async (resolved) => {
    if (!isValidCityPlace(resolved) || !onSaved) return false;
    await onSaved({
      city: resolved.city,
      latitude: resolved.latitude,
      longitude: resolved.longitude,
    });
    showToast?.('By gemt. Afstande vises nu på Makkere', 'success');
    return true;
  };

  const handleConfirmStored = async () => {
    const name = String(user?.city || '').trim();
    if (!name) return;
    setSaving(true);
    try {
      const resolved = await resolveCityPlaceFromName(name);
      if (!resolved) {
        showToast?.('Kunne ikke finde byen automatisk. Vælg den på listen.', 'error');
        return;
      }
      setPlace(resolved);
      await savePlace(resolved);
    } catch (e) {
      showToast?.(mapUserFacingError(e, 'Byen kunne ikke slås op. Prøv igen.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!isValidCityPlace(place)) {
      showToast?.('Vælg din by fra listen', 'error');
      return;
    }
    setSaving(true);
    try {
      await savePlace(place);
    } catch (e) {
      showToast?.(mapUserFacingError(e, 'Byen blev ikke gemt. Prøv igen.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const placeReady = isValidCityPlace(place);

  return (
    <AppModal
      open={open}
      onClose={() => {}}
      closeOnBackdrop={false}
      closeOnEscape={false}
      closeOnBack={false}
      title={incomplete ? 'Bekræft din by' : 'Tilføj din by'}
      maxWidthPreset="sm"
      zIndex={1400}
    >
      <div className="pm-vindue">
        <p className="pm-vindue-lead">
          {incomplete ? (
            <>
              Du har skrevet <strong>{user.city}</strong>, men vi mangler at vide præcis, hvor det er, for at kunne
              vise afstanden til andre makkere. Bekræft byen, eller vælg en anden på listen.
            </>
          ) : (
            <>
              Så kan andre se ca. afstand til dig på Makkere, og vi kan tippe dig om kampe i nærheden.
              Vi følger dig ikke med GPS.
            </>
          )}
        </p>
        <label className="pm-vindue-label" htmlFor="city-required-modal" style={{ marginTop: 0 }}>By eller postnummer</label>
        <CityPlaceSearchField
          id="city-required-modal"
          required
          inline
          value={place}
          onChange={setPlace}
          seedQuery={user?.city || ''}
          inputStyle={{ ...inputStyle, fontSize: 16, minHeight: 50, marginBottom: 0 }}
          placeholder="Fx Aalborg eller 9000"
        />
        <div className="pm-vindue-actions">
          {incomplete && !placeReady ? (
            <button type="button" className="pm-knap" disabled={saving} onClick={() => { void handleConfirmStored(); }}>
              {saving ? 'Gemmer…' : `Bekræft ${user.city}`}
            </button>
          ) : (
            <button type="button" className="pm-knap" disabled={saving || !placeReady} onClick={() => { void handleSave(); }}>
              {saving ? 'Gemmer…' : 'Gem by'}
            </button>
          )}
        </div>
      </div>
    </AppModal>
  );
}
