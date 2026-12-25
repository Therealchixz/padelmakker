import type { Ref } from "react";

import { PillTabs } from "./PillTabs";
import { hasTiebreak } from "../lib/padelSetRules";
import "../styles/score-h.css";

export type SetForm = { games1: number; games2: number; tb1: number; tb2: number };

export interface PadelSet {
  setNumber: 1 | 2 | 3;
  gamesTeam1: number;
  gamesTeam2: number;
  tiebreakTeam1?: number;
  tiebreakTeam2?: number;
}

const THIRD_SET = [
  { id: "set", label: "Et helt sæt" },
  { id: "super", label: "Super tiebreak" },
];

interface PadelSetCardProps {
  number: 1 | 2 | 3;
  form: SetForm;
  /** Får den gamle stilling, så to hurtige tryk begge tæller. */
  onChange: (update: (old: SetForm) => SetForm) => void;
  team1: string;
  team2: string;
  winner?: "team1" | "team2" | null;
  disabled?: boolean;
  /** Den lille tekst ud for overskriften. */
  note?: string;
  superTiebreak?: boolean;
  /** Kun når tredje sæt kan være enten et helt sæt eller en super tiebreak. */
  onSuperTiebreak?: (on: boolean) => void;
  error?: string | null;
  hint?: string | null;
  cardRef?: Ref<HTMLElement>;
  children?: React.ReactNode;
}

/** Ét sæt med plus og minus ud for hvert hold. */
export function PadelSetCard({
  number, form, onChange, team1, team2, winner = null, disabled = false, note = "", superTiebreak = false,
  onSuperTiebreak, error = null, hint = null, cardRef, children = null,
}: PadelSetCardProps) {
  const stepButton = (field: keyof SetForm, dir: 1 | -1, maxVal: number, teamName: string) => {
    const isPlus = dir === 1;
    return (
      <button
        type="button"
        className={isPlus ? "pm-score-step pm-score-step--plus" : "pm-score-step"}
        disabled={disabled || (isPlus ? form[field] >= maxVal : form[field] <= 0)}
        onClick={() => onChange((old) => ({ ...old, [field]: Math.max(0, Math.min(maxVal, old[field] + dir)) }))}
        aria-label={`${isPlus ? "Én mere" : "Én mindre"} til ${teamName}`}
      >
        {isPlus ? "+" : "−"}
      </button>
    );
  };

  const scoreRow = (field: keyof SetForm, teamName: string, maxVal: number, won: boolean) => (
    <div className={won ? "pm-score-row pm-score-row--won" : "pm-score-row"}>
      <span className="pm-score-team">{teamName}</span>
      <div className="pm-score-stepper">
        {stepButton(field, -1, maxVal, teamName)}
        <output className="pm-score-num" aria-label={`${teamName}: ${form[field]}`}>{form[field]}</output>
        {stepButton(field, 1, maxVal, teamName)}
      </div>
    </div>
  );

  return (
    <section
      ref={cardRef}
      role="group"
      aria-label={`Sæt ${number}`}
      className={disabled ? "pm-score-set pm-score-set--off" : "pm-score-set"}
    >
      <header className="pm-score-set-head">
        <h3>Sæt {number}</h3>
        <span>{note}</span>
      </header>

      {onSuperTiebreak ? (
        <PillTabs
          tabs={THIRD_SET}
          value={superTiebreak ? "super" : "set"}
          onChange={(id: string) => onSuperTiebreak(id === "super")}
          ariaLabel="Hvad var tredje sæt?"
          size="sm"
          className="pm-score-third"
          style={undefined}
        />
      ) : null}

      {superTiebreak ? (
        <>
          {scoreRow("tb1", team1, 99, winner === "team1")}
          {scoreRow("tb2", team2, 99, winner === "team2")}
        </>
      ) : (
        <>
          {scoreRow("games1", team1, 7, winner === "team1")}
          {scoreRow("games2", team2, 7, winner === "team2")}
        </>
      )}

      {!superTiebreak && hasTiebreak(form.games1, form.games2) ? (
        <div className="pm-score-tb">
          <p>Tiebreak-point (valgfrit)</p>
          {scoreRow("tb1", team1, 99, false)}
          {scoreRow("tb2", team2, 99, false)}
        </div>
      ) : null}

      {error ? <p className="pm-score-msg pm-score-msg--error" role="alert">{error}</p> : null}
      {hint ? <p className="pm-score-msg">{hint}</p> : null}
      {children}
    </section>
  );
}
