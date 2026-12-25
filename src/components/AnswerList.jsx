import { useId, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { AppModal } from './AppModal';
import { BottomSheet } from './BottomSheet';
import { ToggleSwitch } from './ToggleSwitch';
import '../styles/vindue.css';
import '../styles/svar-liste.css';

/*
 * En side som en liste med ens egne svar (ejeren 24. dec. 2026, forslag "A"): Rediger profil,
 * "Besked om nye makkere" og "Besked om nye kampe". Et tryk på en linje viser valgene. Filteret på
 * Kampe og Makkere (FilterSheet) bruger de samme linjer.
 *
 * Vælger man fra en liste, kommer der et ark op fra bunden (ChoiceSheet, AnswerSheet). Kan man
 * skrive, er det et vindue (AnswerWindow), så telefonens tastatur ikke dækker feltet.
 */

export const SAVE_FAILED = 'Det blev ikke gemt. Tjek din forbindelse, og prøv igen.';

/** Læg et svar til listen, eller tag det af igen. */
export const toggled = (list, value) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);

/**
 * En linje: spørgsmålet til venstre og dit svar til højre. Mangler svaret, står der `empty`.
 * `quiet`: svaret er "alle" i et filter, så det træder tilbage.
 */
export function AnswerRow({ label, value, empty = 'Tilføj', oneLine = false, quiet = false, danger = false, onClick, ...rest }) {
  return (
    <li>
      <button type="button" className={`pm-svar${danger ? ' pm-svar--roed' : ''}`} aria-haspopup="dialog" onClick={onClick} {...rest}>
        <span>{label}</span>
        {danger ? null : (
          <span className={`pm-svar-valg${value ? '' : ' pm-svar-valg--tom'}${quiet ? ' pm-svar-valg--alle' : ''}${oneLine ? ' pm-svar-valg--kort' : ''}`}>
            {value || empty}
          </span>
        )}
        <ChevronRight size={16} aria-hidden />
      </button>
    </li>
  );
}

/** En linje, der kun slås til og fra. Man kan trykke hvor som helst på den. */
export function AnswerToggle({ label, checked, onChange }) {
  return (
    <li>
      <label className="pm-svar pm-svar--kontakt">
        <span>{label}</span>
        <ToggleSwitch checked={checked} onChange={onChange} ariaLabel={label} />
      </label>
    </li>
  );
}

/** Linjerne i et hvidt kort. Er der kun ét kort, kan overskriften udelades (`ariaLabel`). */
export function AnswerGroup({ title = '', ariaLabel = undefined, children }) {
  const id = useId();
  return (
    <section className="pm-svar-gruppe" aria-labelledby={title ? id : undefined} aria-label={title ? undefined : ariaLabel}>
      {title ? <h2 id={id}>{title}</h2> : null}
      <ul>{children}</ul>
    </section>
  );
}

/**
 * Lukker et vindue med en Gem-knap. Er noget ændret, spørger det først, så det ikke går tabt.
 * Mens der gemmes, kan det ikke lukkes.
 */
function useCloseWithoutLosing(changed, busy, onClose) {
  const ask = useConfirm();
  const asking = useRef(false);
  return async () => {
    if (busy || asking.current) return;
    if (changed) {
      asking.current = true;
      const leave = await ask({
        title: 'Vil du lukke uden at gemme?',
        description: 'Din ændring går tabt.',
        confirmLabel: 'Ja, luk',
        cancelLabel: 'Bliv her',
        danger: true,
      });
      asking.current = false;
      if (!leave) return;
    }
    onClose();
  };
}

/** Gemmer, og lukker, når det er gået godt. `submit` giver en fejltekst, hvis svaret ikke kan bruges. */
function useSubmit(submit, onClose) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (e) => {
    e?.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const problem = await submit();
      if (!problem) {
        onClose();
        return;
      }
      setError(problem);
    } catch (err) {
      console.error('svar gemmes:', err);
      setError(SAVE_FAILED);
    }
    setBusy(false);
  };
  return { busy, error, run };
}

/** Et svar, man skriver eller stiller på: vindue med én Gem-knap. */
export function AnswerWindow({ title, changed, submit, onClose, children }) {
  const { busy, error, run } = useSubmit(submit, onClose);
  const close = useCloseWithoutLosing(changed, busy, onClose);
  return (
    <AppModal open onClose={close} title={title} showClose maxWidthPreset="sm">
      <form className="pm-vindue pm-svar-vindue" onSubmit={run} noValidate>
        {children}
        {error ? <p className="pm-vindue-error" role="alert">{error}</p> : null}
        <div className="pm-vindue-actions">
          <button type="submit" className="pm-knap" disabled={busy || !changed}>{busy ? 'Gemmer…' : 'Gem'}</button>
        </div>
      </form>
    </AppModal>
  );
}

/** Et svar med flere valg på én gang: ark fra bunden med én Gem-knap. */
export function AnswerSheet({ title, changed, submit, onClose, children }) {
  const { busy, error, run } = useSubmit(submit, onClose);
  const close = useCloseWithoutLosing(changed, busy, onClose);
  return (
    <BottomSheet open title={title} onClose={busy ? undefined : close} asks={changed}>
      <div className="pm-svar-ark">
        {children}
        {error ? <p className="pm-vindue-error" role="alert">{error}</p> : null}
        <button type="button" className="pm-knap" disabled={busy || !changed} onClick={run}>{busy ? 'Gemmer…' : 'Gem'}</button>
      </div>
    </BottomSheet>
  );
}

/** Kortet øverst: slå det hele til og fra. */
export function AnswerSwitch({ label, checked, onChange }) {
  return (
    <div className="pm-svar-til">
      <span><b>{label}</b></span>
      <ToggleSwitch checked={checked} onChange={onChange} ariaLabel={label} />
    </div>
  );
}
