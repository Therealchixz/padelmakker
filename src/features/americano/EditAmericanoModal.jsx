import { TalRaekke } from '../../components/opret/OpretDele'
import { RetVindue } from '../../components/kampe/RetVindue'
import '../../styles/opret-trin.css'
import { countLabel } from '../../lib/danishCount'
import { buildTournamentEditPatch, initialTournamentEditForm, roundsAfterEdit } from '../../lib/americanoEdit.js'
import { recommendedCourtsPerRound } from '../../lib/americanoRoundRobinSchedule'

/**
 * "Ret turneringen" (bane, tid og antal spillere) for opretteren af en Americano/Mexicano, før den er
 * startet. Gemmes i AmericanoTab. `players`: så mange, der er med nu; der kan ikke blive færre pladser.
 */
export function EditAmericanoModal({ tournament, venueOptions, players = 0, saving = false, onSave, onClose }) {
  return (
    <RetVindue
      title="Ret turneringen"
      start={() => initialTournamentEditForm(tournament, venueOptions)}
      venueOptions={venueOptions}
      saving={saving}
      build={(form) => buildTournamentEditPatch(form, tournament, venueOptions)}
      onSave={onSave}
      onClose={onClose}
    >
      {(form, set) => (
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
      )}
    </RetVindue>
  )
}
