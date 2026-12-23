import { ChatInputBar } from './ChatInputBar';
import { ChatMessageList } from './ChatMessageList';

/**
 * Chatten på en kamp eller turnering. Den bruger de samme bobler og det samme skrivefelt som
 * Beskeder og holdchatten i en liga, så alle chats i appen ser ens ud og virker ens (ejeren
 * 22. dec. 2026: "ting i appen som skal gøres universelt").
 *
 * @param {{
 *   chatKey: string,
 *   userId: string,
 *   messages: object[],
 *   loading?: boolean,
 *   failed?: boolean,
 *   onRetry?: (() => void) | null,
 *   draft: string,
 *   onDraftChange: (next: string) => void,
 *   onSend: () => void,
 *   sending?: boolean,
 *   canWrite?: boolean,
 *   readOnlyNote?: string,
 * }} props
 */
export function EventChat({
  chatKey,
  userId,
  messages,
  loading = false,
  failed = false,
  onRetry = null,
  draft,
  onDraftChange,
  onSend,
  sending = false,
  canWrite = true,
  readOnlyNote = 'Kun tilmeldte kan skrive her.',
}) {
  return (
    <div className="pm-event-chat">
      {failed && messages.length === 0 ? (
        <div className="pm-event-chat-failed" role="alert">
          <p>Kunne ikke hente beskederne.</p>
          {onRetry ? <button type="button" onClick={onRetry}>Prøv igen</button> : null}
        </div>
      ) : (
        <ChatMessageList
          key={chatKey}
          userId={userId}
          messages={messages}
          loading={loading}
          emptyText={canWrite ? 'Ingen beskeder endnu. Skriv den første til de andre spillere.' : 'Ingen beskeder endnu.'}
          groupMode
          showSenderNames
        />
      )}
      {canWrite ? (
        <ChatInputBar
          value={draft}
          onChange={onDraftChange}
          onSend={onSend}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (!sending && draft.trim()) onSend();
            }
          }}
          placeholder="Skriv til de andre…"
          sending={sending}
        />
      ) : (
        <p className="pm-event-chat-note">{readOnlyNote}</p>
      )}
    </div>
  );
}
