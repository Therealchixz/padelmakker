/**
 * Spørgsmålene i oprettelsen (ejeren 25. dec. 2026): samme stil som "Opret kamp", ét ad gangen.
 * Selve oprettelsen (konto, SMS-kode, fejl) ligger i OnboardingPage.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Check, Eye, EyeOff } from 'lucide-react';
import { AnswerGroup, AnswerRow, AnswerWindow, toggled } from '../AnswerList';
import { AvatarCircle } from '../AvatarCircle';
import { AvatarPicker } from '../AvatarPicker';
import { BottomSheet } from '../BottomSheet';
import { ChipGroup } from '../ChipGroup';
import { ChoiceSheet } from '../ChoiceSheet';
import { CityPlaceSearchField } from '../CityPlaceSearchField';
import { LevelQuiz } from '../LevelQuiz';
import { PlaytomicLevelPicker } from '../PlaytomicLevelPicker';
import { ValgKort } from './OpretDele';
import { MONTH_NAMES } from '../../lib/birthDate';
import { isValidCityPlace } from '../../lib/dawaPlaceSearch';
import { LEGAL_INFO } from '../../lib/legalInfo';
import { formatPlaytomicLevel } from '../../lib/padelLevelUtils';
import { AVAILABILITY, availabilityLabel, COURT_SIDES, DAYS_OF_WEEK, PLAY_STYLES, REGIONS } from '../../lib/platformConstants';
import { toPersonNameCase } from '../../lib/profileUtils';
import { daysLabel, timesLabel } from '../../lib/sharedAvailability';
import { SIGNUP_INTENTS } from '../../lib/signupIntents.js';
import { nameErrorsIn } from '../../lib/signupSteps';
import '../../styles/opret-profil.css';

/**
 * Niveauerne følger Dansk Padel Forbunds skala ("Find/kend dit padelniveau"), som ejeren sendte
 * 24. sep. 2026: 3,0 er 3. division/DPF50, og 4,0 er allerede 1. division/DPF200. Teksten siger
 * først, hvad man kan på banen: de fleste har aldrig spillet turnering.
 */
const LEVEL_CARDS = [
  { value: 1, title: 'Begynder', desc: 'Ny til padel. Du øver dig i at ramme bolden.' },
  { value: 2, title: 'Let øvet', desc: 'Du kan holde bolden i gang. Glasset driller.' },
  { value: 3, title: 'Øvet', desc: 'Du bruger glasset og lobber. Fx 3. division eller DPF50.' },
  { value: 4, title: 'Meget øvet', desc: 'Du styrer tempoet og afgør ved nettet. Fx 1. division eller DPF200.' },
  { value: 5, title: 'Elite', desc: 'Elitedivision, DPF1000 eller landshold.' },
];

const asOptions = (list) => list.map((v) => ({ value: v, label: v }));
const TIME_OPTIONS = AVAILABILITY.map((a) => ({ value: a, label: availabilityLabel(a) }));
const DAY_OPTIONS = DAYS_OF_WEEK.map((d) => ({ value: d.key, label: d.label }));
const HEADING = { margin: '0 0 8px', fontSize: 15, fontWeight: 700, color: 'var(--pm-text)' };
const Optional = () => <span className="pm-opret-valgfrit">(valgfrit)</span>;

/** Et felt med navnet over. Under det står fejlen, eller en kort hjælp. */
export function Felt({ id, label, error = '', hint = '', missing = false, children = null, ...input }) {
  const note = error || hint;
  return (
    <div className="pm-trin-field">
      <label htmlFor={id}>{label}</label>
      <div className="pm-opret-felt">
        <input
          id={id}
          className="pm-trin-input"
          aria-invalid={Boolean(error) || missing || undefined}
          aria-describedby={note ? `${id}-note` : undefined}
          {...input}
        />
        {children}
      </div>
      {note ? <small id={`${id}-note`} role={error ? 'alert' : undefined}>{note}</small> : null}
    </div>
  );
}

