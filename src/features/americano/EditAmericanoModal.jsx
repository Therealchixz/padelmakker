/**
 * "Ret turneringen" (bane, tid og antal spillere) for opretteren af en Americano/Mexicano (før start).
 * Samme opbygning som EditMatchModal for kampe. Gemningen sker i AmericanoTab.
 */
import { useMemo, useState } from 'react'
import { AppModal } from '../../components/AppModal'
import { DateInputField } from '../../components/DateInputField'
import { TalRaekke } from '../../components/opret/OpretDele'
import { VenueRegionPicker } from '../../components/VenueRegionPicker'
import '../../styles/opret-trin.css'
import { countLabel } from '../../lib/danishCount'
import { inputStyle, labelStyle } from '../../lib/platformTheme'
import { TIME_OPTIONS } from '../../lib/timeSlotOptions'
import {
  CUSTOM_COURT_NAME_MAX,
  CUSTOM_VENUE_OPTION,
  MATCH_VENUE_TBD,
  isMatchVenueCustom,
} from '../../lib/matchVenueOptions'
import { buildTournamentEditPatch, initialTournamentEditForm, roundsAfterEdit } from '../../lib/americanoEdit.js'
import { recommendedCourtsPerRound } from '../../lib/americanoRoundRobinSchedule'
import { copenhagenTodayYmd } from '../../lib/matchDisplayUtils';

const fieldStyle = { ...inputStyle, fontSize: '16px', minHeight: 50 }

/** `players`: så mange, der er med nu, så der ikke kan blive færre pladser end det. */
export function EditAmericanoModal({ tournament, venueOptions, players = 0, saving = false, onSave, onClose }) {
  const [form, setForm] = useState(() => initialTournamentEditForm(tournament, venueOptions))
  const [error, setError] = useState('')

  const pickerOptions = useMemo(
    () => [{ id: MATCH_VENUE_TBD, label: 'Ikke valgt endnu', courtId: null }, CUSTOM_VENUE_OPTION, ...venueOptions],
    [venueOptions],
  )
  const timeOptions = TIME_OPTIONS.includes(form.time) ? TIME_OPTIONS : [form.time, ...TIME_OPTIONS]

  const set = (patch) => {
    setForm((f) => ({ ...f, ...patch }))
    setError('')
  }

  const save = () => {
    const { patch, error: err } = buildTournamentEditPatch(form, tournament, venueOptions)
    if (!patch) {
      setError(err)
      return
    }
    onSave(patch)
  }

  return (
    <AppModal open onClose={saving ? undefined : onClose} title="Ret turneringen" maxWidthPreset="md" showClose>
      <div className="pm-vindue">
        <p className="pm-vindue-lead">De tilmeldte spillere får besked om ændringen.</p>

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

        <div className="pm-ret-slots">
          <TalRaekke
            title="Spillere"
            text={`${countLabel(recommendedCourtsPerRound(form.slots), 'bane', 'baner')} og ${countLabel(roundsAfterEdit(tournament, form.slots, Number(form.duration)), 'runde', 'runder')}`}
            value={form.slots}
            min={Math.max(4, players)}
            max={16}
            onChange={(slots) => set({ slots })}
          />
        </div>

        {error ? <p role="alert" className="pm-vindue-error">{error}</p> : null}

        <div className="pm-vindue-actions pm-vindue-actions--row">
          <button type="button" className="pm-knap pm-knap--kant" onClick={onClose} disabled={saving}>Fortryd</button>
          <button type="button" className="pm-knap" onClick={save} disabled={saving}>{saving ? 'Gemmer…' : 'Gem'}</button>
        </div>
      </div>
    </AppModal>
  )
}
