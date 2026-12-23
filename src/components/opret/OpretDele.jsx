/**
 * Delene i opret-formularerne (forslag B, ejeren 23. dec. 2026), ens for 2v2, Americano/Mexicano
 * og liga: kort, valg, kalender, tid, bane, niveau og pris.
 */
import { useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, MapPin, MessageCircle, Minus, Plus } from 'lucide-react';
import { LevelRangeSlider } from '../LevelRangeSlider';
import { VenueRegionPicker } from '../VenueRegionPicker';
import { CUSTOM_COURT_NAME_MAX, CUSTOM_VENUE_OPTION, isMatchVenueCustom } from '../../lib/matchVenueOptions';
import { cleanPrice, PAYMENT_WAYS, priceNumber } from '../../lib/opretPris';
import {
  danishNow, dayText, endClock, isSameMonth, monthDays, monthOf, monthTitle, moveToDay, nextStart, shiftMonth, startTimesOn, WEEKDAY_HEADS,
} from '../../lib/opretTid';
import { formatPlaytomicLevelRange, PLAYTOMIC_LEVEL_MAX, PLAYTOMIC_LEVEL_MIN } from '../../lib/padelLevelUtils';

/** Enter lukker tastaturet. Den må ikke sende formularen, før man har set det hele. */
const closeKeyboard = (e) => {
  if (e.key === 'Enter') e.currentTarget.blur();
};

