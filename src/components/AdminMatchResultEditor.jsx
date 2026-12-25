import { useMemo, useState } from 'react';
import { AppModal } from './AppModal';
import PadelMatchResultInput from './PadelMatchResultInput';
import { adminCorrectMatchResultAndRecalcElo } from '../lib/adminCorrectMatchResult';
import { buildMatchResultUpdateFields } from '../lib/matchResultPayload';
import { matchResultRowToPadelResult } from '../lib/matchResultFromRow';
import { validateMatchRosterForElo, validateSubmittedPadelResult } from '../lib/padelResultGuards';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { mapUserFacingError } from '../lib/userFacingErrors';
import '../styles/liga-detalje.css';

export function AdminMatchResultEditor({ match, matchResult, players, onClose, onSaved }) {
  const ask = useConfirm();
  const [busy, setBusy] = useState(false);

  const team1 = (players || []).filter((p) => Number(p.team) === 1);
  const team2 = (players || []).filter((p) => Number(p.team) === 2);
  const team1Names = team1.map((p) => p.profiles?.full_name || p.user_name || 'Spiller').join(' / ');
  const team2Names = team2.map((p) => p.profiles?.full_name || p.user_name || 'Spiller').join(' / ');

  const initialData = useMemo(
    () => matchResultRowToPadelResult(matchResult, team1Names || 'Hold 1', team2Names || 'Hold 2'),
    [matchResult, team1Names, team2Names],
  );

  const handleSubmit = async (result) => {
    const rosterCheck = validateMatchRosterForElo(players);
    if (!rosterCheck.ok) {
      await ask({ message: rosterCheck.reason, notice: true });
      return;
    }
    const resultCheck = validateSubmittedPadelResult(result);
    if (!resultCheck.ok) {
      await ask({ message: resultCheck.reason, notice: true });
      return;
    }

    const ok = await ask({
      message:
        'Ret resultatet og genberegn ELO for alle fire spillere? Dette kan ikke fortrydes automatisk.',
      confirmLabel: 'Ja, ret og genberegn',
      danger: true,
    });
    if (!ok) return;

    setBusy(true);
    try {
      const fields = buildMatchResultUpdateFields({ players, result });
      const res = await adminCorrectMatchResultAndRecalcElo(matchResult.id, fields);
      await ask({
        message: `Resultat opdateret (${fields.score_display}). ELO er genberegnet for ${res.elo?.players_updated ?? 4} spillere.`,
        notice: true,
      });
      onSaved?.();
      onClose?.();
    } catch (e) {
      await ask({ message: mapUserFacingError(e, 'Resultatet blev ikke rettet. Prøv igen.'), notice: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppModal
      open
      onClose={onClose}
      title="Ret resultat"
      showClose={!busy}
      maxWidth={520}
      zIndex={1100}
      closeOnBackdrop={!busy}
      closeOnEscape={!busy}
    >
      <div className="pm-vindue">
        {/* Bliver stående, mens der gemmes, så tallene ikke forsvinder, hvis det går galt. */}
        <fieldset className="pm-ld-edit-form" disabled={busy}>
          <PadelMatchResultInput
            playersEditable={false}
            mayStopEarly
            title=""
            submitLabel={busy ? 'Gemmer…' : 'Gem'}
            note={`${match?.court_name ? `${match.court_name}. ` : ''}ELO bliver regnet om for alle fire spillere.`}
            initialData={initialData}
            onSubmit={(r) => { void handleSubmit(r); }}
            onCancel={onClose}
          />
        </fieldset>
      </div>
    </AppModal>
  );
}
