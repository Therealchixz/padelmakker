import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { inputStyle } from '../lib/platformTheme';
import { APP_REGIONS } from '../lib/appRegions';
import { PLAY_STYLES, COURT_SIDES, AVAILABILITY, DAYS_OF_WEEK, availabilityLabel, intentDisplayLabel } from '../lib/platformConstants';
import { SIGNUP_INTENTS } from '../lib/signupIntents.js';
import { buildSharedAvailabilityPatch, daysLabel, timesLabel } from '../lib/sharedAvailability';
import { formatPlaytomicLevel } from '../lib/padelLevelUtils';
import { resolveDisplayName, sanitizeText } from '../lib/platformUtils';
import { parseRankedinId } from '../lib/rankedin.js';
import { birthDateProblem } from '../lib/birthDate';
import { isValidCityPlace } from '../lib/dawaPlaceSearch';
import { uploadAvatar } from '../lib/avatarUpload';
import { fetchUsersIBlocked, unblockUser } from '../lib/userModeration';
import { fetchProfilesByIdMap } from '../lib/profileQueries';
import { deleteMyAccount } from '../lib/deleteMyAccount';
import { mapUserFacingError } from '../lib/userFacingErrors';
import { LEGAL_INFO } from '../lib/legalInfo';
import { ScreenHeader } from '../components/ScreenHeader';
import { AvatarCircle } from '../components/AvatarCircle';
import { AvatarPicker } from '../components/AvatarPicker';
import { AppModal } from '../components/AppModal';
import { ChoiceSheet } from '../components/ChoiceSheet';
import { ChipGroup } from '../components/ChipGroup';
import { ChatActionSheet } from '../components/chat/ChatActionSheet';
import { CityPlaceSearchField } from '../components/CityPlaceSearchField';
import { PlaytomicLevelPicker } from '../components/PlaytomicLevelPicker';
import { DeleteAccountDialog } from '../components/DeleteAccountDialog';
import { birthDateLabel, profileFormState } from './profileTabHelpers';
import '../styles/vindue.css';
import '../styles/profile-edit.css';

const SAVE_FAILED = 'Det blev ikke gemt. Tjek din forbindelse, og prøv igen.';
const MONTHS = ['Januar', 'Februar', 'Marts', 'April', 'Maj', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'December'];

const asOptions = (list) => list.map((v) => ({ value: v, label: v }));
const TIME_OPTIONS = AVAILABILITY.map((a) => ({ value: a, label: availabilityLabel(a) }));
const DAY_OPTIONS = DAYS_OF_WEEK.map((d) => ({ value: d.key, label: d.label }));

/** Samme ord i listen som på det, man valgte ("Hyggekampe"). Ældre svar har deres eget navn. */
const intentLabel = (value) => (value ? SIGNUP_INTENTS.find((i) => i.value === value)?.label || intentDisplayLabel(value) : '');
/** Læg et svar til listen, eller tag det af igen. */
const toggled = (list, value) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);

/** En linje: spørgsmålet til venstre og dit svar til højre. Mangler svaret, står der `empty`. */
function AnswerRow({ label, value, empty = 'Tilføj', oneLine = false, danger = false, onClick, ...rest }) {
  return (
    <li>
      <button type="button" className={`pm-svar${danger ? ' pm-svar--roed' : ''}`} aria-haspopup="dialog" onClick={onClick} {...rest}>
        <span>{label}</span>
        {danger ? null : (
          <span className={`pm-svar-valg${value ? '' : ' pm-svar-valg--tom'}${oneLine ? ' pm-svar-valg--kort' : ''}`}>
            {value || empty}
          </span>
        )}
        <ChevronRight size={16} aria-hidden />
      </button>
    </li>
  );
}

function AnswerGroup({ title, children }) {
  const id = useId();
  return (
    <section className="pm-svar-gruppe" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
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
      console.error('profil gemmes:', err);
      setError(SAVE_FAILED);
    }
    setBusy(false);
  };
  return { busy, error, run };
}

