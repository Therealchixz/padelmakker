/**
 * Stilling, kampliste og "Indtast resultat" for Americano/Mexicano. Bygget som ligasiden
 * (liga-detalje.css), så stilling og resultater ser ens ud overalt (ejeren 23. dec. 2026).
 */
import { useMemo, useState, type ReactNode } from 'react'
import '../../styles/kampdetalje.css'
import '../../styles/liga-detalje.css'
import '../../styles/score-h.css'
import '../../styles/americano-resultater.css'
import { AppModal } from '../../components/AppModal'
import { AvatarCircle } from '../../components/AvatarCircle'
import { ScoreRow } from '../../components/ScoreRow'
import { useConfirm } from '../../lib/ConfirmDialogProvider'
import { shortNames } from '../../lib/americanoPlayers.js'
import { americanoMatchScore, americanoRounds, pointsPerGameText } from '../../lib/americanoStandings.js'
import { isGuestPlayer } from '../../lib/matchGuests.js'
import type { AmericanoMatchRow } from './types'

/** En deltager med det navn og billede, vi viser. */
export type AmericanoPerson = {
  id: string
  user_id: string
  display_name: string
  avatar?: string | null
  /** En ven uden appen. */
  is_guest?: boolean | null
  /** Måtte stoppe undervejs. */
  stopped?: boolean | null
}

export type AmericanoStandingRow = {
  id: string
  userId: string
  name: string
  points: number
  played: number
  lastRound: number | null
  rank: number
  stopped: boolean
}

/** "Dig og Jonas Kvist" (én selv først). `short` er de korte navne fra shortNames. */
export function pairLabel(
  ids: [string, string],
  people: Map<string, AmericanoPerson>,
  myId: string | null,
  short?: Map<string, string>,
): string {
  const ordered = ids[1] === myId ? [ids[1], ids[0]] : ids
  return ordered
    .map((id) => (id === myId ? 'Dig' : short?.get(id) || people.get(id)?.display_name || '?'))
    .join(' og ')
}

export function matchTeams(m: AmericanoMatchRow): [[string, string], [string, string]] {
  return [[m.team_a_p1, m.team_a_p2], [m.team_b_p1, m.team_b_p2]]
}

export const isOnCourt = (m: AmericanoMatchRow, partId: string | null) =>
  partId != null && matchTeams(m).flat().includes(partId)

export function SectionHead({ title, children = null }: { title: string; children?: ReactNode }) {
  return (
    <div className="pm-kd-section-h">
      <h3>{title}</h3>
      {children}
    </div>
  )
}

/**
 * Stillingen. Man trykker på en spiller for at se tallene for spilleren. Kolonnen før point
 * er "Kampe", mens der spilles, og "ELO", når turneringen er slut. `perGame`: har alle ikke spillet
 * lige mange kampe, er det snittet pr. kamp, der afgør den, og så er det snittet, man ser.
 */
export function AmericanoStandings({
  rows,
  people,
  myId,
  column,
  cell,
  note,
  perGame = false,
  onPlayer,
}: {
  rows: AmericanoStandingRow[]
  people: Map<string, AmericanoPerson>
  myId: string | null
  column: string
  cell: (row: AmericanoStandingRow) => ReactNode
  note?: (row: AmericanoStandingRow) => string
  perGame?: boolean
  onPlayer: (userId: string, name: string) => void
}) {
  const started = rows.some((row) => row.played > 0)
  return (
    <div className="pm-ld-table pm-ar-table">
      <div className="pm-ld-table-head">
        <span className="pm-sr-only">Plads</span>
        <span>Spiller</span>
        <span>{column}</span>
        <span>{perGame ? 'Snit' : 'Point'}</span>
      </div>
      {rows.map((row) => {
        const mine = row.id === myId
        const guest = isGuestPlayer(people.get(row.id))
        const small = [
          mine ? 'Dig' : '',
          row.stopped ? 'Stoppede' : '',
          perGame ? `${row.points} point` : guest ? 'Uden appen' : note?.(row) ?? '',
        ].filter(Boolean).join(' · ')
        const content = (
          <>
            <span className="pm-ld-rank">{started && !row.stopped ? row.rank : '–'}</span>
            <span className="pm-ld-table-name pm-ar-who">
              <span className="pm-ld-avs" aria-hidden>
                <AvatarCircle avatar={people.get(row.id)?.avatar} name={row.name} size={32} emojiSize="14px" guest={guest} />
              </span>
              <span>
                <b>{row.name}</b>
                {small ? <small className={mine ? '' : 'pm-ar-quiet'}>{small}</small> : null}
              </span>
            </span>
            <span>{cell(row)}</span>
            <b className="pm-ld-points">{perGame ? pointsPerGameText(row) : row.points}</b>
          </>
        )
        // En slettet spiller og en ven uden appen har ingen statistik at åbne.
        if (!row.userId) return <div key={row.id} className="pm-ld-table-row is-static">{content}</div>
        return (
          <button
            key={row.id}
            type="button"
            className={`pm-ld-table-row${mine ? ' pm-ld-table-row--mine' : ''}`}
            onClick={() => onPlayer(row.userId, row.name)}
          >
            {content}
          </button>
        )
      })}
    </div>
  )
}

