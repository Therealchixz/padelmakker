import React, { useMemo, useRef, useState } from "react";

import { PadelSetCard, type PadelSet, type SetForm } from "./PadelSetCard";
import { scrollFormFieldIntoView, scrollToFieldById } from "../lib/formValidationScroll";
import { formToPadelSet, isSetEmpty, padelSetToForm, setFormError } from "../lib/padelSetForm";
import { finishedSet, isSuperTiebreak, isUnfinishedSet, ONLY_LAST_SET, padelOutcome, padelSetWinner } from "../lib/padelSetRules";
import { setRulesText } from "../lib/padelSetText";
import "../styles/score-h.css";

/* ═══════════════════════════════════════════════════════════════════════════
   Typer — resultatstruktur til gemning/API
═══════════════════════════════════════════════════════════════════════════ */

export interface PadelMatchResult {
  team1: string;
  team2: string;
  sets: PadelSet[];
  winner: "team1" | "team2" | "draw" | null;
  completed: boolean;
}

export interface PadelMatchResultInputProps {
  initialData?: PadelMatchResult | null;
  onSubmit: (result: PadelMatchResult) => void;
  onCancel?: () => void;
  /** Om holdnavne kan redigeres (default true) */
  playersEditable?: boolean;
  /** Må kampen gemmes med ét sæt? I en liga spilles der altid bedst af 3. */
  allowOneSet?: boolean;
  /** 2v2: det sidste sæt må være stoppet undervejs, og kampen må ende uafgjort (ejeren 25. dec. 2026). */
  mayStopEarly?: boolean;
  /** Hvad der sker, når man sender. I en liga tæller resultatet med det samme. */
  note?: string;
  /** Tom, når vinduet selv har overskriften (AppModal med `title`). */
  title?: string;
  submitLabel?: string;
}

type Forms = [SetForm, SetForm, SetForm];
type SetIndex = 0 | 1 | 2;

const wasSuperTiebreak = (data?: PadelMatchResult | null) => Boolean(
  data?.sets?.some((s) => isSuperTiebreak(s.setNumber, s.tiebreakTeam1, s.tiebreakTeam2, s.gamesTeam1, s.gamesTeam2)),
);

/* ═══════════════════════════════════════════════════════════════════════════
   Komponent
═══════════════════════════════════════════════════════════════════════════ */

