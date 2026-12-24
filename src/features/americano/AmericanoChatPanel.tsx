/**
 * Boksen nederst på en Americano/Mexicano for tilmeldte og opretteren: chat, "Du er tilmeldt",
 * del, kalender og afmeld. Det samme kort og den samme chat som på en 2v2-kamp
 * (MatchDetailActionCard og EventChat); her hentes kun turneringens egne beskeder.
 */
import { useCallback, useEffect, useState } from 'react'
import { EventChat } from '../../components/chat/EventChat'
import { MatchDetailActionCard } from '../../components/kampe/MatchDetailActionCard'
import {
  fetchAmericanoMessages,
  notifyAmericanoChat,
  sendAmericanoMessage,
  subscribeToAmericanoMessages,
} from '../../lib/americanoChatUtils'
import { markChatNoticesRead } from '../../lib/chatNotices'

type ChatMessage = {
  id: string
  sender_id: string
  sender_name: string | null
  sender_avatar?: string | null
  content: string
  created_at: string
}

type Props = {
  tournamentId: string
  userId: string
  userName: string
  userAvatar?: string | null
  /** Alle andre, der skal have besked (tilmeldte + opretter). */
  recipientIds: string[]
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void
  /** "Du er tilmeldt" med del og kalender vises, til turneringen går i gang. */
  joined: boolean
  /** Udelades, når "Del turneringen" allerede er sidens hovedknap. */
  onShare?: (() => void) | null
  onAddToCalendar: () => void
  /** Udelades for opretteren, som i stedet kan slette turneringen. */
  onLeave?: (() => void) | null
  leaveBusy?: boolean
}

export function AmericanoChatPanel({
  tournamentId, userId, userName, userAvatar, recipientIds, showToast,
  joined, onShare = null, onAddToCalendar, onLeave = null, leaveBusy = false,
}: Props) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)

  const addMessage = useCallback((msg: ChatMessage | null) => {
    if (!msg?.id) return
    setMessages((prev) => (prev.some((m) => String(m.id) === String(msg.id)) ? prev : [...prev, msg].slice(-200)))
  }, [])

  // Antal beskeder vises på knappen, også før chatten åbnes.
  useEffect(() => {
    let alive = true
    setLoading(true)
    setFailed(false)
    fetchAmericanoMessages(tournamentId)
      .then((rows) => { if (alive) setMessages(rows as ChatMessage[]) })
      .catch(() => { if (alive) setFailed(true) })
      .finally(() => { if (alive) setLoading(false) })
    const unsubscribe = subscribeToAmericanoMessages(tournamentId, (row: unknown) => addMessage(row as ChatMessage | null))
    return () => {
      alive = false
      unsubscribe()
    }
  }, [tournamentId, addMessage, retry])

  // Chatten er åben, så beskederne om den er læst. Notifikationen kommer lidt efter selve beskeden.
  useEffect(() => {
    if (!open) return undefined
    const read = () => void markChatNoticesRead(userId, { entityType: 'americano', entityId: tournamentId })
    read()
    const timer = setTimeout(read, 1500)
    return () => clearTimeout(timer)
  }, [open, messages.length, tournamentId, userId])

  const submit = async () => {
    const content = draft.trim()
    if (!content || sending) return
    setSending(true)
    setDraft('')
    try {
      const created = await sendAmericanoMessage({
        tournamentId,
        senderId: userId,
        senderName: userName,
        senderAvatar: userAvatar || null,
        content,
      })
      addMessage(created as ChatMessage | null)
      void notifyAmericanoChat({
        tournamentId,
        recipientIds: recipientIds.filter((id) => String(id) !== String(userId)),
        senderName: userName,
        content,
      }).then((err) => {
        if (err) console.warn('americano chat notify:', (err as { message?: string })?.message || err)
      })
    } catch (e: unknown) {
      console.warn('americano chat send:', e)
      // Teksten kommer tilbage i feltet, så den ikke er tabt.
      setDraft((now) => now || content)
      showToast?.('Beskeden blev ikke sendt. Prøv igen.', 'error')
    } finally {
      setSending(false)
    }
  }

  return (
    <MatchDetailActionCard
      canUseMatchChat
      chatOpen={open}
      onToggleChat={() => setOpen((v) => !v)}
      totalChatCount={messages.length}
      chatPanel={open ? (
        <EventChat
          chatKey={tournamentId}
          userId={userId}
          messages={messages}
          loading={loading}
          failed={failed}
          onRetry={() => setRetry((n) => n + 1)}
          draft={draft}
          onDraftChange={setDraft}
          onSend={() => { void submit() }}
          sending={sending}
        />
      ) : null}
      joined={joined}
      shareLabel="Del turnering"
      showShare={Boolean(onShare)}
      onShare={onShare}
      onAddToCalendar={onAddToCalendar}
      showLeave={Boolean(onLeave)}
      onLeave={onLeave}
      leaveBusy={leaveBusy}
    />
  )
}
