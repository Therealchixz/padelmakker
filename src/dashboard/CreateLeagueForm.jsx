/**
 * Opret liga i fire trin: Navn → Hvornår → Hvordan → Se og opret (forslag B, ejeren 23. dec. 2026).
 * Kun administratorer kan oprette en liga.
 */
import { useState } from 'react';
import { GitBranch, Repeat, Shuffle, Users } from 'lucide-react';
import { Forhaandsvisning, Kalender, Kort, Piller, RetListe, Segment, TalRaekke, TekstFelt, ValgKort } from '../components/opret/OpretDele';
import { OpretTrin, useOpretTrin } from '../components/opret/OpretTrin';
import { APP_REGIONS, leagueRegionLabel } from '../lib/appRegions';
import { firstLeagueDay, moveLeagueDate, newLeagueDates, SEASON_WEEKS, seasonLengthLabel } from '../lib/ligaCreateDefaults.js';
import { ligaMatchSystemLabel } from '../lib/ligaDisplayUtils';
import { addDays, danishNow, shortDay } from '../lib/opretTid';
import { sanitizeText } from '../lib/platformUtils';
import { OpenLeagueCard } from './LigaOverview';

const NAME = 1;
const WHEN = 2;
const HOW = 3;
const NAME_MAX = 60;

const DATES = [
  { key: 'deadline', label: 'Tilmelding' },
  { key: 'start', label: 'Start' },
  { key: 'end', label: 'Slut' },
];
const SYSTEMS = [
  { id: 'round_robin', icon: <Repeat size={20} />, text: 'Alle hold møder hinanden én gang.' },
  { id: 'swiss', icon: <Shuffle size={20} />, text: 'Hold møder dem, de ligger lige med. Færre kampe, og de bliver jævne.' },
  { id: 'knockout', icon: <GitBranch size={20} />, text: 'Taber man, er man ude. Vinderne går videre.' },
];
const MAX_TEAMS = [
  { value: null, label: 'Ingen grænse' },
  ...[4, 6, 8, 10, 12, 16, 20, 24, 32].map((n) => ({ value: n, label: String(n) })),
];
const POINTS = [
  { key: 'win', title: 'Sejr', text: '2–0 eller 2–1', min: 1, max: 9 },
  { key: 'draw', title: 'Tabt i tiebreak', text: 'Fx 6–7', min: 0, max: 5 },
  { key: 'loss', title: 'Tabt kamp', text: 'Fx 2–6', min: 0, max: 3 },
];

const newForm = (user, today) => ({
  name: '',
  region: leagueRegionLabel(null, user.area),
  dates: newLeagueDates(today),
  system: 'round_robin',
  maxTeams: null,
  divisions: 1,
  points: { win: 3, draw: 1, loss: 0 },
  rules: '',
});

/** Rækken i leagues ud fra det, man har valgt. */
const leagueRow = (form, user) => ({
  name: sanitizeText(form.name.trim()),
  description: null,
  season_type: 'monthly',
  start_date: form.dates.start,
  end_date: form.dates.end,
  max_teams: form.maxTeams,
  region: form.region || null,
  num_divisions: form.divisions,
  registration_deadline: form.dates.deadline,
  match_system: form.system,
  points_win: form.points.win,
  points_draw: form.points.draw,
  points_loss: form.points.loss,
  promotion_spots: 2,
  relegation_spots: 2,
  rules_notes: sanitizeText(form.rules.trim()) || null,
  created_by: user.id,
});

/**
 * @param {{ user: any, creating: boolean, onCreate: (row: object) => void }} props
 */
