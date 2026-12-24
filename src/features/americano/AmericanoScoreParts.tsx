/**
 * Stilling, kampliste og "Indtast resultat" for Americano/Mexicano. Bygget som ligasiden
 * (liga-detalje.css), så stilling og resultater ser ens ud overalt (ejeren 23. dec. 2026).
 */
import { useState, type ReactNode } from 'react'
import '../../styles/kampdetalje.css'
import '../../styles/liga-detalje.css'
import '../../styles/score-h.css'
import '../../styles/americano-resultater.css'
import { AppModal } from '../../components/AppModal'
import { AvatarCircle } from '../../components/AvatarCircle'
import { americanoMatchScore, americanoRounds, otherTeamPoints } from '../../lib/americanoStandings.js'
import { firstNameOrDeleted } from '../../lib/deletedPlayer.js'
import type { AmericanoMatchRow } from './types'

/** En deltager med det navn og billede, vi viser. */
export type AmericanoPerson = {
  id: string
  user_id: string
  display_name: string
  avatar?: string | null
}

export type AmericanoStandingRow = {
  id: string
  userId: string
  name: string
  points: number
  played: number
  lastRound: number | null
  rank: number
}

const firstName = (name: string) => firstNameOrDeleted(name)

/** "Dig og Jonas Kvist" (én selv først). */
export function pairLabel(
  ids: [string, string],
  people: Map<string, AmericanoPerson>,
  myId: string | null,
  { firstNames = false } = {},
): string {
  const ordered = ids[1] === myId ? [ids[1], ids[0]] : ids
  return ordered
    .map((id) => {
      if (id === myId) return 'Dig'
      const name = people.get(id)?.display_name || '?'
      return firstNames ? firstName(name) : name
    })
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
 * er "Kampe", mens der spilles, og "ELO", når turneringen er slut.
 */
export function AmericanoStandings({
  rows,
  people,
  myId,
  column,
  cell,
  note,
  onPlayer,
}: {
  rows: AmericanoStandingRow[]
  people: Map<string, AmericanoPerson>
  myId: string | null
  column: string
  cell: (row: AmericanoStandingRow) => ReactNode
  note?: (row: AmericanoStandingRow) => string
  onPlayer: (userId: string, name: string) => void
}) {
  const started = rows.some((row) => row.played > 0)
  return (
    <div className="pm-ld-table pm-ar-table">
      <div className="pm-ld-table-head">
        <span className="pm-sr-only">Plads</span>
        <span>Spiller</span>
        <span>{column}</span>
        <span>Point</span>
      </div>
      {rows.map((row) => {
        const mine = row.id === myId
        const small = [mine ? 'Dig' : '', note?.(row) ?? ''].filter(Boolean).join(' · ')
        const content = (
          <>
            <span className="pm-ld-rank">{started ? row.rank : '–'}</span>
            <span className="pm-ld-table-name pm-ar-who">
              <span className="pm-ld-avs" aria-hidden>
                <AvatarCircle avatar={people.get(row.id)?.avatar} name={row.name} size={32} emojiSize="14px" />
              </span>
              <span>
                <b>{row.name}</b>
                {small ? <small className={mine ? '' : 'pm-ar-quiet'}>{small}</small> : null}
              </span>
            </span>
            <span>{cell(row)}</span>
            <b className="pm-ld-points">{row.points}</b>
          </>
        )
        // En slettet spiller har ingen statistik at åbne.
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

/** Kampene, runde for runde, i ét kort. `onEdit` giver en knap på hver kamp (opretteren). */
export function AmericanoMatchList({
  matches,
  people,
  myId,
  pointsPerMatch,
  currentRound = null,
  multiCourt,
  highlight = true,
  showRounds = true,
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
              // En runde, man ikke er nået til, har ikke noget at skrive ind endnu.
              if (!onEdit || (!has && currentRound != null && round > currentRound)) return lines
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
              <AvatarCircle key={id} avatar={people.get(id)?.avatar} name={people.get(id)?.display_name || ''} size={44} emojiSize="18px" />
            ))}
          </span>
        </span>
        <b>{pairLabel(teams[index], people, myId, { firstNames: true })}</b>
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
 * Indtast eller ret en kamps point. Man skriver det ene holds point, og det andet holds
 * regnes ud med det samme, fordi de to altid giver kampens point tilsammen.
 */
export function AmericanoScoreModal({
  match,
  people,
  myId,
  pointsPerMatch,
  multiCourt,
  busy,
  onSave,
  onClose,
}: {
  match: AmericanoMatchRow
  people: Map<string, AmericanoPerson>
  myId: string | null
  pointsPerMatch: number
  multiCourt: boolean
  busy: boolean
  onSave: (a: number, b: number) => void
  onClose: () => void
}) {
  const saved = americanoMatchScore(match, pointsPerMatch)
  const [points, setPoints] = useState<[string, string]>(saved ? [String(saved[0]), String(saved[1])] : ['', ''])
  const [error, setError] = useState('')
  const teams = matchTeams(match)
  const order = teams[1].includes(myId ?? '') ? [1, 0] : [0, 1]
  const ready = points[0] !== '' && points[1] !== ''

  const type = (side: number, raw: string) => {
    const text = raw.replace(/\D/g, '').slice(0, 2)
    const other = otherTeamPoints(text, pointsPerMatch)
    const next: [string, string] = ['', '']
    next[side] = text
    next[1 - side] = other == null ? '' : String(other)
    setPoints(next)
    setError(text !== '' && other == null ? `Der er kun ${pointsPerMatch} point i en kamp.` : '')
  }

  const save = () => {
    if (!ready) {
      setError((prev) => prev || 'Skriv det ene holds point først.')
      return
    }
    onSave(Number(points[0]), Number(points[1]))
  }

  const place = [`Runde ${match.round_number}`, multiCourt ? `Bane ${match.court_index + 1}` : ''].filter(Boolean).join(' · ')
  const title = saved ? 'Ret resultat' : 'Indtast resultat'

  return (
    <AppModal open onClose={busy ? undefined : onClose} title={title} showClose={!busy} maxWidth={440}>
      <form
        className="pm-vindue pm-score"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
      >
        <p className="pm-vindue-lead">
          {place}. Der spilles om {pointsPerMatch} point. Skriv det ene holds point, så regner vi det andet ud.
        </p>
        <div className="pm-score-set pm-ar-score">
          {order.map((side) => {
            const won = ready && Number(points[side]) > Number(points[1 - side])
            const label = pairLabel(teams[side], people, myId)
            return (
              <label key={side} className={`pm-score-row${won ? ' pm-score-row--won' : ''}`}>
                <span className="pm-score-team pm-ar-score-team">{label}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  enterKeyHint="done"
                  aria-label={`Point til ${label}`}
                  value={points[side]}
                  onChange={(event) => type(side, event.target.value)}
                  onFocus={(event) => event.target.select()}
                />
              </label>
            )
          })}
        </div>
        {error ? <p className="pm-score-msg pm-score-msg--error" role="alert">{error}</p> : null}
        <div className="pm-score-actions pm-ar-score-actions">
          <button type="button" className="pm-score-cancel" onClick={onClose} disabled={busy}>Annuller</button>
          <button type="submit" className="pm-score-send" aria-disabled={!ready} disabled={busy}>{busy ? 'Gemmer…' : 'Gem'}</button>
        </div>
      </form>
    </AppModal>
  )
}
