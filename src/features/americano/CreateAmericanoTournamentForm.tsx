import { useMemo, useState } from 'react'
import { Clock, Repeat, TrendingUp } from 'lucide-react'
import {
  Forhaandsvisning, Hvor, Kort, Niveau, PadelBaner, Pris, RetListe, RundKnap, Segment, SkiftRaekke, TekstFelt, tidTekst, Tidspunkt, ValgKort, VARIGHEDER,
} from '../../components/opret/OpretDele'
import { OpretTrin, useOpretTrin } from '../../components/opret/OpretTrin'
import { SpillerFelt, SpillerRaekke } from '../../components/opret/SpillerFelt'
import { addAmericanoPlayers, asParticipants, typedName, type NewPlayer } from '../../lib/americanoPlayers.js'
import { benchCountPerRound, recommendedCourtsPerRound } from '../../lib/americanoRoundRobinSchedule'
import { countLabel } from '../../lib/danishCount'
import { chosenVenue, myLevelRange, timeError, venueError } from '../../lib/matchCreateRow'
import { getMatchVenueOptions } from '../../lib/matchVenueOptions'
import { sendMatchNoticePushes } from '../../lib/notifications'
import { priceNumber, priceWithPayment } from '../../lib/opretPris'
import { nextStart, spanText, suggestedName } from '../../lib/opretTid'
import { levelRangeText, PLAYTOMIC_LEVEL_MAX, PLAYTOMIC_LEVEL_MIN } from '../../lib/padelLevelUtils'
import { sanitizeText } from '../../lib/platformUtils'
import { supabase } from '../../lib/supabase'
import { gamesEach, minutesPerRound, roundChoices } from '../../lib/turneringRunder.js'
import { mapUserFacingError } from '../../lib/userFacingErrors'
import { AmericanoListCard } from './AmericanoListCard'
import { getTournamentFormatLabel } from './americanoDisplayUtils'
import type { AmericanoPlayerSlots, AmericanoPoints, AmericanoTournament, AmericanoTournamentFormat } from './types'

type Props = {
  userId: string
  displayName: string
  avatar?: string | null
  /** Spillerens eget niveau, som turneringen er for, hvis man ikke vælger andet. */
  level?: number | null
  courts: { id: string; name: string }[]
  /** `people`: dem, opretteren har sat på. `failed`: turneringen blev oprettet, men de kom ikke med. */
  onCreated: (tournament: AmericanoTournament, people: NewPlayer[], failed: boolean) => Promise<void> | void
}

type Form = {
  format: AmericanoTournamentFormat
  name: string
  date: string
  time: string
  duration: number
  players: number
  points: AmericanoPoints
  /** Det valgte antal runder, eller null, så længe man lader tiden bestemme. */
  rounds: number | null
  people: NewPlayer[]
  /** Det navn, der er ved at blive skrevet. */
  typed: string
  where: { has: boolean; courtId: string; customCourt: string }
  level: { way: string; min: number; max: number }
  levelOnly: boolean
  isPublic: boolean
  price: string
  payment: string
  rules: string
}

const WHAT = 1
const WHEN = 2
const PLAYERS = 3
const WHO = 4
const PLAYERS_MIN = 4
const PLAYERS_MAX = 16
const NAME_MAX = 60

const newForm = (level?: number | null): Form => ({
  format: 'americano',
  name: '',
  ...nextStart(),
  duration: 120,
  players: 8,
  points: 16,
  rounds: null,
  people: [],
  typed: '',
  where: { has: false, courtId: '', customCourt: '' },
  level: { way: 'mine', ...myLevelRange({ level }) },
  levelOnly: false,
  isPublic: true,
  price: '',
  payment: 'mobilepay',
  rules: '',
})

/** Ledige pladser, når opretteren og dem, der er sat på, har taget deres. */
const seatsLeft = (form: Form) => form.players - 1 - form.people.length

/** Må andre end dem, man selv vælger, melde sig til? */
const isOpenToAll = (form: Form) => form.isPublic && seatsLeft(form) > 0

