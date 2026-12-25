import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { AppModal } from '../components/AppModal';
import { PadelSetCard } from '../components/PadelSetCard';
import { ResultReceipt } from '../components/kampe/ResultReceipt';
import { ResultatTavle } from '../components/kampe/ResultatTavle';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { isDecided, liveSetsOf } from '../lib/liveSets';
import { isMatchOver, mayStillPlay } from '../lib/matchLifecycle';
import { setsFromSubmitted } from '../lib/matchResultScore';
import { emptySetForm, padelSetToForm, readSetForm } from '../lib/padelSetForm';
import { isSuperTiebreak, padelOutcome, padelSetWinner } from '../lib/padelSetRules';
import { setRulesText } from '../lib/padelSetText';
import '../styles/saet.css';

const isSuperSet = (set) => Boolean(set)
  && isSuperTiebreak(set.setNumber, set.tiebreakTeam1, set.tiebreakTeam2, set.gamesTeam1, set.gamesTeam2);

/** Et gemt sæt: flueben, tallene og "Ret". */
function SavedSet({ number, score, winner, team1, team2, onEdit, disabled }) {
  const rows = [
    { key: 'team1', name: team1, games: score.team1, tb: score.tb1 },
    { key: 'team2', name: team2, games: score.team2, tb: score.tb2 },
  ];
  return (
    <section className="pm-saet" aria-label={`Sæt ${number}, gemt`}>
      <header className="pm-saet-head">
        <h3>Sæt {number}</h3>
        <span className="pm-saet-ok"><Check size={15} strokeWidth={3} aria-hidden />Gemt</span>
        {onEdit ? (
          <button type="button" className="pm-saet-ret pm-hit-44" onClick={onEdit} disabled={disabled} aria-label={`Ret sæt ${number}`}>Ret</button>
        ) : null}
      </header>
      {rows.map((row) => (
        <p key={row.key} className={winner === row.key ? 'pm-saet-row pm-saet-row--won' : 'pm-saet-row'}>
          <span>{row.name}</span>
          <b>{row.games}{row.tb != null ? <sup>{row.tb}</sup> : null}</b>
        </p>
      ))}
    </section>
  );
}

/**
 * Stillingen i ens egen 2v2-kamp (ejeren 25. dec. 2026): man skriver ét sæt, gemmer det og ser
 * fluebenet, og så kommer det næste frem. "Afslut kampen" viser resultatet, før det sendes til
 * modstanderne, og her lukker man også en kamp, der ikke skal tælle.
 *
 * `startAtEnd`: åbn direkte på "Afslut kampen".
 */