export function CreateLeagueForm({ user, creating, onCreate }) {
  const trin = useOpretTrin(4);
  const [today] = useState(() => danishNow().today);
  const [form, setForm] = useState(() => newForm(user, today));
  const [picking, setPicking] = useState('start');
  const [error, setError] = useState('');

  const change = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setError('');
  };

  const goOn = () => {
    if (!form.name.trim()) {
      if (trin.step !== NAME) trin.edit(NAME);
      return setError('Skriv, hvad ligaen skal hedde.');
    }
    return trin.step < trin.total ? trin.next() : onCreate(leagueRow(form, user));
  };

  const { dates } = form;
  const row = leagueRow(form, user);
  const season = `${shortDay(dates.start)} – ${shortDay(dates.end)}`;
  const length = seasonLengthLabel(dates.start, dates.end);
  const teams = form.maxTeams ? `Højst ${form.maxTeams} hold` : 'Ingen grænse';
  const { title, sub } = [
    { title: 'Hvad skal ligaen hedde?', sub: 'Hold på to spiller mod andre hold' },
    { title: 'Hvornår skal ligaen køre?', sub: `${season} · ${length}` },
    { title: 'Hvordan spiller I?', sub: `${row.name} · ${season}` },
    { title: 'Sådan ser de andre ligaen', sub: 'Passer det, så opret den' },
  ][trin.step - 1];

  return (
    <OpretTrin
      name="Opret liga"
      trin={trin}
      title={title}
      sub={sub}
      finish="Opret liga"
      onNext={goOn}
      busy={creating ? 'Opretter…' : ''}
      error={error}
    >
      {trin.step === NAME ? (
        <>
          <Kort>
            <TekstFelt label="Navn" value={form.name} onChange={(name) => change({ name })} placeholder="Fx Vinterligaen" maxLength={NAME_MAX} />
          </Kort>
          <Kort title="Hvor spilles den?">
            <Piller
              label="Landsdel"
              options={APP_REGIONS.map((r) => ({ value: r, label: r }))}
              value={form.region}
              onChange={(region) => change({ region })}
            />
          </Kort>
        </>
      ) : null}

      {trin.step === WHEN ? (
        <>
          <Kort>
            <div className="pm-trin-dates" role="group" aria-label="Hvilken dato vil du vælge?">
              {DATES.map((d) => (
                <button key={d.key} type="button" aria-pressed={picking === d.key} onClick={() => setPicking(d.key)}>
                  <small>{d.label}</small>
                  <b>{shortDay(dates[d.key])}</b>
                </button>
              ))}
            </div>
            <Kalender
              value={dates[picking]}
              min={firstLeagueDay(dates, picking, today)}
              from={dates.start}
              to={dates.end}
              onPick={(ymd) => change({ dates: moveLeagueDate(dates, picking, ymd) })}
            />
          </Kort>
          <Kort title="Hvor længe?" value={length}>
            <Segment
              label="Hvor længe?"
              options={SEASON_WEEKS.map((w) => ({ value: addDays(dates.start, w * 7), label: `${w} uger` }))}
              value={dates.end}
              onChange={(end) => change({ dates: moveLeagueDate(dates, 'end', end) })}
            />
            <p className="pm-trin-note" aria-live="polite">
              Hold kan melde sig til frem til {shortDay(dates.deadline)} Sidste kamp skal være spillet {shortDay(dates.end)}
            </p>
          </Kort>
        </>
      ) : null}

      {trin.step === HOW ? (
        <>
          <div className="pm-trin-choices" role="group" aria-label="Hvordan spiller I?">
            {SYSTEMS.map((s) => (
              <ValgKort key={s.id} icon={s.icon} title={ligaMatchSystemLabel(s.id)} text={s.text} on={form.system === s.id} onPick={() => change({ system: s.id })} />
            ))}
          </div>
          <Kort title="Hvor mange hold?">
            <Piller label="Højst antal hold" options={MAX_TEAMS} value={form.maxTeams} onChange={(maxTeams) => change({ maxTeams })} />
            <TalRaekke
              title="Divisioner"
              text="Holdene fordeles efter niveau, når ligaen starter"
              value={form.divisions}
              min={1}
              max={8}
              onChange={(divisions) => change({ divisions })}
            />
          </Kort>
          {form.system === 'knockout' ? null : (
            <Kort title="Point">
              {POINTS.map((p) => (
                <TalRaekke
                  key={p.key}
                  title={p.title}
                  text={p.text}
                  value={form.points[p.key]}
                  min={p.min}
                  max={p.max}
                  onChange={(n) => change({ points: { ...form.points, [p.key]: n } })}
                />
              ))}
            </Kort>
          )}
          <Kort>
            <TekstFelt
              label="Er der særlige regler?"
              hint="Ellers gælder Dansk Padel Forbunds regler."
              value={form.rules}
              onChange={(rules) => change({ rules })}
              placeholder="Fx golden point ved 40–40"
              rows={2}
              maxLength={600}
            />
          </Kort>
        </>
      ) : null}

      {trin.step === trin.total ? (
        <>
          <Forhaandsvisning>
            <OpenLeagueCard
              item={{ league: { ...row, id: 'ny', status: 'registration' }, regionLabel: form.region, regCount: 0, maxTeams: form.maxTeams, joined: false }}
              onSignUp={() => {}}
              onOpen={() => {}}
            />
          </Forhaandsvisning>
          <p className="pm-trin-tell">
            <Users size={20} aria-hidden />
            <span>Hold kan melde sig til, så snart du har oprettet ligaen.</span>
          </p>
          <RetListe
            rows={[
              { label: 'Navn', value: row.name, onEdit: () => trin.edit(NAME) },
              { label: 'Hvor', value: form.region || 'Ikke valgt', onEdit: () => trin.edit(NAME) },
              { label: 'Tilmelding', value: `Senest ${shortDay(dates.deadline)}`, onEdit: () => trin.edit(WHEN) },
              { label: 'Spilles', value: `${season} · ${length}`, onEdit: () => trin.edit(WHEN) },
              { label: 'Form', value: ligaMatchSystemLabel(form.system), onEdit: () => trin.edit(HOW) },
              { label: 'Hold', value: `${teams}${form.divisions > 1 ? ` · ${form.divisions} divisioner` : ''}`, onEdit: () => trin.edit(HOW) },
              ...(form.system === 'knockout' ? [] : [{
                label: 'Point',
                value: `Sejr ${form.points.win} · tiebreak ${form.points.draw} · nederlag ${form.points.loss}`,
                onEdit: () => trin.edit(HOW),
              }]),
            ]}
          />
        </>
      ) : null}
    </OpretTrin>
  );
}