/** @param {{ form: any, set: (k: string, v: any) => void, missing: string[], birthDateError: string, children: import('react').ReactNode }} props */
export function NavnTrin({ form, set, missing, birthDateError, children }) {
  const noName = missing.includes('fornavn og efternavn');
  const nameErrors = noName ? nameErrorsIn(form) : { first: '', last: '' };
  const noDate = Boolean(birthDateError) || missing.includes('gyldig fødselsdato');
  return (
    <>
      {children}
      <div className="pm-trin-card pm-opret-felter">
        <div className="pm-opret-to">
          <Felt
            id="onb-first-name"
            label="Fornavn"
            autoComplete="given-name"
            autoCapitalize="words"
            missing={noName && !form.first_name.trim()}
            error={nameErrors.first}
            value={form.first_name}
            onChange={(e) => set('first_name', e.target.value)}
            onBlur={() => set('first_name', toPersonNameCase(form.first_name))}
          />
          <Felt
            id="onb-last-name"
            label="Efternavn"
            autoComplete="family-name"
            autoCapitalize="words"
            missing={noName && !form.last_name.trim()}
            error={nameErrors.last}
            value={form.last_name}
            onChange={(e) => set('last_name', e.target.value)}
            onBlur={() => set('last_name', toPersonNameCase(form.last_name, { lastName: true }))}
          />
        </div>
        <div className="pm-trin-field" role="group" aria-labelledby="onb-birth-label">
          <span id="onb-birth-label" className="pm-opret-navn">Fødselsdato</span>
          <div className="pm-opret-dato">
            <select
              id="onb-birth-day"
              className="pm-trin-input"
              aria-label="Dag"
              autoComplete="bday-day"
              aria-invalid={(noDate && (Boolean(birthDateError) || !form.birth_day)) || undefined}
              value={form.birth_day}
              onChange={(e) => set('birth_day', e.target.value)}
            >
              <option value="">Dag</option>
              {Array.from({ length: 31 }, (_, i) => String(i + 1)).map((d) => <option key={d} value={d}>{d}.</option>)}
            </select>
            <select
              className="pm-trin-input"
              aria-label="Måned"
              autoComplete="bday-month"
              aria-invalid={(noDate && (Boolean(birthDateError) || !form.birth_month)) || undefined}
              value={form.birth_month}
              onChange={(e) => set('birth_month', e.target.value)}
            >
              <option value="">Måned</option>
              {MONTH_NAMES.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
            </select>
            <input
              className="pm-trin-input"
              aria-label="År"
              autoComplete="bday-year"
              type="text"
              inputMode="numeric"
              placeholder="År"
              aria-invalid={(noDate && (Boolean(birthDateError) || form.birth_year.length !== 4)) || undefined}
              aria-describedby="onb-birth-note"
              value={form.birth_year}
              onChange={(e) => set('birth_year', e.target.value.replace(/\D/g, '').slice(0, 4))}
            />
          </div>
          <small id="onb-birth-note" role={birthDateError ? 'alert' : undefined}>
            {birthDateError || 'Din fødselsdato vises ikke offentligt.'}
          </small>
        </div>
      </div>
    </>
  );
}

/**
 * Er man inde med Google, mangler kun telefonnummeret.
 * @param {{ form: any, set: (k: string, v: any) => void, missing: string[], errors: { phone: string, email: string, password: string }, touch: (k: string) => void, onlyPhone: boolean }} props
 */
export function LoginTrin({ form, set, missing, errors, touch, onlyPhone }) {
  const [showPassword, setShowPassword] = useState(false);
  return (
    <div className="pm-trin-card pm-opret-felter">
      <Felt
        id="onb-phone"
        label="Telefonnummer"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="20 11 22 33"
        error={errors.phone}
        missing={missing.includes('gyldigt telefonnummer')}
        value={form.phone}
        onChange={(e) => set('phone', e.target.value)}
        onBlur={() => touch('phone')}
      />
      {onlyPhone ? null : (
        <>
          <Felt
            id="onb-email"
            label="E-mail"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            placeholder="navn@mail.dk"
            error={errors.email}
            missing={missing.includes('gyldig e-mail')}
            value={form.email}
            onChange={(e) => set('email', e.target.value)}
            onBlur={() => touch('email')}
          />
          <Felt
            id="onb-password"
            label="Adgangskode"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            autoCapitalize="none"
            hint="Mindst 8 tegn."
            error={errors.password}
            missing={missing.includes('adgangskode på mindst 8 tegn')}
            value={form.password}
            onChange={(e) => set('password', e.target.value)}
            onBlur={() => touch('password')}
          >
            <button
              type="button"
              className="pm-auth-vis"
              aria-label={showPassword ? 'Skjul adgangskode' : 'Vis adgangskode'}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((v) => !v)}
            >
              {showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
            </button>
          </Felt>
        </>
      )}
    </div>
  );
}

function LevelWindow({ value, onSave, onClose }) {
  const [level, setLevel] = useState(value);
  const submit = async () => { onSave(level); return ''; };
  return (
    <AnswerWindow title="Dit niveau" changed={level !== value} submit={submit} onClose={onClose}>
      <PlaytomicLevelPicker value={level} onChange={setLevel} />
    </AnswerWindow>
  );
}

/** Kortet, niveauet hører til: 3,4 er stadig "Øvet". */
const cardFor = (level) => (level == null ? null : Math.min(5, Math.max(1, Math.floor(Number(level)))));

/** @param {{ level: number | null, onPick: (level: number) => void }} props */
export function NiveauTrin({ level, onPick }) {
  const [open, setOpen] = useState('');
  const close = () => setOpen('');
  const picked = cardFor(level);
  return (
    <>
      <div id="onb-level-section" className="pm-trin-choices pm-opret-niveauer">
        {LEVEL_CARDS.map((c) => (
          <ValgKort
            key={c.value}
            // Har man skrevet sit niveau selv, står det på kortet ("3,4"), så man kan se, det er med.
            icon={formatPlaytomicLevel(picked === c.value ? level : c.value)}
            title={c.title}
            text={c.desc}
            on={picked === c.value}
            onPick={() => onPick(c.value)}
          />
        ))}
      </div>
      <div className="pm-opret-links">
        <button type="button" className="pm-auth-link" onClick={() => setOpen('hjaelp')}>Hjælp mig med at vælge</button>
        <button type="button" className="pm-auth-link" onClick={() => setOpen('skriv')}>Skriv det selv</button>
      </div>
      <BottomSheet open={open === 'hjaelp'} title="Find dit niveau" onClose={close}>
        <div className="pm-svar-ark">
          <LevelQuiz onUse={(suggested) => { onPick(suggested); close(); }} onManual={() => setOpen('skriv')} />
        </div>
      </BottomSheet>
      {open === 'skriv' ? <LevelWindow value={level} onSave={onPick} onClose={close} /> : null}
    </>
  );
}

/** @param {{ form: any, set: (k: string, v: any) => void, missing: string[], onPlace: (place: any) => void }} props */
export function StedTrin({ form, set, missing, onPlace }) {
  const [regionOpen, setRegionOpen] = useState(false);
  const hasCity = isValidCityPlace(form);
  return (
    <>
      <div className="pm-trin-card pm-opret-felter">
        <div id="onb-city" className="pm-trin-field">
          <label htmlFor="onb-city-input">By</label>
          <CityPlaceSearchField
            id="onb-city-input"
            className="pm-trin-input"
            required
            missing={missing.includes('by')}
            value={hasCity ? { city: form.city, latitude: form.latitude, longitude: form.longitude, label: form.cityLabel || form.city } : null}
            onChange={onPlace}
          />
        </div>
        {/* Byen siger selv, hvilken region det er. Linjen er her, så man kan se og rette den. */}
        {hasCity ? (
          <ul className="pm-opret-region">
            <AnswerRow
              id="onb-region"
              label="Region"
              value={form.area}
              empty="Vælg"
              data-missing={missing.includes('region') || undefined}
              onClick={() => setRegionOpen(true)}
            />
          </ul>
        ) : null}
        <ChoiceSheet open={regionOpen} title="Region" options={asOptions(REGIONS)} value={form.area} onPick={(region) => set('area', region)} onClose={() => setRegionOpen(false)} />
      </div>
      <div className="pm-trin-card pm-opret-felter">
        <ChipGroup
          label={<>Dage <Optional /></>}
          headingStyle={HEADING}
          oneRow
          onCard
          options={DAY_OPTIONS}
          selected={form.available_days}
          onPick={(v) => set('available_days', toggled(form.available_days, v))}
        />
        <ChipGroup
          label={<>Tidspunkt <Optional /></>}
          headingStyle={HEADING}
          onCard
          options={TIME_OPTIONS}
          selected={form.availability}
          onPick={(v) => set('availability', toggled(form.availability, v))}
        />
      </div>
    </>
  );
}

function BioWindow({ value, onSave, onClose }) {
  const [bio, setBio] = useState(value);
  const submit = async () => { onSave(bio.trim()); return ''; };
  return (
    <AnswerWindow title="Lidt om dig" changed={bio !== value} submit={submit} onClose={onClose}>
      <textarea
        className="pm-vindue-field"
        aria-label="Lidt om dig"
        rows={5}
        value={bio}
        onChange={(e) => setBio(e.target.value)}
        placeholder="Fx: Spiller mest om aftenen og er med på det hele"
      />
    </AnswerWindow>
  );
}

/**
 * "Sådan ser de andre dig". Et tryk på en linje retter svaret.
 *
 * @param {{
 *   form: any,
 *   set: (k: string, v: any) => void,
 *   missing: string[],
 *   edit: (step: string) => void,
 *   previewUrl: string | null,
 *   onFile: (file: File) => void,
 *   onEmoji: (emoji: string) => void,
 *   acceptedTerms: boolean,
 *   onTerms: (on: boolean) => void,
 *   children: import('react').ReactNode,
 * }} props
 *   children: tjekket for, om man er en robot.
 */
export function OverblikTrin({ form, set, missing, edit, previewUrl, onFile, onEmoji, acceptedTerms, onTerms, children }) {
  const [open, setOpen] = useState('');
  const close = () => setOpen('');
  const name = `${form.first_name} ${form.last_name}`.trim();
  const card = LEVEL_CARDS.find((c) => c.value === cardFor(form.levelNumeric));
  const level = form.levelNumeric == null ? '' : formatPlaytomicLevel(form.levelNumeric);
  const when = [daysLabel(form.available_days), timesLabel(form.availability).toLowerCase()].filter(Boolean).join(' · ');
  return (
    <>
      <div className="pm-trin-card pm-opret-mig">
        <button type="button" className="pm-opret-foto" aria-label="Vælg profilbillede" aria-haspopup="dialog" onClick={() => setOpen('billede')}>
          {previewUrl
            ? <img src={previewUrl} alt="" />
            : <AvatarCircle avatar={form.avatar} name={name} size={68} emojiSize="32px" style={{ background: 'var(--pm-accent-bg)', color: 'var(--pm-accent)' }} />}
          <span><Camera size={16} aria-hidden /></span>
        </button>
        <div>
          <b>{name}</b>
          <small>{[level && `Niveau ${level}`, form.city].filter(Boolean).join(' · ')}</small>
        </div>
        <button type="button" className="pm-auth-link" aria-label="Ret navn og fødselsdato" onClick={() => edit('navn')}>Ret</button>
      </div>

      <div className="pm-opret-linjer">
        <AnswerGroup ariaLabel="Dine svar">
          <AnswerRow label="Niveau" value={level && `${level} ${card?.title || ''}`} empty="Vælg" onClick={() => edit('niveau')} />
          <AnswerRow label="By" value={form.city} empty="Vælg" onClick={() => edit('sted')} />
          <AnswerRow label="Du kan spille" value={when} empty="Vælg" onClick={() => edit('sted')} />
          <AnswerRow id="onb-court-side" label="Side på banen" value={form.court_side} empty="Vælg" data-missing={missing.includes('side på banen') || undefined} onClick={() => setOpen('side')} />
          <AnswerRow id="onb-style" label="Spillestil" value={form.style} empty="Vælg" data-missing={missing.includes('spillestil') || undefined} onClick={() => setOpen('spillestil')} />
          <AnswerRow label="Du søger mest" value={SIGNUP_INTENTS.find((i) => i.value === form.intent_now)?.label} empty="Vælg" onClick={() => setOpen('soeger')} />
          <AnswerRow label="Lidt om dig" value={form.bio} empty="Skriv lidt" oneLine onClick={() => setOpen('bio')} />
        </AnswerGroup>
      </div>

      <label id="onb-terms" className="pm-opret-vilkaar" data-missing={missing.includes('accept af vilkår og privatlivspolitik') || undefined}>
        <input type="checkbox" checked={acceptedTerms} onChange={(e) => onTerms(e.target.checked)} />
        <span aria-hidden><Check size={15} strokeWidth={3.2} /></span>
        <p>
          Jeg accepterer{' '}
          <Link to="/handelsbetingelser" target="_blank" rel="noopener noreferrer">handelsbetingelserne</Link>{' '}
          og{' '}
          <Link to="/privatlivspolitik" target="_blank" rel="noopener noreferrer">privatlivspolitikken</Link>{' '}
          og er mindst {LEGAL_INFO.minAgeYears} år.
        </p>
      </label>
      {/*
        Mail er slået til som standard, og så skal det stå her, ikke gemt i en indstilling, man skal
        lede efter. Tallet skal passe med det, vi sender: at love mindre er en urigtig oplysning.
        Kan man slippe af med en mail med ét klik, trykker man ikke "spam", og så når de vigtige
        mails (adgangskode, bekræftelse) stadig frem.
      */}
      <p className="pm-opret-mails">
        Vi sender dig en mail om nye kampe og spillere, der passer til dig (højst én om dagen), hvis en af dine kampe
        bliver aflyst eller ændret, dagen før du skal spille, når en kamp venter på dit svar, og når en spiller inviterer
        dig eller skriver til dig. Du kan afmelde med ét klik i mailen.
      </p>
      {children}

      <BottomSheet open={open === 'billede'} title="Profilbillede" onClose={close}>
        <div className="pm-svar-ark">
          <AvatarPicker
            value={form.avatar}
            name={name}
            previewUrl={previewUrl}
            onFileSelect={(file) => { onFile(file); close(); }}
            onEmojiSelect={(emoji) => { onEmoji(emoji); close(); }}
          />
        </div>
      </BottomSheet>
      <ChoiceSheet open={open === 'side'} title="Side på banen" options={asOptions(COURT_SIDES)} value={form.court_side} onPick={(v) => set('court_side', v)} onClose={close} />
      <ChoiceSheet open={open === 'spillestil'} title="Spillestil" options={asOptions(PLAY_STYLES)} value={form.style} onPick={(v) => set('style', v)} onClose={close} />
      <ChoiceSheet
        open={open === 'soeger'}
        title="Hvad søger du mest?"
        options={SIGNUP_INTENTS}
        value={form.intent_now}
        onPick={(v) => set('intent_now', v === form.intent_now ? '' : v)}
        onClose={close}
      />
      {open === 'bio' ? <BioWindow value={form.bio} onSave={(v) => set('bio', v)} onClose={close} /> : null}
    </>
  );
}