export function KampSaetModal({
  team1Names, team2Names, match, guestMatch = false, startAtEnd = false, onSaveSet, onSend, onCloseWithoutResult, onClose,
}) {
  const ask = useConfirm();
  const saved = liveSetsOf(match);
  const savedScores = setsFromSubmitted(saved);
  const decided = isDecided(saved);
  const [atEnd, setAtEnd] = useState(startAtEnd);
  /** Det gemte sæt, man er ved at rette (0-2), ellers null. */
  const [editing, setEditing] = useState(null);
  /** Tallene, man er ved at skrive, og hvilket sæt de hører til. */
  const [draft, setDraft] = useState(null);
  const [triedSave, setTriedSave] = useState(false);
  /** 'save' | 'send' | '' */
  const [busy, setBusy] = useState('');
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const [news, setNews] = useState('');
  const [sent, setSent] = useState(null);
  const cardRef = useRef(null);

  const retting = editing != null && editing < saved.length ? editing : null;
  const index = retting ?? (decided ? null : saved.length);
  const draftKey = `${retting != null ? 'ret' : 'nyt'}-${index}`;
  const current = draft?.key === draftKey ? draft : {
    key: draftKey,
    form: retting != null ? padelSetToForm(saved[retting]) : emptySetForm(),
    superTiebreak: retting != null && isSuperSet(saved[retting]),
    touched: false,
  };
  const typed = index == null ? null : readSetForm(index, current.form, current.superTiebreak);
  const unsaved = Boolean(typed && current.touched && !typed.empty);

  const change = (patch) => {
    setDraft((old) => {
      const base = old?.key === draftKey ? old : current;
      return { ...base, ...(typeof patch === 'function' ? patch(base) : patch), touched: true };
    });
    setError('');
    setNews('');
  };

  // Har en af de andre gemt sættet imens, rykker man videre til det næste og får det at vide.
  const seenRef = useRef(saved.length);
  /** Det sæt, man selv har sendt sidst: det skal ikke meldes som de andres. */
  const mineRef = useRef(0);
  useEffect(() => {
    if (saved.length > seenRef.current) {
      setError('');
      if (saved.length !== mineRef.current) setNews(`En af de andre har gemt sæt ${saved.length}.`);
    }
    seenRef.current = saved.length;
  }, [saved.length]);

  // Det næste sæt skal kunne ses, uden at man selv ruller.
  useEffect(() => {
    if (!atEnd) cardRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [draftKey, atEnd]);

  const startEditing = (i) => { setEditing(i); setDraft(null); setTriedSave(false); setError(''); setNews(''); };
  const stopEditing = () => startEditing(null);

  const run = async (kind, action) => {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(kind);
    setError('');
    setNews('');
    try {
      const outcome = await action();
      if (!outcome?.ok) setError(outcome?.reason || 'Det lykkedes ikke. Prøv igen.');
      return outcome;
    } finally {
      busyRef.current = false;
      setBusy('');
    }
  };

  const saveSet = async () => {
    setTriedSave(true);
    if (!typed?.done) return false;
    const number = index + 1;
    mineRef.current = number;
    const outcome = await run('save', () => onSaveSet(number, typed.set, retting != null));
    if (!outcome?.ok) return false;
    startEditing(null);
    // De samme tal: så er det enten ens egne, der nåede frem, før nettet faldt ud, eller I er enige.
    const theirs = outcome.already ? liveSetsOf({ live_sets: outcome.sets })[index] : null;
    const other = theirs && (theirs.gamesTeam1 !== typed.set.gamesTeam1 || theirs.gamesTeam2 !== typed.set.gamesTeam2);
    setNews(other ? `En af de andre har allerede gemt sæt ${number}.` : `Sæt ${number} er gemt.`);
    return true;
  };

  const deleteSet = async () => {
    const number = index + 1;
    const ok = await ask({ title: `Slet sæt ${number}?`, description: 'Så kan I skrive det igen.', confirmLabel: 'Slet sættet', cancelLabel: 'Fortryd', danger: true });
    if (!ok) return;
    const outcome = await run('save', () => onSaveSet(number, null, true));
    if (outcome?.ok) { startEditing(null); setNews(`Sæt ${number} er slettet.`); }
  };

  const goToEnd = async () => {
    // Et færdigt sæt, der ikke er gemt, gemmes først. Et sæt, I stoppede midt i, tæller med som det er.
    if (typed && !typed.empty && !typed.stopped && !(await saveSet())) return;
    setError('');
    setNews('');
    setTriedSave(false);
    setAtEnd(true);
  };

  const backToSets = () => { setAtEnd(false); setError(''); };

  const requestClose = async () => {
    if (busyRef.current) return;
    if (unsaved && !(await ask({
      title: `Sæt ${index + 1} er ikke gemt`,
      description: 'Lukker du nu, skal tallene skrives igen.',
      confirmLabel: 'Luk alligevel',
      cancelLabel: 'Bliv her',
    }))) return;
    onClose();
  };

  // Resultatet, som det bliver sendt: de gemte sæt og det sidste, hvis I stoppede midt i det.
  const finalSets = retting == null && typed?.stopped ? [...saved, typed.set] : saved;
  const outcome = padelOutcome(finalSets);
  // Skrives resultatet først næste dag, er der ikke noget at spille videre på.
  const stillPlaying = !isMatchOver(match) || mayStillPlay(match);

  const send = async () => {
    if (outcome.error !== null) return;
    const result = { team1: team1Names, team2: team2Names, sets: finalSets, winner: outcome.winner, completed: true };
    const answer = await run('send', () => onSend(result));
    if (answer?.ok) setSent({ result, settled: Boolean(answer.settledAtOnce) });
  };

  if (sent) {
    return (
      <ResultReceipt
        result={sent.result}
        team1Names={team1Names}
        team2Names={team2Names}
        match={match}
        settled={sent.settled}
        guestMatch={guestMatch}
        onClose={onClose}
      />
    );
  }

  const setsWon = (team) => saved.filter((set) => padelSetWinner(set) === team).length;
  const nameOf = (team) => (team === 'team1' ? team1Names : team2Names);
  const editor = index == null ? null : (
    <PadelSetCard
      key={draftKey}
      cardRef={cardRef}
      number={index + 1}
      form={current.form}
      onChange={(update) => change((base) => ({ form: update(base.form) }))}
      team1={team1Names}
      team2={team2Names}
      winner={typed.winner}
      superTiebreak={current.superTiebreak}
      onSuperTiebreak={index === 2 ? (on) => change({ superTiebreak: on }) : undefined}
      error={triedSave && !typed.done
        ? (typed.empty ? `Skriv tallene fra sæt ${index + 1} først.`
          : typed.stopped ? 'Sættet er ikke færdigt endnu. Stopper I her, så tryk "Afslut kampen".' : typed.error)
        : null}
    >
      <button type="button" className="pm-knap pm-knap--lime pm-saet-gem" aria-disabled={!typed.done || Boolean(busy)} onClick={() => { void saveSet(); }}>
        {busy === 'save' ? 'Gemmer…' : `Gem sæt ${index + 1}`}
      </button>
      {retting != null ? (
        <div className="pm-saet-under">
          <button type="button" className="pm-knap pm-knap--tekst" onClick={stopEditing} disabled={Boolean(busy)}>Fortryd</button>
          {retting === saved.length - 1 ? (
            <button type="button" className="pm-knap pm-knap--tekst pm-saet-slet" onClick={() => { void deleteSet(); }} disabled={Boolean(busy)}>Slet sættet</button>
          ) : null}
        </div>
      ) : null}
    </PadelSetCard>
  );

  return (
    <AppModal open onClose={() => { void requestClose(); }} title={atEnd ? 'Afslut kampen' : 'Stillingen'} showClose maxWidthPreset="md">
      {atEnd ? (
        <div className="pm-vindue pm-saet-slut">
          {finalSets.length > 0 && outcome.error === null ? (
            <>
              <ResultatTavle team1={team1Names} team2={team2Names} sets={setsFromSubmitted(finalSets)} winner={outcome.winner} />
              {outcome.unfinished ? <p className="pm-vindue-note">Sæt {finalSets.length} blev ikke spillet færdigt.</p> : null}
              <p className="pm-vindue-note">
                {guestMatch ? 'Kampen tæller ikke i ELO, fordi der er en gæst med.' : 'Modstanderne skal godkende resultatet, før det tæller.'}
              </p>
              {error ? <p className="pm-vindue-error" role="alert">{error}</p> : null}
              <div className="pm-vindue-actions">
                <button type="button" className="pm-knap pm-knap--lime" disabled={Boolean(busy)} onClick={() => { void send(); }}>
                  {busy === 'send' ? 'Sender…' : 'Send resultat'}
                </button>
                <button type="button" className="pm-knap pm-knap--kant" disabled={Boolean(busy)} onClick={backToSets}>
                  {decided ? 'Ret et sæt' : stillPlaying ? 'Spil videre' : 'Skriv flere sæt'}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="pm-vindue-lead">I har ikke gemt nogen sæt endnu.</p>
              <div className="pm-vindue-actions">
                <button type="button" className="pm-knap pm-knap--lime" onClick={backToSets}>Skriv sæt 1</button>
              </div>
            </>
          )}
          <button type="button" className="pm-knap pm-knap--tekst pm-saet-slet pm-saet-uden" disabled={Boolean(busy)} onClick={onCloseWithoutResult}>
            Luk kampen uden resultat
          </button>
        </div>
      ) : (
        <div className="pm-vindue pm-score">
          <div className="pm-score-head pm-score-head--vindue pm-saet-top">
            <details className="pm-score-rules">
              <summary>Hvordan regnes et sæt?</summary>
              <p>{setRulesText({ mayStopEarly: true })}</p>
            </details>
            {saved.length > 0 ? <span className="pm-score-tally">{setsWon('team1')}–{setsWon('team2')} i sæt</span> : null}
          </div>

          {saved.map((set, i) => (i === retting ? <div key={set.setNumber}>{editor}</div> : (
            <SavedSet
              key={set.setNumber}
              number={set.setNumber}
              score={savedScores[i]}
              winner={padelSetWinner(set)}
              team1={team1Names}
              team2={team2Names}
              onEdit={retting == null ? () => startEditing(i) : null}
              disabled={Boolean(busy)}
            />
          )))}
          {retting == null ? editor : null}

          {/* Pladsen er der hele tiden, så knappen under ikke hopper. */}
          {retting == null ? (
            <p className="pm-score-outcome" role="status">
              {news || (decided ? `${nameOf(padelOutcome(saved).winner)} har vundet kampen.` : '')}
            </p>
          ) : null}
          {error ? <p className="pm-vindue-error pm-saet-fejl" role="alert">{error}</p> : null}

          {retting == null ? (
            <button
              type="button"
              className={decided ? 'pm-knap pm-knap--lime pm-saet-afslut' : 'pm-knap pm-knap--kant pm-saet-afslut'}
              disabled={Boolean(busy)}
              onClick={() => { void goToEnd(); }}
            >
              Afslut kampen
            </button>
          ) : null}
        </div>
      )}
    </AppModal>
  );
}
