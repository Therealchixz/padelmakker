import { useMemo, useState } from 'react'
import { Clock, Repeat, TrendingUp } from 'lucide-react'
import {
  Forhaandsvisning, Hvor, Kort, Niveau, PadelBaner, Pris, RetListe, RundKnap, Segment, SkiftRaekke, TekstFelt, tidTekst, Tidspunkt, ValgKort, VARIGHEDER,
} from '../../components/opret/OpretDele'
import { OpretTrin, useOpretTrin } from '../../components/opret/OpretTrin'
import { chosenVenue, myLevelRange, timeError, venueError } from '../../lib/matchCreateRow'
import { getMatchVenueOptions } from '../../lib/matchVenueOptions'
import { priceNumber, priceWithPayment } from '../../lib/opretPris'
import { nextStart, spanText, suggestedName } from '../../lib/opretTid'
import { levelRangeText } from '../../lib/padelLevelUtils'
import { sanitizeText } from '../../lib/platformUtils'
import { supabase } from '../../lib/supabase'
import { mapUserFacingError } from '../../lib/userFacingErrors'
import { AmericanoListCard } from './AmericanoListCard'
import { getCreateFormSchedulePreview, getTournamentFormatLabel, recommendedCourtsPerRound } from './americanoDisplayUtils'
import type { AmericanoOpponentPasses, AmericanoPlayerSlots, AmericanoPoints, AmericanoTournament, AmericanoTournamentFormat } from './types'

export type CreatedTournamentInfo = {
  id: string
  name: string
  format: AmericanoTournamentFormat
  tournament_date: string
  time_slot: string
  player_slots: number
  points_per_match: number
  court_name: string | null
}

type Props = {
  userId: string
  displayName: string
  avatar?: string | null
  /** Spillerens eget niveau, som turneringen er for, hvis man ikke vælger andet. */
  level?: number | null
  courts: { id: string; name: string }[]
  onCreated: (info: CreatedTournamentInfo) => Promise<void> | void
}

type Form = {
  format: AmericanoTournamentFormat
  name: string
  date: string
  time: string
  duration: number
  players: number
  points: AmericanoPoints
  passes: AmericanoOpponentPasses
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
const WHERE = 4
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
  passes: 1,
  where: { has: false, courtId: '', customCourt: '' },
  level: { way: 'mine', ...myLevelRange({ level }) },
  levelOnly: false,
  isPublic: true,
  price: '',
  payment: 'mobilepay',
  rules: '',
})

/** Rækken i americano_tournaments ud fra det, man har valgt. */
function buildTournamentRow(form: Form, userId: string, venues: ReturnType<typeof getMatchVenueOptions>) {
  const venue = chosenVenue(form.where, venues)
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
    opponent_passes: form.passes,
    format: form.format,
    description: sanitizeText(form.rules.trim()) || null,
    status: 'registration' as const,
    price_per_person: price,
    payment_method: price > 0 ? form.payment : 'free',
    is_public: form.isPublic,
    has_waitlist: false,
    enforce_level_interval: form.levelOnly && form.level.way !== 'all',
    level_min: form.level.min,
    level_max: form.level.max,
    duration_minutes: form.duration,
  }
}

/** Når runderne på den tid, der er sat af? Ellers er der en knap, som retter tiden. */
function TimeCheck({ rounds, minutes, duration, onFix }: { rounds: number; minutes: number; duration: number; onFix: (duration: number) => void }) {
  const ok = minutes <= duration
  const enough = VARIGHEDER.find((v) => v.value >= minutes)
  return (
    <div className="pm-trin-check" data-ok={ok ? 'true' : 'false'} role="status">
      <Clock size={20} aria-hidden />
      <div>
        {rounds} runder tager ca. {spanText(minutes)}.{' '}
        {ok ? `Det kan I nå på ${spanText(duration)}.` : `I har kun ${spanText(duration)}.`}
        {ok ? null : enough
          ? <button type="button" onClick={() => onFix(enough.value)}>Sæt tiden til {enough.label}</button>
          : ' Vælg færre spillere eller færre point.'}
      </div>
    </div>
  )
}

/**
 * Opret Americano/Mexicano i fem trin: Hvad → Hvornår → Hvor mange → Hvor og med hvem → Se og opret
 * (forslag B, ejeren 23. dec. 2026).
 */