/** Et svar, man skriver eller stiller på: vindue med én Gem-knap. */
function AnswerWindow({ title, changed, submit, onClose, children }) {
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

function BirthDateWindow({ form, save, onClose }) {
  const [year, setYear] = useState(form.birth_year);
  const [month, setMonth] = useState(form.birth_month);
  const [day, setDay] = useState(form.birth_day);
  const changed = year !== form.birth_year || month !== form.birth_month || day !== form.birth_day;

  const submit = async () => {
    const problem = birthDateProblem(
      { year, month, day },
      // Dag og måned kan mangle på ældre profiler. Er de sat, må de ikke fjernes igen.
      { requireDayAndMonth: Boolean(form.birth_month && form.birth_day) },
    );
    if (problem) return problem;
    await save({ birth_year: year, birth_month: month, birth_day: day }, {
      birth_year: parseInt(year, 10),
      // Tomme felter udelades: måned/dag kan ikke læses tilbage, så null ville overskrive en
      // gemt dato, som siden bare ikke kunne vise.
      ...(month ? { birth_month: parseInt(month, 10) } : {}),
      ...(day ? { birth_day: parseInt(day, 10) } : {}),
    });
    return '';
  };

  return (
    <AnswerWindow title="Fødselsdato" changed={changed} submit={submit} onClose={onClose}>
      <div className="pm-svar-dato">
        <select className="pm-vindue-field" aria-label="Fødselsdag" value={day} onChange={(e) => setDay(e.target.value)}>
          <option value="">Dag</option>
          {Array.from({ length: 31 }, (_, i) => String(i + 1)).map((d) => <option key={d} value={d}>{d}.</option>)}
        </select>
        <select className="pm-vindue-field" aria-label="Fødselsmåned" value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="">Måned</option>
          {MONTHS.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
        </select>
        <input
          className="pm-vindue-field"
          aria-label="Fødselsår"
          value={year}
          onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
          placeholder="År"
          type="text"
          inputMode="numeric"
        />
      </div>
    </AnswerWindow>
  );
}

function LevelWindow({ form, save, onClose }) {
  const [level, setLevel] = useState(form.levelNumeric);
  const submit = async () => {
    await save({ levelNumeric: level }, { level });
    return '';
  };
  return (
    <AnswerWindow title="Niveau" changed={level !== form.levelNumeric} submit={submit} onClose={onClose}>
      <PlaytomicLevelPicker value={level} onChange={setLevel} />
    </AnswerWindow>
  );
}

function BioWindow({ form, save, onClose }) {
  const [bio, setBio] = useState(form.bio);
  const submit = async () => {
    const text = sanitizeText(bio.trim());
    await save({ bio: text }, { bio: text });
    return '';
  };
  return (
    <AnswerWindow title="Bio" changed={bio !== form.bio} submit={submit} onClose={onClose}>
      <textarea
        className="pm-vindue-field"
        aria-label="Bio"
        rows={5}
        value={bio}
        onChange={(e) => setBio(e.target.value)}
        placeholder="Fortæl lidt om dig som spiller"
      />
    </AnswerWindow>
  );
}

function RankedinWindow({ form, save, onClose }) {
  const [link, setLink] = useState(form.rankedin);
  const submit = async () => {
    const typed = link.trim();
    const rankedinId = parseRankedinId(typed);
    if (typed && !rankedinId) {
      return 'Rankedin-linket ser forkert ud. Kopiér linket til din spillerside på rankedin.com.';
    }
    await save({ rankedin: rankedinId || '' }, { rankedin_id: rankedinId });
    return '';
  };
  return (
    <AnswerWindow title="Rankedin" changed={link !== form.rankedin} submit={submit} onClose={onClose}>
      <p className="pm-vindue-lead">
        Find dig selv på rankedin.com, og sæt linket ind her. Så kan andre se dine kampe og resultater derfra.
      </p>
      <input
        className="pm-vindue-field"
        aria-label="Link til din spillerside på Rankedin"
        type="url"
        inputMode="url"
        autoComplete="off"
        value={link}
        onChange={(e) => setLink(e.target.value)}
        placeholder="Link til din spillerside"
      />
    </AnswerWindow>
  );
}

/** Byen vælges fra listen; et tryk på den gemmer. */
function CityWindow({ onPick, onClose }) {
  return (
    <AppModal open onClose={onClose} title="By" showClose maxWidthPreset="sm">
      <div className="pm-vindue pm-svar-vindue">
        <label className="pm-vindue-label" htmlFor="profil-city" style={{ marginTop: 0 }}>By eller postnummer</label>
        <CityPlaceSearchField
          id="profil-city"
          required
          inline
          value={null}
          onChange={(place) => {
            if (!isValidCityPlace(place)) return;
            onPick(place);
            onClose();
          }}
          inputStyle={{ ...inputStyle, fontSize: 16, minHeight: 50, marginBottom: 0 }}
          placeholder="Fx Aalborg eller 9000"
        />
      </div>
    </AppModal>
  );
}

/** "Hvornår kan du spille?": tider og dage sammen, og man kan vælge flere. */
function WhenSheet({ form, save, onClose }) {
  const [times, setTimes] = useState(form.availability);
  const [days, setDays] = useState(form.available_days);
  const { busy, error, run } = useSubmit(async () => {
    await save(times, days);
    return '';
  }, onClose);
  const changed = timesLabel(times) !== timesLabel(form.availability) || daysLabel(days) !== daysLabel(form.available_days);
  const close = useCloseWithoutLosing(changed, busy, onClose);

  return (
    <ChatActionSheet open title="Hvornår kan du spille?" onClose={close}>
      <div className="pm-svar-ark">
        <ChipGroup label="Tider" options={TIME_OPTIONS} selected={times} onPick={(v) => setTimes((t) => toggled(t, v))} />
        <ChipGroup label="Dage" oneRow options={DAY_OPTIONS} selected={days} onPick={(v) => setDays((d) => toggled(d, v))} />
        {error ? <p className="pm-vindue-error" role="alert">{error}</p> : null}
        <button type="button" className="pm-knap" disabled={busy || !changed} onClick={run}>{busy ? 'Gemmer…' : 'Gem'}</button>
      </div>
    </ChatActionSheet>
  );
}

function AvatarSheet({ avatar, name, userId, save, onClose }) {
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  useEffect(() => (preview ? () => URL.revokeObjectURL(preview) : undefined), [preview]);

  const pickFile = async (file) => {
    setError('');
    setPreview(URL.createObjectURL(file));
    try {
      const url = await uploadAvatar(userId, file);
      await save({ avatar: url }, { avatar: url });
      onClose();
    } catch (e) {
      console.warn('avatar upload:', e?.message || e);
      setPreview('');
      setError(mapUserFacingError(e, 'Billedet kunne ikke uploades. Vælg et JPG-, PNG- eller WebP-billede.'));
    }
  };
  const pickEmoji = async (emoji) => {
    setError('');
    try {
      if (emoji !== avatar) await save({ avatar: emoji }, { avatar: emoji });
      onClose();
    } catch (e) {
      console.error('avatar gemmes:', e);
      setError(SAVE_FAILED);
    }
  };

  return (
    <ChatActionSheet open title="Skift billede" onClose={preview ? undefined : onClose}>
      <div className="pm-svar-ark">
        <AvatarPicker value={avatar} name={name} previewUrl={preview} uploading={Boolean(preview)} onFileSelect={pickFile} onEmojiSelect={pickEmoji} />
        {error ? <p className="pm-vindue-error" role="alert">{error}</p> : null}
      </div>
    </ChatActionSheet>
  );
}

function BlockedSheet({ blocked, onUnblock, onClose }) {
  const [busyId, setBusyId] = useState('');
  return (
    <ChatActionSheet open title="Blokerede spillere" onClose={onClose}>
      <div className="pm-svar-ark">
        {blocked.status === 'loading' ? <p>Henter…</p> : null}
        {blocked.status === 'error' ? <p>Listen kunne ikke hentes. Prøv igen om lidt.</p> : null}
        {blocked.status === 'ready' && blocked.list.length === 0 ? (
          <p>Du har ikke blokeret nogen. Du kan blokere en spiller fra spillerens profil eller i chatten.</p>
        ) : null}
        {blocked.list.length > 0 ? (
          <ul className="pm-svar-blokeret">
            {blocked.list.map((b) => (
              <li key={b.id}>
                <span>{b.name}</span>
                <button
                  type="button"
                  className="pm-knap pm-knap--kant pm-knap--lille"
                  disabled={busyId === b.id}
                  onClick={async () => {
                    setBusyId(b.id);
                    await onUnblock(b);
                    setBusyId('');
                  }}
                >
                  {busyId === b.id ? 'Fjerner…' : 'Fjern blokering'}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </ChatActionSheet>
  );
}

/**
 * "Rediger profil" som en liste med dine svar (ejeren 24. dec. 2026, forslag "A"). Før stod alle
 * valgmuligheder fremme på én gang, og siden fyldte tre skærme. Nu ser man kun det, man har valgt.
 * Et tryk på en linje viser valgene, og svaret gemmes med det samme.
 *
 * Vælger man fra en liste, kommer der et ark op fra bunden. Skriver man, er det et vindue, så
 * telefonens tastatur ikke dækker feltet.
 *
 * `state.open` i adressen åbner et svar direkte (makkerfilteret: "Ændr" ved tider og dage).
 */
export function ProfileEditPage({ user, showToast }) {
  const { updateProfile, signOut, user: authUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(() => location.state?.open || '');
  const close = () => setOpen('');

  // Svar, der er ved at blive gemt, vises med det samme. Går det galt, kommer det gamle tilbage.
  const [saving, setSaving] = useState({});
  const form = { ...profileFormState(user, authUser?.user_metadata), ...saving };
  // Ét ad gangen, så to hurtige svar ikke kan overhale hinanden.
  const queue = useRef(Promise.resolve());
  const save = async (values, fields) => {
    setSaving((s) => ({ ...s, ...values }));
    const run = queue.current.then(() => updateProfile(fields));
    queue.current = run.catch(() => {});
    try {
      await run;
      showToast('Gemt', 'success');
    } finally {
      setSaving((s) => Object.fromEntries(Object.entries(s).filter(([k, v]) => !(k in values && values[k] === v))));
    }
  };
  /** Et svar valgt fra en liste: arket er allerede lukket, så en fejl vises som besked. */
  const pick = (values, fields) => {
    if (Object.entries(values).every(([k, v]) => form[k] === v)) return;
    save(values, fields).catch((e) => {
      console.error('profil gemmes:', e);
      showToast(SAVE_FAILED, 'error');
    });
  };
  // "Hvornår kan du spille?" gælder også makker- og kampfiltret (ejeren 16. dec. 2026),
  // så filtrene gemmes med de samme tider og dage.
  const saveWhen = (times, days) => save({ availability: times, available_days: days }, {
    ...buildSharedAvailabilityPatch(user, { availability: times, days }),
    availability: times,
    available_days: days,
  });

  const [blocked, setBlocked] = useState(/** @type {{ status: string, list: { id: string, name: string }[] }} */ ({ status: 'loading', list: [] }));
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const ids = [...(await fetchUsersIBlocked(user.id))];
        const map = ids.length ? await fetchProfilesByIdMap(ids, 'id, full_name, name') : {};
        if (cancelled) return;
        setBlocked({
          status: 'ready',
          list: ids.map((id) => ({ id, name: resolveDisplayName(map[id] || { id }, null) || 'Spiller' })),
        });
      } catch (e) {
        console.warn('blocked users load:', e?.message || e);
        if (!cancelled) setBlocked({ status: 'error', list: [] });
      }
    })();
    return () => { cancelled = true; };
  }, [user.id]);
  const handleUnblock = async (b) => {
    try {
      await unblockUser(b.id);
      setBlocked((prev) => ({ ...prev, list: prev.list.filter((x) => x.id !== b.id) }));
      showToast(`${b.name} er ikke længere blokeret`, 'success');
    } catch (e) {
      showToast(mapUserFacingError(e, 'Blokeringen kunne ikke fjernes. Prøv igen.'), 'error');
    }
  };

  // Slet konto (ejeren 16. dec. 2026): man sletter selv, i stedet for at skrive til os.
  const handleDeleteAccount = async () => {
    await deleteMyAccount(user.id);
    try {
      await signOut();
    } catch {
      // Kontoen er allerede væk; log ud lokalt uanset svar.
    }
    showToast('Din konto er slettet.', 'success');
    navigate('/', { replace: true });
  };

  const blockedCount = blocked.list.length > 0 ? String(blocked.list.length) : 'Ingen';

  return (
    <div className="pm-svar-side">
      <ScreenHeader title="Rediger profil" back showBell={false} showMessages={false} />

      <button type="button" className="pm-svar-hvem" aria-haspopup="dialog" onClick={() => setOpen('billede')}>
        <AvatarCircle avatar={form.avatar} name={form.full_name} size={60} emojiSize="26px" style={{ background: 'var(--pm-accent-bg)', flexShrink: 0 }} />
        <span>
          <b>{form.full_name}</b>
          <em>Skift billede</em>
        </span>
      </button>

      <AnswerGroup title="Om dig">
        <AnswerRow label="Navn" value={form.full_name} onClick={() => setOpen('navn')} />
        <AnswerRow label="Fødselsdato" value={birthDateLabel(form)} onClick={() => setOpen('foedselsdato')} />
        <AnswerRow label="Region" value={form.area} empty="Vælg" onClick={() => setOpen('region')} />
        <AnswerRow label="By" value={form.city} empty="Vælg" onClick={() => setOpen('by')} />
      </AnswerGroup>

      <AnswerGroup title="Dit spil">
        <AnswerRow label="Niveau" value={form.levelNumeric == null ? '' : formatPlaytomicLevel(form.levelNumeric)} empty="Vælg" onClick={() => setOpen('niveau')} />
        <AnswerRow label="Spillestil" value={form.play_style} onClick={() => setOpen('spillestil')} />
        <AnswerRow label="Side på banen" value={form.court_side} empty="Vælg" onClick={() => setOpen('side')} />
        <AnswerRow label="Du søger mest" value={intentLabel(form.intent_now)} empty="Vælg" onClick={() => setOpen('soeger')} />
      </AnswerGroup>

      <AnswerGroup title="Hvornår kan du spille?">
        <AnswerRow label="Tider" value={timesLabel(form.availability)} empty="Vælg" onClick={() => setOpen('tider')} />
        <AnswerRow label="Dage" value={daysLabel(form.available_days)} empty="Vælg" onClick={() => setOpen('tider')} />
      </AnswerGroup>

      <AnswerGroup title="Mere">
        <AnswerRow label="Bio" value={form.bio} oneLine onClick={() => setOpen('bio')} />
        <AnswerRow label="Rankedin" value={form.rankedin} onClick={() => setOpen('rankedin')} />
        <AnswerRow label="Blokerede spillere" value={blocked.status === 'ready' ? blockedCount : '…'} data-tour="blocked-users-section" onClick={() => setOpen('blokerede')} />
        <AnswerRow label="Slet min konto" danger data-tour="account-deletion-section" onClick={() => setOpen('slet')} />
      </AnswerGroup>

      {open === 'billede' ? <AvatarSheet avatar={form.avatar} name={form.full_name} userId={user.id} save={save} onClose={close} /> : null}
      <AppModal open={open === 'navn'} onClose={close} title="Navn" showClose maxWidthPreset="sm">
        <div className="pm-vindue">
          <p className="pm-vindue-lead" style={{ marginBottom: 0 }}>
            Du kan ikke selv ændre dit navn. Er der en fejl i det, så skriv til os på{' '}
            <a href={`mailto:${LEGAL_INFO.email}`}>{LEGAL_INFO.email}</a>.
          </p>
        </div>
      </AppModal>
      {open === 'foedselsdato' ? <BirthDateWindow form={form} save={save} onClose={close} /> : null}
      <ChoiceSheet
        open={open === 'region'}
        title="Vælg region"
        options={asOptions(APP_REGIONS)}
        value={form.area}
        onPick={(area) => pick({ area }, { area })}
        onClose={close}
      />
      {open === 'by' ? (
        <CityWindow
          onPick={({ city, latitude, longitude }) => pick({ city, latitude, longitude }, { city, latitude, longitude })}
          onClose={close}
        />
      ) : null}
      {open === 'niveau' ? <LevelWindow form={form} save={save} onClose={close} /> : null}
      <ChoiceSheet
        open={open === 'spillestil'}
        title="Spillestil"
        options={asOptions(PLAY_STYLES)}
        value={form.play_style}
        onPick={(v) => pick({ play_style: v }, { play_style: v })}
        onClose={close}
      />
      <ChoiceSheet
        open={open === 'side'}
        title="Side på banen"
        options={asOptions(COURT_SIDES)}
        value={form.court_side}
        onPick={(v) => pick({ court_side: v }, { court_side: v })}
        onClose={close}
      />
      <ChoiceSheet
        open={open === 'soeger'}
        title="Hvad søger du mest?"
        options={SIGNUP_INTENTS}
        value={form.intent_now}
        onPick={(v) => pick({ intent_now: v }, { intent_now: v })}
        onClose={close}
      />
      {open === 'tider' ? <WhenSheet form={form} save={saveWhen} onClose={close} /> : null}
      {open === 'bio' ? <BioWindow form={form} save={save} onClose={close} /> : null}
      {open === 'rankedin' ? <RankedinWindow form={form} save={save} onClose={close} /> : null}
      {open === 'blokerede' ? <BlockedSheet blocked={blocked} onUnblock={handleUnblock} onClose={close} /> : null}
      <DeleteAccountDialog open={open === 'slet'} onClose={close} onConfirm={handleDeleteAccount} />
    </div>
  );
}
