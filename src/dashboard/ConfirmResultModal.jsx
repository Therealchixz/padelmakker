import { AppModal } from '../components/AppModal';
import { ResultatSvar } from '../components/kampe/ResultatSvar';

/** "Bekræft resultat", når man selv åbner det fra kampen. */
export function ConfirmResultModal({
  open,
  onClose,
  matchResult,
  match,
  team1Names,
  team2Names,
  submitterName,
  guestMatch = false,
  onConfirm,
  onReject,
  busy = false,
}) {
  if (!open || !matchResult) return null;

  return (
    <AppModal open onClose={busy ? undefined : onClose} title="Bekræft resultat" maxWidthPreset="sm" showClose>
      <ResultatSvar
        submitterName={submitterName}
        match={match}
        matchResult={matchResult}
        team1Names={team1Names}
        team2Names={team2Names}
        busy={busy}
        guestMatch={guestMatch}
        onConfirm={onConfirm}
        onReject={onReject}
      />
    </AppModal>
  );
}
