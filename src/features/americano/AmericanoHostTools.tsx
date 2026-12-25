/**
 * Når det ikke går som planlagt: tiden er gået, en spiller må stoppe, eller turneringen blev
 * startet for tidligt. Kun for den, der har oprettet turneringen (ejeren 24. dec. 2026). Vedkommende
 * kan også vælge, at turneringen slet ikke skal tælle (ejeren 26. dec. 2026).
 */
import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useConfirm } from '../../lib/ConfirmDialogProvider'
import { AppModal } from '../../components/AppModal'
import { AvatarCircle } from '../../components/AvatarCircle'
import { closeAmericano, endEarlyQuestion, stopAmericanoPlayer, undoAmericanoStart } from '../../lib/americanoRun.js'
import { currentAmericanoRound, isAmericanoMatchDone } from '../../lib/americanoStandings.js'
import { isGuestPlayer } from '../../lib/matchGuests.js'
import { SectionHead, isOnCourt, type AmericanoPerson } from './AmericanoScoreParts'
import type { AmericanoMatchRow, AmericanoTournament } from './types'

type Props = {
  tournament: AmericanoTournament
  people: AmericanoPerson[]
  matches: AmericanoMatchRow[]
  total: number
  allPlayed: boolean
  myId: string | null
  busy: boolean
  setBusy: (busy: boolean) => void
  onEndEarly: (question: string) => void
  onChanged: (now?: Partial<AmericanoTournament>) => void
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void
}

export function AmericanoHostTools({ tournament, people, matches, total, allPlayed, myId, busy, setBusy, onEndEarly, onChanged, showToast }: Props) {
  const ask = useConfirm()
  const [picking, setPicking] = useState(false)
  const active = people.filter((p) => !p.stopped)
  const hasResult = matches.some((m) => m.team_a_score != null || m.team_b_score != null)
  const round = currentAmericanoRound(matches)
  const canStop = round != null && active.length > 4

  const run = async (action: () => Promise<string>, now?: Partial<AmericanoTournament>) => {
    setBusy(true)
    try {
      showToast(await action(), 'success')
      onChanged(now)
    } catch (e: unknown) {
      showToast((e as Error).message, 'error')
      onChanged()
    } finally {
      setBusy(false)
    }
  }

  const undo = async () => {
    const ok = await ask({
      message: 'Fortryd starten? Kampene bliver slettet, og I kan sætte flere på eller fjerne nogen, før I starter igen.',
      confirmLabel: 'Fortryd start',
      cancelLabel: 'Nej, spil videre',
    })
    if (ok) await run(async () => { await undoAmericanoStart(supabase, tournament.id); return 'Starten er fortrudt.' }, { status: 'registration' })
  }

  const close = async () => {
    const ok = await ask({
      title: 'Luk turneringen uden resultat?',
      description: 'Fx hvis en blev skadet, eller det begyndte at regne. Den tæller ikke med nogen steder, og de andre får besked. Den kan ikke åbnes igen.',
      confirmLabel: 'Ja, luk turneringen',
      cancelLabel: 'Fortryd',
      danger: true,
    })
    if (ok) await run(async () => { await closeAmericano(supabase, tournament.id); return 'Turneringen er lukket.' }, { status: 'cancelled' })
  }

  const stop = async (person: AmericanoPerson) => {
    setPicking(false)
    const name = person.id === myId ? 'Du' : person.display_name
    const now = matches.filter((m) => m.round_number === round)
    const court = now.find((m) => isOnCourt(m, person.id) && !isAmericanoMatchDone(m))
    const someoneSits = active.some((p) => p.id !== person.id && !now.some((m) => isOnCourt(m, p.id)))
    const ok = await ask({
      message: [
        `Skal ${person.id === myId ? 'du' : person.display_name} stoppe? Resten af runderne bliver lagt om til jer, der er tilbage.`,
        court ? (someoneSits ? 'En, der sidder over, hopper ind i kampen nu.' : 'Kampen, der spilles nu, falder væk.') : '',
        'Det kan ikke fortrydes.',
      ].filter(Boolean).join(' '),
      confirmLabel: 'Ja, læg om',
      danger: true,
    })
    if (!ok) return
    await run(async () => {
      const { substitute } = await stopAmericanoPlayer(supabase, tournament, person.id)
      const sub = people.find((p) => p.id === substitute)
      if (!sub) return `${name} er stoppet, og runderne er lagt om.`
      return `${name} er stoppet. ${sub.id === myId ? 'Du' : sub.display_name} hopper ind i kampen.`
    })
  }

  return (
    <>
      <SectionHead title="Går det ikke som planlagt?" />
      <div className="pm-ar-tools">
        {allPlayed || matches.length === 0 ? null : hasResult ? (
          <button type="button" className="pm-kd-btn-ghost" disabled={busy} onClick={() => onEndEarly(endEarlyQuestion({ matches, people, total }))}>
            Tiden er gået: slut nu
          </button>
        ) : (
          <button type="button" className="pm-kd-btn-ghost" disabled={busy} onClick={() => void undo()}>
            Fortryd start
          </button>
        )}
        {canStop ? (
          <button type="button" className="pm-kd-btn-ghost" disabled={busy} onClick={() => setPicking(true)}>
            En spiller må stoppe
          </button>
        ) : null}
        <button type="button" className="pm-knap pm-knap--tekst pm-ar-luk" disabled={busy} onClick={() => void close()}>
          Luk turneringen uden resultat
        </button>
      </div>
      {picking ? (
        <AppModal open onClose={() => setPicking(false)} title="Hvem stopper?" showClose maxWidth={440}>
          <div className="pm-vindue"><ul className="pm-ar-pick">
            {active.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => void stop(p)}>
                  <span className="pm-ld-avs" aria-hidden>
                    <AvatarCircle avatar={p.avatar} name={p.display_name} size={36} emojiSize="16px" guest={isGuestPlayer(p)} />
                  </span>
                  <b>{p.id === myId ? 'Dig' : p.display_name}</b>
                  <ChevronRight size={18} aria-hidden />
                </button>
              </li>
            ))}
          </ul></div>
        </AppModal>
      ) : null}
    </>
  )
}