/** En kamp som på en resultattavle: holdene under hinanden, vinderen med fed. */
function MatchLines({
  match,
  people,
  myId,
  pointsPerMatch,
  highlight,
  court,
}: {
  match: AmericanoMatchRow
  people: Map<string, AmericanoPerson>
  myId: string | null
  pointsPerMatch: number
  highlight: boolean
  court: string
}) {
  const score = americanoMatchScore(match, pointsPerMatch)
  return (
    <div className={`pm-ld-match${highlight && isOnCourt(match, myId) ? ' pm-ld-match--mine' : ''}`}>
      {court ? <p className="pm-ld-match-note pm-ar-court">{court}</p> : null}
      {matchTeams(match).map((team, side) => {
        const won = score != null && score[side] > score[1 - side]
        return (
          <div key={side} className={`pm-ld-match-line${won ? ' pm-ld-match-line--won' : ''}`}>
            <span>{pairLabel(team, people, myId)}</span>
            {score ? <i className={won ? 'is-won' : ''}>{score[side]}</i> : null}
          </div>
        )
      })}
    </div>
  )
}

/** Kampene, runde for runde, i ét kort. De kampe, man må skrive ind (`canEdit`), får en knap. */
export function AmericanoMatchList({
  matches,
  people,
  myId,
  pointsPerMatch,
  currentRound = null,
  multiCourt,
  highlight = true,
  showRounds = true,
  canEdit,
  onEdit,
}: {
  matches: AmericanoMatchRow[]
  people: Map<string, AmericanoPerson>
  myId: string | null
  pointsPerMatch: number
  currentRound?: number | null
  multiCourt: boolean
  highlight?: boolean
  showRounds?: boolean
  canEdit?: (match: AmericanoMatchRow) => boolean
  onEdit?: (match: AmericanoMatchRow) => void
}) {
  const rounds = americanoRounds(matches) as { round: number; matches: AmericanoMatchRow[] }[]
  return (
    <div className="pm-kd-card pm-ld-list">
      {rounds.map(({ round, matches: list }) => {
        const courtOf = (m: AmericanoMatchRow) => (multiCourt ? `Bane ${m.court_index + 1}` : '')
        const courtInHead = showRounds && list.length === 1
        return (
          <div key={round}>
            {showRounds ? (
              <h4 className="pm-ld-list-head pm-ar-round">
                {[`Runde ${round}`, courtInHead ? courtOf(list[0]) : ''].filter(Boolean).join(' · ')}
                {round === currentRound ? <span className="pm-kd-tag pm-kd-tag--amber">Spilles nu</span> : null}
              </h4>
            ) : null}
            {list.map((m) => {
              const lines = (
                <MatchLines
                  key={m.id}
                  match={m}
                  people={people}
                  myId={myId}
                  pointsPerMatch={pointsPerMatch}
                  highlight={highlight}
                  court={courtInHead ? '' : courtOf(m)}
                />
              )
              const has = americanoMatchScore(m, pointsPerMatch) != null
              if (!onEdit || !canEdit?.(m)) return lines
              const [a, b] = matchTeams(m).map((t) => pairLabel(t, people, myId))
              return (
                <div key={m.id} className="pm-ld-edit-row">
                  {lines}
                  <button
                    type="button"
                    className="pm-ld-edit-btn"
                    aria-label={`${has ? 'Ret' : 'Indtast'} resultat for ${a} mod ${b}`}
                    onClick={() => onEdit(m)}
                  >
                    {has ? 'Ret' : 'Indtast'}
                  </button>
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

/** Din kamp i runden: holdene over for hinanden, som på 2v2 og i ligaen. */
export function AmericanoMyMatch({
  match,
  people,
  myId,
  pointsPerMatch,
}: {
  match: AmericanoMatchRow
  people: Map<string, AmericanoPerson>
  myId: string | null
  pointsPerMatch: number
}) {
  const short = useMemo(() => shortNames([...people.values()]), [people])
  const teams = matchTeams(match)
  const score = americanoMatchScore(match, pointsPerMatch)
  const order = teams[1].includes(myId ?? '') ? [1, 0] : [0, 1]
  const side = (index: number) => {
    const won = score != null && score[index] > score[1 - index]
    const ids = teams[index][1] === myId ? [teams[index][1], teams[index][0]] : teams[index]
    return (
      <div key={index} className="pm-kd-vs-score pm-ld-vs-side pm-ar-vs-side">
        <span className="pm-kd-avstack">
          <span className="pm-ld-avs" aria-hidden>
            {ids.map((id) => (
              <AvatarCircle key={id} avatar={people.get(id)?.avatar} name={people.get(id)?.display_name || ''} size={44} emojiSize="18px" guest={isGuestPlayer(people.get(id))} />
            ))}
          </span>
        </span>
        <b>{pairLabel(teams[index], people, myId, short)}</b>
        {won ? <span className="pm-kd-tag pm-kd-tag--green pm-kd-winner-tag">Vandt</span> : null}
      </div>
    )
  }
  return (
    <div className="pm-kd-card pm-ld-match-card">
      <div className="pm-kd-vs-row">
        {side(order[0])}
        <div className="pm-kd-set-score">
          {score ? (
            <div className="pm-kd-set-score-big">
              {score[order[0]]}<span className="pm-kd-set-score-sep"> – </span>{score[order[1]]}
            </div>
          ) : (
            <div className="pm-ld-vs">mod</div>
          )}
        </div>
        {side(order[1])}
      </div>
    </div>
  )
}

/**
 * Indtast eller ret en kamps point (ejeren 26. dec. 2026: 25 tal-knapper "fylder meget"). Samme
 * plus og minus som et sæt i 2v2, og de to hold hænger sammen, fordi de altid giver kampens point
 * tilsammen: skriver man det ene, udfylder appen det andet. Man starter på midten og rykker derfra
 * med plus og minus (holder man knappen nede, løber tallet), eller man taster tallet.
 */
export function AmericanoScoreModal({
  match,
  people,
  myId,
  pointsPerMatch,
  multiCourt,
  busy,
  problem = '',
  onSave,
  onClose,
}: {
  match: AmericanoMatchRow
  people: Map<string, AmericanoPerson>
  myId: string | null
  pointsPerMatch: number
  multiCourt: boolean
  busy: boolean
  /** Det blev ikke gemt. Vinduet og tallene bliver stående, så man bare kan trykke igen. */
  problem?: string
  onSave: (a: number, b: number) => void
  onClose: () => void
}) {
  const ask = useConfirm()
  const saved = americanoMatchScore(match, pointsPerMatch) as [number, number] | null
  const [points, setPoints] = useState<[number, number]>(saved ?? [pointsPerMatch / 2, pointsPerMatch / 2])
  const [touched, setTouched] = useState(false)
  const short = useMemo(() => shortNames([...people.values()]), [people])
  const teams = matchTeams(match)
  const order = teams[1].includes(myId ?? '') ? [1, 0] : [0, 1]
  const shown = `${points[order[0]]}–${points[order[1]]}`

  /** Holdets nye tal. Det andet hold får resten. */
  const change = (index: number, next: (old: number) => number) => {
    setTouched(true)
    setPoints((old) => {
      const mine = Math.max(0, Math.min(pointsPerMatch, next(old[index])))
      return index === 0 ? [mine, pointsPerMatch - mine] : [pointsPerMatch - mine, mine]
    })
  }

  const save = async () => {
    // Tallene står på midten fra start. Har man ikke rørt dem, var det måske bare et tryk for hurtigt.
    if (!saved && !touched && !(await ask({
      title: `Endte kampen ${shown}?`,
      confirmLabel: `Ja, gem ${shown}`,
      cancelLabel: 'Nej, ret tallene',
    }))) return
    onSave(points[0], points[1])
  }

  const requestClose = async () => {
    const unsaved = touched && (saved == null || points[0] !== saved[0])
    if (unsaved && !(await ask({
      title: 'Resultatet er ikke gemt',
      description: 'Lukker du nu, skal pointene skrives igen.',
      confirmLabel: 'Luk alligevel',
      cancelLabel: 'Bliv her',
    }))) return
    onClose()
  }

  return (
    <AppModal
      open
      onClose={busy ? undefined : () => void requestClose()}
      title={saved ? 'Ret resultat' : 'Indtast resultat'}
      showClose={!busy}
      maxWidth={440}
    >
      <div className="pm-vindue pm-score">
        <section className={`pm-score-set pm-ar-score${saved || touched ? '' : ' is-new'}`} aria-label={`Runde ${match.round_number}`}>
          <header className="pm-score-set-head">
            <h3>Runde {match.round_number}</h3>
            {multiCourt ? <span>Bane {match.court_index + 1}</span> : null}
          </header>
          {order.map((index) => (
            <ScoreRow
              key={index}
              team={pairLabel(teams[index], people, myId, short)}
              value={points[index]}
              max={pointsPerMatch}
              won={points[index] > points[1 - index]}
              disabled={busy}
              hold
              onStep={(dir) => change(index, (old) => old + dir)}
              onType={(value) => change(index, () => value)}
            />
          ))}
          {problem && !busy ? <p className="pm-score-msg pm-score-msg--error" role="alert">{problem}</p> : null}
          <button type="button" className="pm-knap pm-knap--lime pm-ar-gem" disabled={busy} onClick={() => void save()}>
            {busy ? 'Gemmer…' : `Gem ${shown}`}
          </button>
        </section>
      </div>
    </AppModal>
  )
}