export default function PadelMatchResultInput({
  initialData = null,
  onSubmit,
  onCancel,
  playersEditable = true,
  allowOneSet = true,
  mayStopEarly = false,
  note = "Resultatet sendes til modstanderne, som skal godkende det. Sørg for, at I er enige, før du sender.",
  title = "Indtast resultat",
  submitLabel = "Send resultat",
}: PadelMatchResultInputProps) {
  const [team1, setTeam1] = useState(initialData?.team1 ?? "");
  const [team2, setTeam2] = useState(initialData?.team2 ?? "");

  const [forms, setForms] = useState<Forms>(() => (
    [1, 2, 3].map((n) => padelSetToForm(initialData?.sets?.find((s) => s.setNumber === n))) as Forms
  ));
  const [superTiebreak, setSuperTiebreak] = useState(() => wasSuperTiebreak(initialData));
  const [triedSubmit, setTriedSubmit] = useState(false);
  const setCardRefs = [
    useRef<HTMLDivElement>(null),
    useRef<HTMLDivElement>(null),
    useRef<HTMLDivElement>(null),
  ] as const;

  const { sets, empty, errors, winners, playedSets, tied, stopped } = useMemo(() => {
    const isSuper = (i: number) => i === 2 && superTiebreak;
    const allSets = forms.map((f, i) => formToPadelSet(i, f, isSuper(i)) as PadelSet);
    const isEmpty = forms.map((f, i) => isSetEmpty(f, isSuper(i)));
    const problems = forms.map((f, i) => (isEmpty[i] ? null : setFormError(i, f, isSuper(i)) as string | null));
    const wonBy = allSets.map((set, i) => (isEmpty[i] || problems[i] ? null : padelSetWinner(set) as "team1" | "team2" | null));
    const both = Boolean(wonBy[0] && wonBy[1]);
    const lastTyped = isEmpty.lastIndexOf(false);
    // Så mange sæt er kampen på: ét, to (2-0) eller tre.
    const played = both && wonBy[0] === wonBy[1] ? 2
      : mayStopEarly ? Math.max(1, lastTyped + 1)
        : allowOneSet && wonBy[0] && isEmpty[1] && isEmpty[2] ? 1 : 3;
    return {
      playedSets: played,
      // Det sidste sæt, der er skrevet, når det blev stoppet undervejs. Ellers -1.
      stopped: mayStopEarly && lastTyped >= 0 && lastTyped < played && isUnfinishedSet(allSets[lastTyped]) ? lastTyped : -1,
      sets: allSets,
      empty: isEmpty,
      errors: problems,
      winners: wonBy,
      tied: both && wonBy[0] !== wonBy[1],
    };
  }, [forms, superTiebreak, allowOneSet, mayStopEarly]);

  /** Det, der mangler eller er forkert i et sæt. */
  const setErrors = [0, 1, 2].map((i) => {
    if (i >= playedSets || i === stopped) return null;
    if (mayStopEarly && !empty[i] && i < playedSets - 1 && isUnfinishedSet(sets[i])) return ONLY_LAST_SET;
    if (!empty[i]) return i === 2 && !(winners[0] && winners[1]) ? "Skriv sæt 1 og 2 først." : errors[i];
    if (i > 0 && !winners[i - 1]) return `Skriv sæt ${i} først.`;
    return i === 2 ? "Det står 1-1, så tredje sæt skal med." : `Sæt ${i + 1} mangler.`;
  });

  // Tallene, som de bliver gemt, og hvem der så har vundet.
  const finalSets = sets.slice(0, playedSets).map((set, i) => (i === 2 && superTiebreak ? set : finishedSet(set) as PadelSet));
  const outcome = padelOutcome(finalSets);
  const wonSets = (team: "team1" | "team2") => winners.slice(0, playedSets).filter((w) => w === team).length;
  const setsWon = outcome.error === null
    ? { t1: outcome.team1Sets, t2: outcome.team2Sets }
    : { t1: wonSets("team1"), t2: wonSets("team2") };

  const team1Trim = team1.trim();
  const team2Trim = team2.trim();
  const namesOk = team1Trim.length > 0 && team2Trim.length > 0;
  const formValid = namesOk && setErrors.every((e) => !e);

  const scrollToFirstInvalid = () => {
    if (playersEditable && !namesOk) {
      scrollToFieldById(!team1.trim() ? "padel-team1" : "padel-team2");
      return;
    }
    const first = setErrors.findIndex(Boolean);
    if (first >= 0) scrollFormFieldIntoView(setCardRefs[first as SetIndex].current);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTriedSubmit(true);
    if (!formValid || outcome.error !== null) {
      scrollToFirstInvalid();
      return;
    }
    onSubmit({
      team1: team1Trim,
      team2: team2Trim,
      sets: finalSets,
      winner: outcome.winner,
      completed: true,
    });
  };

  const setCard = (index: SetIndex) => {
    const n = (index + 1) as 1 | 2 | 3;
    const disabled = index === 2 && playedSets === 2 && winners[0] === winners[1] && winners[0] !== null;
    const f = forms[index];
    const err = setErrors[index];
    const isSuper = index === 2 && superTiebreak;
    const t1Name = team1Trim || 'Hold 1';
    const t2Name = team2Trim || 'Hold 2';
    const setNote = index === stopped
      ? 'Ikke spillet færdigt'
      : n === 3
        ? (disabled ? 'Ikke nødvendigt' : tied ? '' : 'Kun ved 1–1 i sæt')
      : (err && empty[index] ? 'Skal udfyldes' : '');
    const winner = disabled ? null : winners[index];
    // Fejl vises foerst, naar man har roert saettet eller trykket "Send" (ikke med roedt fra start).
    const showError = Boolean(err) && (triedSubmit || !empty[index]);
    const hint = !showError && err && empty[index] && index > 0 ? err : null;

    return (
      <PadelSetCard
        key={n}
        cardRef={setCardRefs[index]}
        number={n}
        form={f}
        onChange={(update) => setForms((prev) => prev.map((old, i) => (i === index ? update(old) : old)) as Forms)}
        team1={t1Name}
        team2={t2Name}
        winner={winner}
        disabled={disabled}
        note={setNote}
        superTiebreak={isSuper}
        onSuperTiebreak={index === 2 && (tied || isSuper) && !disabled ? setSuperTiebreak : undefined}
        error={showError ? err : null}
        hint={hint}
      />
    );
  };

  // Er kampen stoppet undervejs, eller står den lige, siger vi, hvad det bliver til, før man sender.
  const nameOf = (team: "team1" | "team2") => (team === "team1" ? team1Trim || "Hold 1" : team2Trim || "Hold 2");
  const outcomeText = !mayStopEarly || !formValid || outcome.error !== null
    ? ""
    : outcome.winner === "draw"
      ? "Kampen ender uafgjort."
      : outcome.unfinished ? `Vinder: ${nameOf(outcome.winner)}` : "";

  // Reglerne staar ellers ingen steder i appen, saa en afvist score (fx 6-6) efterlod
  // brugeren uden forklaring. Sammenklappet, saa den ikke fylder.
  const rules = (
    <details className="pm-score-rules">
      <summary>Hvordan regnes et sæt?</summary>
      <p>{setRulesText({ allowOneSet, mayStopEarly })}</p>
    </details>
  );

  return (
    <form onSubmit={handleSubmit} className="pm-score" noValidate>
      {playersEditable && (
        <div className="pm-score-names">
          <div>
            <label htmlFor="padel-team1">Hold 1</label>
            <input id="padel-team1" type="text" value={team1} onChange={(e) => setTeam1(e.target.value)} autoComplete="off" />
          </div>
          <div>
            <label htmlFor="padel-team2">Hold 2</label>
            <input id="padel-team2" type="text" value={team2} onChange={(e) => setTeam2(e.target.value)} autoComplete="off" />
          </div>
        </div>
      )}
      {playersEditable && !namesOk && triedSubmit && (
        <p className="pm-score-msg pm-score-msg--error" role="alert">Begge holdnavne skal udfyldes.</p>
      )}

      <div className={title ? 'pm-score-head' : 'pm-score-head pm-score-head--vindue'}>
        {title ? <h2 className="pm-score-title">{title}</h2> : rules}
        {(setsWon.t1 > 0 || setsWon.t2 > 0) && (
          <span className="pm-score-tally" role="status" aria-live="polite">
            {setsWon.t1}–{setsWon.t2} i sæt
          </span>
        )}
      </div>

      {title ? rules : null}

      {setCard(0)}
      {setCard(1)}
      {setCard(2)}

      {/* Står der altid, så knappen ikke hopper, når teksten kommer. */}
      {mayStopEarly ? <p className="pm-score-outcome" role="status">{outcomeText}</p> : null}
      <p className="pm-score-note">{note}</p>

      <div className="pm-score-actions">
        {onCancel && (
          <button type="button" className="pm-score-cancel" onClick={onCancel}>
            Annuller
          </button>
        )}
        <button type="submit" className="pm-score-send" aria-disabled={!formValid}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
