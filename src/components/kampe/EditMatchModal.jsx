import { RetVindue } from './RetVindue';
import { buildMatchEditPatch, initialMatchEditForm } from '../../lib/matchEdit.js';

/** "Ret bane, dato og tid" for opretteren af en kamp, før den er startet. Gemmes i KampeTab. */
export function EditMatchModal({ match, venueOptions, saving = false, onSave, onClose }) {
  return (
    <RetVindue
      title="Ret bane, dato og tid"
      start={() => initialMatchEditForm(match, venueOptions)}
      venueOptions={venueOptions}
      saving={saving}
      build={(form) => buildMatchEditPatch(form, match, venueOptions)}
      onSave={onSave}
      onClose={onClose}
    />
  );
}