/** @param {{ title?: string, value?: string, children: import('react').ReactNode }} props */
export function Kort({ title = '', value = '', children }) {
  return (
    <section className="pm-trin-card">
      {title ? (
        <div className="pm-trin-card-head">
          <h2>{title}</h2>
          {value ? <span aria-live="polite">{value}</span> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/**
 * Få, korte valg i én række.
 * @param {{ label: string, options: { value: any, label: string }[], value: any, onChange: (value: any) => void }} props
 */
export function Segment({ label, options, value, onChange }) {
  return (
    <div className="pm-trin-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

/** Som Segment, men valgene må fylde flere linjer. */
export function Piller({ label, options, value, onChange }) {
  return (
    <div className="pm-trin-pills" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

/** Et stort valg med ikon og en linje forklaring. */
export function ValgKort({ icon, title, text, on, onPick }) {
  return (
    <button type="button" className="pm-trin-choice" aria-pressed={on} onClick={onPick}>
      <span className="pm-trin-choice-icon" aria-hidden>{icon}</span>
      <span>
        <b>{title}</b>
        <small>{text}</small>
      </span>
      <Check size={20} strokeWidth={3} aria-hidden className="pm-trin-choice-check" />
    </button>
  );
}

/** @param {{ plus?: boolean, label: string, onClick: () => void, disabled?: boolean }} props */
export function RundKnap({ plus = false, label, onClick, disabled = false }) {
  const Icon = plus ? Plus : Minus;
  return (
    <button type="button" className="pm-trin-round" data-plus={plus ? 'true' : 'false'} aria-label={label} onClick={onClick} disabled={disabled}>
      <Icon size={22} strokeWidth={2.5} aria-hidden />
    </button>
  );
}

/**
 * Et tal, man skruer op og ned, på én linje.
 * @param {{ title: string, text?: string, value: number, min: number, max: number, onChange: (value: number) => void }} props
 */
export function TalRaekke({ title, text = '', value, min, max, onChange }) {
  return (
    <div className="pm-trin-row">
      <span className="pm-trin-row-text">
        <b>{title}</b>
        {text ? <small>{text}</small> : null}
      </span>
      <RundKnap label={`Mindre: ${title}`} onClick={() => onChange(value - 1)} disabled={value <= min} />
      <output className="pm-trin-row-num" aria-label={title}>{value}</output>
      <RundKnap plus label={`Mere: ${title}`} onClick={() => onChange(value + 1)} disabled={value >= max} />
    </div>
  );
}

/** @param {{ title: string, text: string, on: boolean, onChange: (on: boolean) => void }} props */
export function SkiftRaekke({ title, text, on, onChange }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="pm-trin-row pm-trin-switch" onClick={() => onChange(!on)}>
      <span className="pm-trin-row-text">
        <b>{title}</b>
        <small>{text}</small>
      </span>
      <span className="pm-trin-switch-knob" aria-hidden />
    </button>
  );
}

/**
 * En hel måned ad gangen, uden grænse for, hvor langt frem man kan gå.
 *
 * @param {{ value: string, min: string, onPick: (ymd: string) => void, from?: string, to?: string }} props
 *   min: den første dag, der kan vælges. from og to: farver dagene imellem (ligaens forløb).
 */
export function Kalender({ value, min, onPick, from = '', to = '' }) {
  const [shown, setShown] = useState(() => ({ month: monthOf(value), value }));
  // Bliver en anden dato valgt udefra (fx "Slut" i stedet for "Start"), følger kalenderen med.
  if (shown.value !== value) setShown({ month: monthOf(value), value });
  const { month } = shown;
  const go = (by) => setShown({ month: shiftMonth(month, by), value });
  const { today } = danishNow();
  return (
    <div className="pm-trin-cal">
      <div className="pm-trin-cal-head">
        <button type="button" aria-label="Forrige måned" onClick={() => go(-1)} disabled={isSameMonth(month, monthOf(min))}>
          <ChevronLeft size={20} strokeWidth={2.5} aria-hidden />
        </button>
        <span aria-live="polite">{monthTitle(month)}</span>
        <button type="button" aria-label="Næste måned" onClick={() => go(1)}>
          <ChevronRight size={20} strokeWidth={2.5} aria-hidden />
        </button>
      </div>
      <div className="pm-trin-cal-week" aria-hidden>{WEEKDAY_HEADS.map((d) => <span key={d}>{d}</span>)}</div>
      <div className="pm-trin-cal-days">
        {monthDays(month).map((d) => (
          <button
            key={d.ymd}
            type="button"
            aria-label={d.label}
            aria-pressed={d.ymd === value}
            disabled={d.ymd < min}
            data-today={d.ymd === today ? 'true' : undefined}
            data-range={from && to && d.ymd >= from && d.ymd <= to
              ? (d.ymd === from ? 'start' : d.ymd === to ? 'end' : 'in')
              : undefined}
            style={d.day === 1 ? { gridColumnStart: d.column } : undefined}
            onClick={() => onPick(d.ymd)}
          >
            <span>{d.day}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export const VARIGHEDER = [
  { value: 60, label: '1 time' },
  { value: 90, label: '1½ time' },
  { value: 120, label: '2 timer' },
  { value: 150, label: '2½ time' },
  { value: 180, label: '3 timer' },
];

/**
 * Dag, starttid og varighed. Tiden skrues med − og +, eller vælges på telefonens egen liste ved at
 * trykke på den.
 *
 * @param {{ value: { date: string, time: string, duration: number }, onChange: (patch: object) => void }} props
 */
export function Tidspunkt({ value, onChange }) {
  const { date, time, duration } = value;
  const times = startTimesOn(date);
  const at = times.indexOf(time);
  return (
    <>
      <Kort>
        <Kalender value={date} min={nextStart().date} onPick={(ymd) => onChange(moveToDay(ymd, time))} />
      </Kort>
      <Kort>
        <div className="pm-trin-big">
          <RundKnap label="En halv time tidligere" onClick={() => onChange({ time: times[at - 1] })} disabled={at <= 0} />
          <div className="pm-trin-big-mid">
            <label className="pm-trin-time">
              <select aria-label="Starttid" value={time} onChange={(e) => onChange({ time: e.target.value })}>
                {at === -1 ? <option value={time}>{time}</option> : null}
                {times.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <ChevronDown size={18} strokeWidth={2.5} aria-hidden />
            </label>
            <small aria-live="polite">til {endClock(time, duration)}</small>
          </div>
          <RundKnap plus label="En halv time senere" onClick={() => onChange({ time: times[at + 1] })} disabled={at === times.length - 1} />
        </div>
        <Segment label="Hvor længe?" options={VARIGHEDER} value={duration} onChange={(d) => onChange({ duration: d })} />
      </Kort>
    </>
  );
}

/** "I dag 14:30–16:30" */
export const tidTekst = ({ date, time, duration }) => `${dayText(date)} ${time}–${endClock(time, duration)}`;

/**
 * Har I en bane, eller aftaler I den bagefter? Værdien er `{ has, courtId, customCourt }`.
 *
 * @param {{
 *   value: { has: boolean, courtId: string, customCourt: string },
 *   onChange: (patch: object) => void,
 *   venues: { id: string, label: string }[],
 *   later: { title: string, text: string },
 *   have: string,
 *   children?: import('react').ReactNode,
 * }} props
 *   later og have: teksterne på de to valg. children: flere linjer, når man har en bane.
 */
export function Hvor({ value, onChange, venues, later, have, children = null }) {
  return (
    <>
      <div className="pm-trin-choices" role="group" aria-label="Hvor?">
        <ValgKort icon={<MessageCircle size={20} />} title={later.title} text={later.text} on={!value.has} onPick={() => onChange({ has: false })} />
        <ValgKort icon={<MapPin size={20} />} title={have} text="Vælg center" on={value.has} onPick={() => onChange({ has: true })} />
      </div>
      {value.has ? (
        <Kort title="Hvor?">
          <VenueRegionPicker
            value={value.courtId}
            onChange={(courtId) => onChange({ courtId })}
            options={[CUSTOM_VENUE_OPTION, ...venues]}
            placeholder="Vælg center"
            ariaLabel="Vælg center"
          />
          {isMatchVenueCustom(value.courtId) ? (
            <input
              type="text"
              className="pm-trin-input"
              value={value.customCourt}
              onChange={(e) => onChange({ customCourt: e.target.value })}
              onKeyDown={closeKeyboard}
              maxLength={CUSTOM_COURT_NAME_MAX}
              placeholder="Fx Padelhallen Køge"
              aria-label="Banens navn"
              enterKeyHint="done"
            />
          ) : null}
          {children}
        </Kort>
      ) : null}
    </>
  );
}

const ALL_LEVELS = { min: PLAYTOMIC_LEVEL_MIN, max: PLAYTOMIC_LEVEL_MAX };
const LEVEL_WAYS = [
  { value: 'mine', label: 'Mit niveau' },
  { value: 'all', label: 'Alle' },
  { value: 'own', label: 'Vælg selv' },
];

/**
 * @param {{
 *   value: { way: string, min: number, max: number },
 *   mine: { min: number, max: number },
 *   onChange: (value: { way: string, min: number, max: number }) => void,
 *   children?: import('react').ReactNode,
 * }} props
 */
export function Niveau({ value, mine, onChange, children = null }) {
  const pick = (way) => {
    // "Vælg selv" starter dér, hvor man stod, dog ikke på hele skalaen.
    const start = way === 'all' ? ALL_LEVELS : way === 'mine' || value.way === 'all' ? mine : value;
    onChange({ way, min: start.min, max: start.max });
  };
  return (
    <Kort title="Niveau" value={value.way === 'all' ? 'Alle' : formatPlaytomicLevelRange(value.min, value.max)}>
      <Piller label="Niveau" options={LEVEL_WAYS} value={value.way} onChange={pick} />
      {value.way === 'own' ? (
        <LevelRangeSlider
          minVal={value.min}
          maxVal={value.max}
          onMinChange={(min) => onChange({ ...value, min })}
          onMaxChange={(max) => onChange({ ...value, max })}
        />
      ) : null}
      {children}
    </Kort>
  );
}

/** Beløbet skrives frit. Tomt felt er gratis, og så spørges der ikke om betaling. */
export function Pris({ price, payment, onChange }) {
  const paid = priceNumber(price) > 0;
  return (
    <Kort>
      <label className="pm-trin-row">
        <span className="pm-trin-row-text">
          <b>Pris pr. person</b>
          <small>{paid ? 'I afregner selv med hinanden' : 'Tomt felt betyder gratis'}</small>
        </span>
        <span className="pm-trin-price">
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={price}
            onChange={(e) => onChange({ price: cleanPrice(e.target.value) })}
            onKeyDown={closeKeyboard}
            enterKeyHint="done"
          />
          <span>kr.</span>
        </span>
      </label>
      {paid ? <Piller label="Betaling" options={PAYMENT_WAYS} value={payment} onChange={(p) => onChange({ payment: p })} /> : null}
    </Kort>
  );
}

/**
 * @param {{ label: string, hint?: string, value: string, onChange: (value: string) => void, placeholder: string, rows?: number, maxLength?: number }} props
 */
export function TekstFelt({ label, hint = '', value, onChange, placeholder, rows = 1, maxLength = 300 }) {
  const shared = {
    className: 'pm-trin-input', value, placeholder, maxLength, onChange: (e) => onChange(e.target.value),
  };
  return (
    <label className="pm-trin-field">
      <b>{label}</b>
      {rows > 1
        ? <textarea rows={rows} {...shared} />
        : <input type="text" enterKeyHint="done" onKeyDown={closeKeyboard} {...shared} />}
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

/** Overblikket på det sidste trin. @param {{ rows: { label: string, value: string, onEdit: () => void }[] }} props */
export function RetListe({ rows }) {
  return (
    <section className="pm-trin-card pm-trin-list" aria-label="Det, du har valgt">
      {rows.map((r) => (
        <button key={r.label} type="button" onClick={r.onEdit}>
          <span>{r.label}</span>
          <b>{r.value}</b>
          <i>Ret</i>
        </button>
      ))}
    </section>
  );
}

/** Kortet, som de andre ser det på Kampe. Man kan se på det, men ikke trykke. */
export function Forhaandsvisning({ children }) {
  return <div className="pm-trin-preview" aria-hidden inert="">{children}</div>;
}

const PLAYER_SPOTS = [[65, 25], [65, 75], [135, 25], [135, 75]];

function Person({ x = 0, y = 0 }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r="14" fill="var(--bane-streg)" />
      <circle cy="-4" r="4.6" fill="var(--bane-moerk)" />
      <path d="M-8 8.5a8 7 0 0 1 16 0Z" fill="var(--bane-moerk)" />
    </g>
  );
}

/** En padelbane set fra oven i rigtige mål (20 × 10 m): servelinjer, midterlinje, net og glas. */
function PadelBane() {
  return (
    <svg viewBox="-10 -10 220 120" aria-hidden>
      <rect x="-10" y="-10" width="220" height="120" rx="12" fill="var(--bane-kant)" />
      <rect width="200" height="100" fill="var(--bane-bag)" />
      <rect x="30.5" width="139" height="100" fill="var(--bane-midt)" />
      <path d="M0 0H200V100H0ZM30.5 0V100M169.5 0V100M30.5 50H169.5" fill="none" stroke="var(--bane-streg)" strokeWidth="1.8" />
      <path d="M40 0H0V100H40M160 0H200V100H160" fill="none" stroke="var(--bane-glas)" strokeWidth="4" strokeLinecap="round" />
      <path d="M100 -5V105" stroke="var(--bane-streg)" strokeWidth="4" strokeLinecap="round" />
      <path d="M100 -5V105" stroke="var(--bane-moerk)" strokeWidth="1.4" strokeDasharray="2 2.5" />
      {PLAYER_SPOTS.map(([x, y]) => <Person key={`${x}-${y}`} x={x} y={y} />)}
    </svg>
  );
}

/** Så mange baner, som spillerne fylder, og dem, der sidder over. @param {{ courts: number, bench: number, label: string }} props */
export function PadelBaner({ courts, bench, label }) {
  return (
    <div className="pm-trin-courts" role="img" aria-label={label}>
      {Array.from({ length: courts }, (_, i) => <PadelBane key={i} />)}
      {bench > 0 ? (
        <span className="pm-trin-bench">
          <span>
            {Array.from({ length: bench }, (_, i) => (
              <svg key={i} width="24" height="24" viewBox="-14 -14 28 28" aria-hidden><Person /></svg>
            ))}
          </span>
          {bench === 1 ? 'sidder over' : 'sidder over på skift'}
        </span>
      ) : null}
    </div>
  );
}
