import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";

const HOLD_AFTER_MS = 400;
const HOLD_EVERY_MS = 80;

interface StepButtonProps {
  dir: 1 | -1;
  label: string;
  disabled: boolean;
  hold: boolean;
  onStep: () => void;
}

/** Plus eller minus. Med `hold` løber tallet, så længe man holder knappen nede. */
function StepButton({ dir, label, disabled, hold, onStep }: StepButtonProps) {
  const timer = useRef(0);
  /** Tallet har løbet, så det klik, der kommer, når man slipper, tæller ikke oveni. */
  const ran = useRef(false);
  const step = useRef(onStep);
  useEffect(() => {
    step.current = onStep;
  });

  const stop = () => window.clearTimeout(timer.current);
  // Når tallet sin grænse, mens man holder, får en slukket knap ikke at vide, at man slipper.
  useEffect(() => {
    if (disabled) stop();
  }, [disabled]);
  useEffect(() => stop, []);

  const run = () => {
    ran.current = true;
    step.current();
    timer.current = window.setTimeout(run, HOLD_EVERY_MS);
  };
  const start = (event: PointerEvent) => {
    if (event.button !== 0) return;
    stop();
    ran.current = false;
    timer.current = window.setTimeout(run, HOLD_AFTER_MS);
  };
  const click = (event: MouseEvent) => {
    // detail er 0, når knappen trykkes med tastaturet.
    if (ran.current && event.detail !== 0) return;
    onStep();
  };

  return (
    <button
      type="button"
      className={dir === 1 ? "pm-score-step pm-score-step--plus" : "pm-score-step"}
      disabled={disabled}
      onClick={click}
      {...(hold ? { onPointerDown: start, onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop } : null)}
      aria-label={label}
    >
      {dir === 1 ? "+" : "−"}
    </button>
  );
}

interface NumberFieldProps {
  team: string;
  value: number;
  max: number;
  disabled: boolean;
  onType: (value: number) => void;
}

/** Tallet kan også tastes. Trykker man på det, er feltet tomt, så man bare skriver det nye. */
function NumberField({ team, value, max, disabled, onType }: NumberFieldProps) {
  const [empty, setEmpty] = useState(false);
  return (
    <input
      className="pm-score-num pm-score-num--felt"
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      enterKeyHint="done"
      autoComplete="off"
      maxLength={2}
      aria-label={`Point til ${team}`}
      disabled={disabled}
      value={empty ? "" : value}
      placeholder={String(value)}
      onFocus={() => setEmpty(true)}
      onBlur={() => setEmpty(false)}
      onChange={(event) => {
        const digits = event.target.value.replace(/\D/g, "");
        setEmpty(digits === "");
        if (digits !== "") onType(Math.min(max, Number(digits)));
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

interface ScoreRowProps {
  team: string;
  value: number;
  max: number;
  onStep: (dir: 1 | -1) => void;
  won?: boolean;
  disabled?: boolean;
  /** Hold knappen nede, og tallet løber. Til kampe med mange point. */
  hold?: boolean;
  /** Tallet kan også tastes. */
  onType?: (value: number) => void;
}

/** Ét hold med sit tal og minus og plus. Bruges til sæt i padel og til point i Americano. */
export function ScoreRow({ team, value, max, onStep, won = false, disabled = false, hold = false, onType }: ScoreRowProps) {
  return (
    <div className={won ? "pm-score-row pm-score-row--won" : "pm-score-row"}>
      <span className="pm-score-team">{team}</span>
      <div className="pm-score-stepper">
        <StepButton dir={-1} label={`Én mindre til ${team}`} disabled={disabled || value <= 0} hold={hold} onStep={() => onStep(-1)} />
        {onType ? (
          <NumberField team={team} value={value} max={max} disabled={disabled} onType={onType} />
        ) : (
          <output className="pm-score-num" aria-label={`${team}: ${value}`}>{value}</output>
        )}
        <StepButton dir={1} label={`Én mere til ${team}`} disabled={disabled || value >= max} hold={hold} onStep={() => onStep(1)} />
      </div>
    </div>
  );
}