export function CreateAmericanoTournamentForm({ userId, displayName, avatar, level, courts, onCreated }: Props) {
  const trin = useOpretTrin(5)
  const [form, setForm] = useState(() => newForm(level))
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const venues = useMemo(() => getMatchVenueOptions(courts), [courts])
  const row = buildTournamentRow(form, userId, venues)
  const formatName = getTournamentFormatLabel(form.format)
  const plan = getCreateFormSchedulePreview({
    format: form.format,
    playerSlots: form.players,
    courtsPerRound: row.courts_per_round,
    opponentPasses: form.passes,
    pointsPerMatch: form.points,
  })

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
      await onCreated({
        id: data.id,
        name: row.name,
        format: row.format,
        tournament_date: row.tournament_date,
        time_slot: row.time_slot,
        player_slots: row.player_slots,
        points_per_match: row.points_per_match,
        court_name: row.court_name,
      })
    } catch (err: unknown) {
      console.error('opret americano/mexicano:', err)
      setError(mapUserFacingError(err, 'Kunne ikke oprette turneringen. Prøv igen.'))
    } finally {
      setCreating(false)
    }
  }

  const goOn = () => {
    const late = timeError(form)
    const noVenue = venueError(form.where)
    if (trin.step === WHEN && late) return setError(late)
    if (trin.step === WHERE && noVenue) return setError(noVenue)
    if (trin.step < trin.total) return trin.next()
    if (late || noVenue) {
      trin.edit(late ? WHEN : WHERE)
      return setError(late || noVenue)
    }
    return void create()
  }

  const when = tidTekst(form)
  const levelText = levelRangeText(form.level.min, form.level.max)
  const courtsText = `${plan.effectiveCourts} ${plan.effectiveCourts === 1 ? 'bane' : 'baner'}`
  const benchText = plan.bench === 0 ? 'alle spiller hver runde' : `${plan.bench} sidder over ad gangen`
  const { title, sub } = [
    { title: 'Hvad vil I spille?', sub: 'Alle spiller med skiftende makkere' },
    { title: 'Hvornår spiller I?', sub: when },
    { title: 'Hvor mange er I?', sub: `${row.name} · ${when}` },
    { title: 'Hvor og med hvem?', sub: `${form.players} spillere · ${when}` },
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

      {trin.step === WHEN ? <Tidspunkt value={form} onChange={change} /> : null}

      {trin.step === PLAYERS ? (
        <>
          <Kort>
            <div className="pm-trin-big">
              <RundKnap label="Færre spillere" onClick={() => change({ players: form.players - 1 })} disabled={form.players <= PLAYERS_MIN} />
              <div className="pm-trin-big-mid" aria-live="polite">
                <span className="pm-trin-big-num">{form.players}</span>
                <small>spillere</small>
              </div>
              <RundKnap plus label="Flere spillere" onClick={() => change({ players: form.players + 1 })} disabled={form.players >= PLAYERS_MAX} />
            </div>
            <PadelBaner courts={plan.effectiveCourts} bench={plan.bench} label={`${courtsText}, ${benchText}`} />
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
              options={[{ value: 1, label: `${plan.normalRounds} runder` }, { value: 2, label: `${plan.longRounds} runder` }]}
              value={form.passes}
              onChange={(passes) => change({ passes })}
            />
            <TimeCheck rounds={plan.selectedRounds} minutes={plan.estSelectedMin} duration={form.duration} onFix={(duration) => change({ duration })} />
          </Kort>
        </>
      ) : null}

      {trin.step === WHERE ? (
        <>
          <Hvor
            value={form.where}
            onChange={(patch) => change({ where: { ...form.where, ...patch } })}
            venues={venues}
            later={{ title: 'Vi finder et sted senere', text: 'Du kan skrive det på bagefter' }}
            have="Jeg ved, hvor vi spiller"
          />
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
          <Kort>
            <SkiftRaekke
              title="Alle kan finde turneringen"
              text={form.isPublic ? 'Den står på Kampe og kan deles' : 'Kun dem, du deler den med, kan se den'}
              on={form.isPublic}
              onChange={(isPublic) => change({ isPublic })}
            />
          </Kort>
          <Pris price={form.price} payment={form.payment} onChange={change} />
        </>
      ) : null}

      {trin.step === trin.total ? (
        <>
          <Forhaandsvisning>
            <AmericanoListCard
              tournament={{ ...row, id: 'ny', created_at: '', updated_at: '' } as AmericanoTournament}
              courtName={row.court_name || 'Bane ikke valgt'}
              participants={[{ user_id: userId, display_name: displayName, avatar }]}
              status="registration"
            />
          </Forhaandsvisning>
          <RetListe
            rows={[
              { label: 'Navn', value: row.name, onEdit: () => trin.edit(WHAT) },
              { label: 'Hvornår', value: when, onEdit: () => trin.edit(WHEN) },
              { label: 'Spillere', value: `${form.players} spillere · ${courtsText}`, onEdit: () => trin.edit(PLAYERS) },
              { label: 'Kampe', value: `${plan.selectedRounds} runder til ${form.points} point`, onEdit: () => trin.edit(PLAYERS) },
              { label: 'Hvor', value: row.court_name || 'Findes senere', onEdit: () => trin.edit(WHERE) },
              { label: 'Hvem', value: `${levelText}${row.enforce_level_interval ? ', kun dem' : ''}`, onEdit: () => trin.edit(WHERE) },
              { label: 'Pris', value: priceWithPayment(form.price, form.payment), onEdit: () => trin.edit(WHERE) },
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
