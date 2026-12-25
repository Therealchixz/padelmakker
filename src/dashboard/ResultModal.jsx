import { useState } from 'react';
import { AppModal } from '../components/AppModal';
import PadelMatchResultInput from '../components/PadelMatchResultInput';
import { ResultReceipt } from '../components/kampe/ResultReceipt';
import { matchResultRowToPadelResult } from '../lib/matchResultFromRow';

/**
 * Alle sæt på én gang: når man retter sit eget resultat, eller når en admin skriver det. Spillerne
 * selv gemmer sæt for sæt (KampSaetModal).
 *
 * `current`: ens eget resultat, der ikke er bekræftet endnu, og som skal rettes.
 */
export function ResultModal({ team1Names, team2Names, match, guestMatch = false, current = null, onSubmit, onClose }) {
  // Huskes fra start: når det gamle slettes undervejs, må vinduet ikke tømmes for det, man har tastet.
  const [editing] = useState(current);
  const [phase, setPhase] = useState('form'); // 'form' | 'loading' | 'success' | 'error'
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedResult, setSubmittedResult] = useState(null);
  // Var begge modstandere gæster, er der ingen til at bekræfte, og kampen er slut.
  const [settled, setSettled] = useState(false);

  const handleSubmit = async (padelResult) => {
    setPhase('loading');
    try {
      const outcome = await onSubmit(padelResult, editing);
      if (outcome && outcome.ok === false) {
        setErrorMsg(outcome.reason || 'Resultatet er ikke gyldigt. Prøv igen.');
        setPhase('error');
        return;
      }
      setSubmittedResult(padelResult);
      setSettled(Boolean(outcome?.settledAtOnce));
      setPhase('success');
    } catch (e) {
      setErrorMsg(e?.message || 'Prøv igen');
      setPhase('error');
    }
  };

  if (phase === 'success') {
    return (
      <ResultReceipt
        result={submittedResult}
        team1Names={team1Names}
        team2Names={team2Names}
        match={match}
        settled={settled}
        guestMatch={guestMatch}
        onClose={onClose}
      />
    );
  }

  return (
    <AppModal open onClose={phase === 'loading' ? undefined : onClose} title={editing ? 'Ret resultatet' : 'Indtast resultat'} showClose={phase !== 'loading'} maxWidthPreset="md">
      <div className="pm-vindue">
        {phase === 'error' ? <p className="pm-vindue-error" role="alert" style={{ margin: '0 0 14px' }}>{errorMsg}</p> : null}
        <PadelMatchResultInput
          playersEditable={false}
          mayStopEarly
          title=""
          submitLabel={phase === 'loading' ? 'Sender…' : undefined}
          initialData={editing
            ? matchResultRowToPadelResult(editing, team1Names, team2Names)
            : { team1: team1Names, team2: team2Names, sets: [], winner: null, completed: false }}
          onSubmit={(result) => { if (phase !== 'loading') void handleSubmit(result); }}
          onCancel={phase === 'loading' ? undefined : onClose}
        />
      </div>
    </AppModal>
  );
}