/** Rækken i americano_tournaments ud fra det, man har valgt. */
function buildTournamentRow(form: Form, userId: string, venues: ReturnType<typeof getMatchVenueOptions>) {
  const venue = chosenVenue(form.where, venues)
  const open = isOpenToAll(form)
  const { options, best, normal } = roundChoices(form)
  const rounds = form.rounds && options.includes(form.rounds) ? form.rounds : best
  const price = priceNumber(form.price)
  return {
    creator_id: userId,
    name: sanitizeText(form.name.trim()) || suggestedName(form.date, getTournamentFormatLabel(form.format)),
    tournament_date: form.date,
    time_slot: form.time,
    court_id: venue.id,
    court_name: venue.name || null,
    player_slots: form.players as AmericanoPlayerSlots,
    courts_per_round: recommendedCourtsPerRound(form.players),
    points_per_match: form.points,
    rounds,
    // Telefoner med en ældre udgave af appen kender kun normal og dobbelt længde.
    opponent_passes: (rounds === normal * 2 ? 2 : 1) as 1 | 2,
    format: form.format,
    description: sanitizeText(form.rules.trim()) || null,
    status: 'registration' as const,
    price_per_person: price,
    payment_method: price > 0 ? form.payment : 'free',
    is_public: open,
    has_waitlist: false,
    enforce_level_interval: open && form.levelOnly && form.level.way !== 'all',
    // Niveauet er til dem, man ikke kender.
    level_min: open ? form.level.min : PLAYTOMIC_LEVEL_MIN,
    level_max: open ? form.level.max : PLAYTOMIC_LEVEL_MAX,
    duration_minutes: form.duration,
  }
}

/** Rækken, som listerne og kvitteringen viser den. */
const asTournament = (row: ReturnType<typeof buildTournamentRow>, id: string): AmericanoTournament => ({
  ...row, id, created_at: '', updated_at: '',
})

/** Når runderne på den tid, der er sat af? Ellers er der en knap, som retter tiden. */
function TimeCheck({ rounds, minutes, duration, games, onFix }: { rounds: number; minutes: number; duration: number; games: number; onFix: (duration: number) => void }) {
  const ok = minutes <= duration
  const enough = VARIGHEDER.find((v) => v.value >= minutes)
  return (
    <div className="pm-trin-check" data-ok={ok ? 'true' : 'false'} role="status">
      <Clock size={20} aria-hidden />
      <div>
        {rounds} runder tager ca. {spanText(minutes)}.{' '}
        {ok ? `Det kan I nå på ${spanText(duration)}. Alle spiller ${games} kampe.` : `I har kun ${spanText(duration)}.`}
        {ok ? null : enough
          ? <button type="button" onClick={() => onFix(enough.value)}>Sæt tiden til {enough.label}</button>
          : ' Vælg færre runder eller færre point.'}
      </div>
    </div>
  )
}

/**
 * Opret Americano/Mexicano i fem trin: Hvad → Hvornår og hvor → Hvor mange → Hvem er med → Se og
 * opret (forslag B, ejeren 23. dec. 2026, og "Americano for alle dine venner" 24. dec. 2026).
 */
