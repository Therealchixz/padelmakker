import { useState } from 'react';
import { AppModal } from '../components/AppModal';
import { KvitteringTop } from '../components/KvitteringTop';
import PadelMatchResultInput from '../components/PadelMatchResultInput';
import { ResultatTavle } from '../components/kampe/ResultatTavle';
import { matchResultRowToPadelResult } from '../lib/matchResultFromRow';
import { setsFromSubmitted } from '../lib/matchResultScore';
import { formatMatchDateHeadlineDa, matchTimeLabel } from '../lib/matchDisplayUtils';

/** Kvitteringen, når resultatet er sendt: samme mørke top og lime flueben som efter "Opret kamp". */
function ResultReceipt({ result, team1Names, team2Names, match, onClose, settled, guestMatch }) {
  const when = match
    ? [formatMatchDateHeadlineDa(match.date), matchTimeLabel(match), match.court_name].filter(Boolean).join(' · ')
    : '';
  const next = settled
    ? 'Jeres modstandere var gæster, så ingen skal godkende det. Kampen tæller ikke i ELO.'
    : guestMatch
      ? 'Modstanderne skal godkende det. Kampen tæller ikke i ELO, fordi der var en gæst med.'
      : 'Modstanderne har fået besked. Når de har godkendt det, tæller det med i statistik og ELO.';

  return (
    <div className="pm-kvit">
      <KvitteringTop title={settled ? 'Resultatet er gemt' : 'Resultatet er sendt'} text={when} />
      <div className="pm-kvit-body">
        <ResultatTavle
          team1={team1Names}
          team2={team2Names}
          sets={setsFromSubmitted(result?.sets)}
          winner={result?.winner}
        />
        <p className="pm-kvit-news">{next}</p>
      </div>
      <footer className="pm-kvit-foot">
        <button type="button" className="pm-kvit-share" onClick={onClose}>Færdig</button>
      </footer>
    </div>
  );
}

/** `current`: ens eget resultat, der ikke er bekræftet endnu, og som skal rettes. */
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
      <AppModal
        open
        onClose={onClose}
        ariaLabel={settled ? 'Resultatet er gemt' : 'Resultatet er sendt'}
        className="pm-kvit-bag"
        maxWidth="480px"
        zIndex={1200}
        contentStyle={{ border: 0, borderRadius: 'var(--pm-radius-lg)', background: 'var(--pm-bg)' }}
      >
        <ResultReceipt
          result={submittedResult}
          team1Names={team1Names}
          team2Names={team2Names}
          match={match}
          settled={settled}
          guestMatch={guestMatch}
          onClose={onClose}
        />
      </AppModal>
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
