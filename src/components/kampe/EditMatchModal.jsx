/**
 * "Ret bane, dato og tid" for opretteren af en kamp (før den er startet).
 * Man vælger bare banen, man skal spille på (eller skriver den selv, hvis
 * den ikke er på listen). Selve gemningen sker i KampeTab.
 */
import { useMemo, useState } from 'react';
import { AppModal } from '../AppModal';
import { DateInputField } from '../DateInputField';
import { VenueRegionPicker } from '../VenueRegionPicker';
import { inputStyle, labelStyle } from '../../lib/platformTheme';
import { TIME_OPTIONS } from '../../lib/timeSlotOptions';
import {
  CUSTOM_COURT_NAME_MAX,
  CUSTOM_VENUE_OPTION,
  MATCH_VENUE_TBD,
  isMatchVenueCustom,
} from '../../lib/matchVenueOptions';
import { buildMatchEditPatch, initialMatchEditForm } from '../../lib/matchEdit.js';
import { copenhagenTodayYmd } from '../../lib/matchDisplayUtils';

const fieldStyle = { ...inputStyle, fontSize: '16px', minHeight: 50 };

export function EditMatchModal({ match, venueOptions, saving = false, onSave, onClose }) {
  const [form, setForm] = useState(() => initialMatchEditForm(match, venueOptions));
  const [error, setError] = useState('');

  const pickerOptions = useMemo(
    () => [{ id: MATCH_VENUE_TBD, label: 'Ikke valgt endnu', courtId: null }, CUSTOM_VENUE_OPTION, ...venueOptions],
    [venueOptions],
  );
  // Tidspunkter uden for listen (fx 18:15) bevares som valgmulighed.
  const timeOptions = TIME_OPTIONS.includes(form.time) ? TIME_OPTIONS : [form.time, ...TIME_OPTIONS];

  const set = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setError('');
  };

  const save = () => {
    const { patch, error: err } = buildMatchEditPatch(form, match, venueOptions);
    if (!patch) {
      setError(err);
      return;
    }
    onSave?.(patch);
  };

  return (
    <AppModal open onClose={saving ? undefined : onClose} title="Ret bane, dato og tid" maxWidthPreset="md" showClose>
      <div className="pm-vindue">
        <p className="pm-vindue-lead">De andre spillere får besked om ændringen.</p>

        <label style={labelStyle}>Hvor skal I spille?</label>
        <VenueRegionPicker
          value={form.venue}
          onChange={(id) => set({ venue: id })}
          options={pickerOptions}
          placeholder="Ikke valgt endnu"
          ariaLabel="Vælg bane"
        />
        {isMatchVenueCustom(form.venue) ? (
          <input
            type="text"
            value={form.custom_court}
            onChange={(e) => set({ custom_court: e.target.value.slice(0, CUSTOM_COURT_NAME_MAX) })}
            placeholder="Fx Padelhallen Køge"
            aria-label="Banens navn"
            maxLength={CUSTOM_COURT_NAME_MAX}
            autoFocus
            style={{ ...fieldStyle, marginTop: 8 }}
          />
        ) : null}

        <div className="pm-form-2col" style={{ marginTop: 14 }}>
          <div style={{ minWidth: 0 }}>
            <DateInputField
              label="Dato"
              labelStyle={labelStyle}
              value={form.date}
              min={copenhagenTodayYmd()}
              onChange={(e) => set({ date: e.target.value })}
              inputStyle={{ ...fieldStyle, marginBottom: 0 }}
            />
          </div>
          <div>
            <label style={labelStyle}>Starttid</label>
            <select value={form.time} onChange={(e) => set({ time: e.target.value })} style={fieldStyle}>
              {timeOptions.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={labelStyle}>Varighed</label>
            <select value={form.duration} onChange={(e) => set({ duration: e.target.value })} style={fieldStyle}>
              <option value="60">1 time</option>
              <option value="90">1½ time</option>
              <option value="120">2 timer</option>
              <option value="150">2½ timer</option>
              <option value="180">3 timer</option>
            </select>
          </div>
        </div>

        {error ? <p role="alert" className="pm-vindue-error">{error}</p> : null}

        <div className="pm-vindue-actions pm-vindue-actions--row">
          <button type="button" className="pm-knap pm-knap--kant" onClick={onClose} disabled={saving}>Fortryd</button>
          <button type="button" className="pm-knap" onClick={save} disabled={saving}>{saving ? 'Gemmer…' : 'Gem'}</button>
        </div>
      </div>
    </AppModal>
  );
}
