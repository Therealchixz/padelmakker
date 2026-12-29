import { useId, useMemo, useState } from 'react';
import { AppModal } from '../AppModal';
import { DateInputField } from '../DateInputField';
import { VenueRegionPicker } from '../VenueRegionPicker';
import { VARIGHEDER } from '../opret/OpretDele';
import { TIME_OPTIONS } from '../../lib/timeSlotOptions';
import {
  CUSTOM_COURT_NAME_MAX,
  CUSTOM_VENUE_OPTION,
  MATCH_VENUE_TBD,
  isMatchVenueCustom,
} from '../../lib/matchVenueOptions';
import { copenhagenTodayYmd } from '../../lib/matchDisplayUtils';

/**
 * Vinduet, hvor opretteren retter bane, dag og tid, før der spilles. Det samme til en 2v2-kamp
 * (EditMatchModal) og en Americano/Mexicano (EditAmericanoModal).
 *
 * @param {{
 *   title: string, start: any, venueOptions: any[], saving?: boolean,
 *   build: (form: any) => { patch?: any, error?: string }, onSave: (patch: any) => void, onClose: () => void,
 *   children?: (form: any, set: (patch: any) => void) => import('react').ReactNode,
 * }} props `build` laver det, der skal gemmes, eller siger, hvad der mangler.
 */
export function RetVindue({ title, start, venueOptions, saving = false, build, onSave, onClose, children = undefined }) {
  const [form, setForm] = useState(start);
  const [error, setError] = useState('');
  const id = useId();

  const venues = useMemo(
    () => [{ id: MATCH_VENUE_TBD, label: 'Ikke valgt endnu', courtId: null }, CUSTOM_VENUE_OPTION, ...venueOptions],
    [venueOptions],
  );
  // Tider uden for listen (fx 18:15) kan stadig vælges.
  const times = TIME_OPTIONS.includes(form.time) ? TIME_OPTIONS : [form.time, ...TIME_OPTIONS];

  const set = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setError('');
  };

  const save = () => {
    const { patch, error: missing } = build(form);
    if (patch) onSave(patch);
    else setError(missing);
  };

  return (
    <AppModal open onClose={saving ? undefined : onClose} title={title} maxWidthPreset="md" showClose>
      <div className="pm-vindue">
        <p className="pm-vindue-lead">De andre får besked, når du gemmer.</p>

        <span className="pm-vindue-label">Hvor skal I spille?</span>
        <VenueRegionPicker
          value={form.venue}
          onChange={(venue) => set({ venue })}
          options={venues}
          placeholder="Ikke valgt endnu"
          ariaLabel="Vælg bane"
        />
        {isMatchVenueCustom(form.venue) ? (
          <input
            type="text"
            className="pm-vindue-field"
            style={{ marginTop: 8 }}
            value={form.custom_court}
            onChange={(e) => set({ custom_court: e.target.value.slice(0, CUSTOM_COURT_NAME_MAX) })}
            placeholder="Fx Padelhallen Køge"
            aria-label="Banens navn"
            maxLength={CUSTOM_COURT_NAME_MAX}
            autoFocus
          />
        ) : null}

        <label className="pm-vindue-label" htmlFor={`${id}-dato`}>Dato</label>
        <DateInputField
          id={`${id}-dato`}
          className="pm-vindue-dato"
          value={form.date}
          min={copenhagenTodayYmd()}
          onChange={(e) => set({ date: e.target.value })}
          inputStyle={{ marginBottom: 0 }}
        />

        <div className="pm-vindue-to">
          <div>
            <label className="pm-vindue-label" htmlFor={`${id}-tid`}>Starttid</label>
            <select id={`${id}-tid`} className="pm-vindue-field" value={form.time} onChange={(e) => set({ time: e.target.value })}>
              {times.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="pm-vindue-label" htmlFor={`${id}-varighed`}>Varighed</label>
            <select id={`${id}-varighed`} className="pm-vindue-field" value={form.duration} onChange={(e) => set({ duration: e.target.value })}>
              {VARIGHEDER.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
            </select>
          </div>
        </div>

        {children?.(form, set)}

        {error ? <p role="alert" className="pm-vindue-error">{error}</p> : null}

        <div className="pm-vindue-actions pm-vindue-actions--row">
          <button type="button" className="pm-knap pm-knap--kant" onClick={onClose} disabled={saving}>Fortryd</button>
          <button type="button" className="pm-knap" onClick={save} disabled={saving}>{saving ? 'Gemmer…' : 'Gem'}</button>
        </div>
      </div>
    </AppModal>
  );
}
