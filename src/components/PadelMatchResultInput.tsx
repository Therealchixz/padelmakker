import React, { useMemo, useRef, useState } from "react";

import { PillTabs } from "./PillTabs";
import { scrollFormFieldIntoView, scrollToFieldById } from "../lib/formValidationScroll";
import {
  finishedSet, hasTiebreak, isSuperTiebreak, isUnfinishedSet, isValidTiebreak, ONLY_LAST_SET,
  padelOutcome, padelSetError, padelSetWinner, superTiebreakSet,
} from "../lib/padelSetRules";
import "../styles/score-h.css";

/* ═══════════════════════════════════════════════════════════════════════════
   Typer — resultatstruktur til gemning/API
═══════════════════════════════════════════════════════════════════════════ */

export interface PadelSet {
  setNumber: 1 | 2 | 3;
  gamesTeam1: number;
  gamesTeam2: number;
  tiebreakTeam1?: number;
  tiebreakTeam2?: number;
}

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

/* ═══════════════════════════════════════════════════════════════════════════
   Tallene, som de står på skærmen
═══════════════════════════════════════════════════════════════════════════ */

type SetForm = { games1: number; games2: number; tb1: number; tb2: number };
type Forms = [SetForm, SetForm, SetForm];
type SetIndex = 0 | 1 | 2;

const emptySetForm = (): SetForm => ({ games1: 0, games2: 0, tb1: 0, tb2: 0 });

const noPoints = (f: SetForm) => f.tb1 === 0 && f.tb2 === 0;

/** Et sæt, der står på 0-0, er ikke skrevet ind, heller ikke når man har trykket plus og så minus. */
const isSetEmpty = (f: SetForm, superTiebreak = false) => (superTiebreak ? noPoints(f) : f.games1 === 0 && f.games2 === 0);

function formToPadelSet(index: SetIndex, f: SetForm, superTiebreak = false): PadelSet {
  if (superTiebreak) return superTiebreakSet(f.tb1, f.tb2) as PadelSet;
  // Rettes 7-6 til 6-4, tæller pointene fra tiebreaken ikke længere med.
  const points = hasTiebreak(f.games1, f.games2) && !noPoints(f) ? { tiebreakTeam1: f.tb1, tiebreakTeam2: f.tb2 } : {};
  return { setNumber: (index + 1) as PadelSet["setNumber"], gamesTeam1: f.games1, gamesTeam2: f.games2, ...points };
}

function padelSetToForm(raw?: PadelSet): SetForm {
  if (!raw) return emptySetForm();
  const s = raw.gamesTeam1 === 6 && raw.gamesTeam2 === 6 ? finishedSet(raw) : raw;
  return { games1: s.gamesTeam1, games2: s.gamesTeam2, tb1: raw.tiebreakTeam1 ?? 0, tb2: raw.tiebreakTeam2 ?? 0 };
}

const wasSuperTiebreak = (data?: PadelMatchResult | null) => Boolean(
  data?.sets?.some((s) => isSuperTiebreak(s.setNumber, s.tiebreakTeam1, s.tiebreakTeam2, s.gamesTeam1, s.gamesTeam2)),
);

/* ═══════════════════════════════════════════════════════════════════════════
   Komponent
═══════════════════════════════════════════════════════════════════════════ */

const SET_RULES =
  "Et sæt vindes med 6 partier og mindst 2 partiers forspring (6-0 til 6-4) eller 7-5. Ved 6-6 spilles tiebreak, og sættet ender 7-6.";