export function CreateAmericanoTournamentForm({ userId, displayName, avatar, level, courts, onCreated }: Props) {
  const trin = useOpretTrin(5)
  const [form, setForm] = useState(() => newForm(level))
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const venues = useMemo(() => getMatchVenueOptions(courts), [courts])
  const row = buildTournamentRow(form, userId, venues)
  const formatName = getTournamentFormatLabel(form.format)
  const bench = benchCountPerRound(form.players)
  const left = seatsLeft(form)
  const asked = form.people.filter((p) => p.user_id)

  const change = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }))
    setError('')
  }

  const create = async () => {
    setCreating(true)
    try {
      const { data, error: insertError } = await supabase.from('americano_tournaments').insert(row).select('id').single()
      if (insertError) throw insertError
      const { error: joinError } = await supabase.from('americano_participants').insert({
        tournament_id: data.id,
        user_id: userId,
        display_name: displayName.trim() || 'Spiller',
      })
      if (joinError) console.warn('opret americano/mexicano, opretteren blev ikke meldt til:', joinError.message)
      let failed = false
      if (form.people.length > 0) {
        try {
          const added = await addAmericanoPlayers(supabase, data.id, form.people)
          void sendMatchNoticePushes(added.notices)
          failed = added.skipped > 0
        } catch (err: unknown) {
          console.error('opret americano/mexicano, spillerne:', err)
          failed = true
        }
      }
      await onCreated(asTournament(row, data.id), failed ? [] : form.people, failed)
    } catch (err: unknown) {
      console.error('opret americano/mexicano:', err)
      setError(mapUserFacingError(err, 'Kunne ikke oprette turneringen. Prøv igen.'))
    } finally {
      setCreating(false)
    }
  }

  const goOn = () => {
    const badWhen = timeError(form) || venueError(form.where)
    const typed = left > 0 ? typedName(form.typed) : ''
    if (trin.step === WHEN && badWhen) return setError(badWhen)
    if (trin.step === WHO && typed) return setError(`Tryk "Tilføj", hvis ${typed} skal med, eller slet navnet i feltet.`)
    if (trin.step < trin.total) return trin.next()
    if (badWhen) {
      trin.edit(WHEN)
      return setError(badWhen)
    }
    return void create()
  }

  const when = tidTekst(form)
  const levelText = levelRangeText(form.level.min, form.level.max)
  const courtsText = countLabel(row.courts_per_round, 'bane', 'baner')
  const benchText = bench === 0 ? 'alle spiller hver runde' : `${bench} sidder over ad gangen`
  const peopleText = [
    form.people.length > 0 ? `Dig og ${countLabel(form.people.length, 'anden', 'andre')}` : '',
    left === 0 ? '' : row.is_public ? `${levelText}${row.enforce_level_interval ? ', kun dem' : ''}` : 'kun dem, du inviterer',
  ].filter(Boolean).join(' · ')
  const { title, sub } = [
    { title: 'Hvad vil I spille?', sub: 'Alle spiller med skiftende makkere' },
    { title: 'Hvornår og hvor?', sub: when },
    { title: 'Hvor mange er I?', sub: `${row.name} · ${when}` },
    { title: 'Hvem er med?', sub: `${row.name} · ${form.players} spillere` },
    { title: 'Sådan ser de andre den', sub: 'Passer det, så opret den' },
  ][trin.step - 1]

  return (
    <OpretTrin
      name="Opret Americano/Mexicano"
      trin={trin}
      title={title}
      sub={sub}
      finish={`Opret ${formatName}`}
      onNext={goOn}
      busy={creating ? 'Opretter…' : ''}
      error={error}
    >
      {trin.step === WHAT ? (
        <>
          <div className="pm-trin-choices" role="group" aria-label="Hvad vil I spille?">
            <ValgKort
              icon={<Repeat size={20} />}
              title="Americano"
              text="Makkerne skifter efter en fast plan, så alle spiller med alle."
              on={form.format === 'americano'}
              onPick={() => change({ format: 'americano' })}
            />
            <ValgKort
              icon={<TrendingUp size={20} />}
              title="Mexicano"
              text="Stillingen vælger makkerne, så kampene bliver jævne."
              on={form.format === 'mexicano'}
              onPick={() => change({ format: 'mexicano' })}
            />
          </div>
          <Kort>
            <TekstFelt
              label="Hvad skal den hedde?"
              hint="Lad feltet stå tomt, så finder vi et navn ud fra dagen."
              value={form.name}
              onChange={(name) => change({ name })}
              placeholder={suggestedName(form.date, formatName)}
              maxLength={NAME_MAX}
            />
          </Kort>
        </>
      ) : null}

      {trin.step === WHEN ? (
        <>
          <Tidspunkt value={form} onChange={change} />
          <Hvor
            value={form.where}
            onChange={(patch) => change({ where: { ...form.where, ...patch } })}
            venues={venues}
            later={{ title: 'Vi finder et sted senere', text: 'Du kan skrive det på bagefter' }}
            have="Jeg ved, hvor vi spiller"
          />
        </>
      ) : null}

      {trin.step === PLAYERS ? (
        <>
          <Kort>
            <div className="pm-trin-big">
              <RundKnap label="Færre spillere" onClick={() => change({ players: form.players - 1 })} disabled={form.players <= Math.max(PLAYERS_MIN, form.people.length + 1)} />
              <div className="pm-trin-big-mid" aria-live="polite">
                <span className="pm-trin-big-num">{form.players}</span>
                <small>spillere</small>
              </div>
              <RundKnap plus label="Flere spillere" onClick={() => change({ players: form.players + 1 })} disabled={form.players >= PLAYERS_MAX} />
            </div>
            <PadelBaner courts={row.courts_per_round} bench={bench} label={`${courtsText}, ${benchText}`} />
            <p className="pm-trin-note pm-trin-note--mid">{courtsText} · {benchText}</p>
          </Kort>
          <Kort title="Point pr. kamp">
            <Segment
              label="Point pr. kamp"
              options={[16, 24, 32].map((p) => ({ value: p, label: `${p} point` }))}
              value={form.points}
              onChange={(points) => change({ points })}
            />
            <Segment
              label="Antal runder"
              options={roundChoices(form).options.map((n) => ({ value: n, label: `${n} runder` }))}
              value={row.rounds}
              onChange={(rounds) => change({ rounds })}
            />
            <TimeCheck
              rounds={row.rounds}
              minutes={row.rounds * minutesPerRound(form.points)}
              duration={form.duration}
              games={gamesEach(form.players, row.rounds)}
              onFix={(duration) => change({ duration, rounds: row.rounds })}
            />
          </Kort>
        </>
      ) : null}

      {trin.step === WHO ? (
        <>
          <Kort title="Spillere" value={`${form.people.length + 1} af ${form.players}`}>
            {left > 0 ? (
              <SpillerFelt
                userId={userId}
                players={[{ name: displayName, user_id: userId }, ...form.people]}
                text={form.typed}
                onText={(typed) => change({ typed })}
                onAdd={(player) => setForm((f) => ({ ...f, people: [...f.people, player] }))}
              />
            ) : null}
            <ul className="pm-hvem-list">
              <SpillerRaekke player={{ name: displayName, user_id: userId, avatar }} note="Dig" />
              {form.people.map((p) => (
                <SpillerRaekke
                  key={p.user_id || p.name}
                  player={p}
                  onRemove={() => change({ people: form.people.filter((x) => x !== p) })}
                />
              ))}
            </ul>
            {form.people.length > asked.length ? (
              <p className="pm-trin-note">Turneringen tæller ikke i ELO, når der er spillere uden appen.</p>
            ) : null}
          </Kort>
          {left > 0 ? (
            <Kort>
              <SkiftRaekke
                title={left === 1 ? 'Andre må tage den sidste plads' : `Andre må tage de ${left} sidste pladser`}
                text={form.isPublic ? 'Turneringen står på Kampe' : 'Kun dem, du deler den med, kan se den'}
                on={form.isPublic}
                onChange={(isPublic) => change({ isPublic })}
              />
            </Kort>
          ) : null}
          {row.is_public ? (
            <Niveau value={form.level} mine={myLevelRange({ level })} onChange={(v) => change({ level: v })}>
              {form.level.way === 'all' ? null : (
                <SkiftRaekke
                  title="Kun det niveau kan melde sig"
                  text={form.levelOnly ? 'Andre kan ikke tilmelde sig' : 'Andre kan også tilmelde sig'}
                  on={form.levelOnly}
                  onChange={(levelOnly) => change({ levelOnly })}
                />
              )}
            </Niveau>
          ) : null}
          <Pris price={form.price} payment={form.payment} onChange={change} />
        </>
      ) : null}

      {trin.step === trin.total ? (
        <>
          <Forhaandsvisning>
            <AmericanoListCard
              tournament={asTournament(row, 'ny')}
              courtName={row.court_name || 'Bane ikke valgt'}
              participants={asParticipants([{ user_id: userId, name: displayName, avatar }, ...form.people])}
              tournamentFull={left === 0}
              status="registration"
            />
          </Forhaandsvisning>
          <RetListe
            rows={[
              { label: 'Navn', value: row.name, onEdit: () => trin.edit(WHAT) },
              { label: 'Hvornår', value: when, onEdit: () => trin.edit(WHEN) },
              { label: 'Hvor', value: row.court_name || 'Findes senere', onEdit: () => trin.edit(WHEN) },
              { label: 'Spillere', value: `${form.players} spillere · ${courtsText}`, onEdit: () => trin.edit(PLAYERS) },
              { label: 'Kampe', value: `${row.rounds} runder til ${form.points} point`, onEdit: () => trin.edit(PLAYERS) },
              { label: 'Hvem', value: peopleText, onEdit: () => trin.edit(WHO) },
              { label: 'Pris', value: priceWithPayment(form.price, form.payment), onEdit: () => trin.edit(WHO) },
            ]}
          />
          <Kort>
            <TekstFelt
              label="Er der særlige regler?"
              value={form.rules}
              onChange={(rules) => change({ rules })}
              placeholder="Fx golden point eller 15 minutter pr. kamp"
              rows={2}
              maxLength={600}
            />
          </Kort>
        </>
      ) : null}
    </OpretTrin>
  )
}
