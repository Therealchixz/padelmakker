import { useState } from 'react'
import { AppModal } from '../../components/AppModal'
import { SpillerFelt, SpillerRaekke } from '../../components/opret/SpillerFelt'
import type { NewPlayer } from '../../lib/americanoPlayers.js'
import '../../styles/opret-trin.css'

type Props = {
  userId: string
  slots: number
  players: (NewPlayer & { id: string; removable: boolean })[]
  busy: boolean
  /** Svarer true, når spilleren er sat på. */
  onAdd: (player: NewPlayer) => Promise<boolean>
  onRemove: (participantId: string) => void
  onClose: () => void
}

/** Opretteren sætter flere spillere på en turnering: samme felt som på "Hvem er med?" i oprettelsen. */
export function AddPlayersModal({ userId, slots, players, busy, onAdd, onRemove, onClose }: Props) {
  const [text, setText] = useState('')
  return (
    <AppModal open onClose={onClose} title="Hvem er med?" maxWidth="440px">
      <div className="pm-vindue pm-hvem">
        <SpillerFelt
          userId={userId}
          players={players}
          text={text}
          onText={setText}
          busy={busy}
          onAdd={(player) => {
            // Lykkes det ikke, står navnet der stadig.
            void onAdd(player).then((ok) => { if (!ok) setText((now) => now || player.name) })
          }}
        />
        <p className="pm-hvem-count" aria-live="polite">{players.length} af {slots} spillere</p>
        <ul className="pm-hvem-list">
          {players.map((p) => (
            <SpillerRaekke key={p.id} player={p} onRemove={p.removable && !busy ? () => onRemove(p.id) : undefined} />
          ))}
        </ul>
        <div className="pm-vindue-actions">
          <button type="button" className="pm-knap" onClick={onClose}>Færdig</button>
        </div>
      </div>
    </AppModal>
  )
}