const ONE_SET_OR_THREE = "Spillede I kun ét sæt, så skriv bare det. Ellers er det bedst af 3.";
const STOPPED_EARLY = "Nåede I ikke at blive færdige, så skriv, hvor langt I kom. Det hold, der fører i det sidste sæt, får sættet. Står det lige i sæt, er kampen uafgjort.";
const BEST_OF_THREE = "I spiller bedst af 3. Først til 2 sæt vinder.";
const SUPER_TIEBREAK = "Ved 1-1 kan tredje sæt også være en super tiebreak til 10 point.";
const THIRD_SET = [
  { id: "set", label: "Et helt sæt" },
  { id: "super", label: "Super tiebreak" },
];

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
    const allSets = forms.map((f, i) => formToPadelSet(i as SetIndex, f, isSuper(i)));
    const isEmpty = forms.map((f, i) => isSetEmpty(f, isSuper(i)));
    const problems = allSets.map((set, i) => {
      if (isEmpty[i]) return null;
      if (!isSuper(i)) return padelSetError(set) as string | null;
      return isValidTiebreak(forms[i].tb1, forms[i].tb2, 10) ? null : "En super tiebreak vindes med mindst 10 point og 2 points forspring.";
    });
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

  const step = (index: SetIndex, field: keyof SetForm, dir: 1 | -1, maxVal: number) => {
    setForms((prev) => prev.map((f, i) => (
      i === index ? { ...f, [field]: Math.max(0, Math.min(maxVal, f[field] + dir)) } : f
    )) as Forms);
  };

  const cntBtn = (index: SetIndex, field: keyof SetForm, dir: 1 | -1, maxVal: number, disabled: boolean, teamName: string) => {
    const isPlus = dir === 1;
    const cur = forms[index][field];
    return (
      <button
        type="button"
        className={isPlus ? 'pm-score-step pm-score-step--plus' : 'pm-score-step'}
        disabled={disabled || (isPlus ? cur >= maxVal : cur <= 0)}
        onClick={() => step(index, field, dir, maxVal)}
        aria-label={`${isPlus ? 'Én mere' : 'Én mindre'} til ${teamName}`}
      >
        {isPlus ? '+' : '−'}
      </button>
    );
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

    const scoreRow = (field: keyof SetForm, teamName: string, maxVal: number, won: boolean) => (
      <div className={won ? 'pm-score-row pm-score-row--won' : 'pm-score-row'}>
        <span className="pm-score-team">{teamName}</span>
        <div className="pm-score-stepper">
          {cntBtn(index, field, -1, maxVal, disabled, teamName)}
          <output className="pm-score-num" aria-label={`${teamName}: ${f[field]}`}>{f[field]}</output>
          {cntBtn(index, field, 1, maxVal, disabled, teamName)}
        </div>
      </div>
    );

    return (
      <section
        ref={setCardRefs[index]}
        key={n}
        role="group"
        aria-label={`Sæt ${n}`}
        className={disabled ? 'pm-score-set pm-score-set--off' : 'pm-score-set'}
      >
        <header className="pm-score-set-head">
          <h3>Sæt {n}</h3>
          <span>{setNote}</span>
        </header>

        {index === 2 && (tied || isSuper) && !disabled ? (
          <PillTabs
            tabs={THIRD_SET}
            value={isSuper ? "super" : "set"}
            onChange={(id: string) => setSuperTiebreak(id === "super")}
            ariaLabel="Hvad var tredje sæt?"
            size="sm"
            className="pm-score-third"
            style={undefined}
          />
        ) : null}

        {isSuper ? (
          <>
            {scoreRow('tb1', t1Name, 99, winner === 'team1')}
            {scoreRow('tb2', t2Name, 99, winner === 'team2')}
          </>
        ) : (
          <>
            {scoreRow('games1', t1Name, 7, winner === 'team1')}
            {scoreRow('games2', t2Name, 7, winner === 'team2')}
          </>
        )}

        {!isSuper && hasTiebreak(f.games1, f.games2) ? (
          <div className="pm-score-tb">
            <p>Tiebreak-point (valgfrit)</p>
            {scoreRow('tb1', t1Name, 99, false)}
            {scoreRow('tb2', t2Name, 99, false)}
          </div>
        ) : null}

        {showError && (
          <p className="pm-score-msg pm-score-msg--error" role="alert">{err}</p>
        )}
        {hint && <p className="pm-score-msg">{hint}</p>}
      </section>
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
      <p>{SET_RULES} {allowOneSet ? ONE_SET_OR_THREE : BEST_OF_THREE} {SUPER_TIEBREAK}{mayStopEarly ? ` ${STOPPED_EARLY}` : ''}</p>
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
