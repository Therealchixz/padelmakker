import { useEffect, useState } from 'react';
import { EventChat } from '../components/chat/EventChat';
import {
  fetchLeagueTeamMessages,
  sendLeagueTeamMessage,
  subscribeToLeagueTeamMessages,
  setLeagueTeamMessageReaction,
} from '../lib/leagueTeamChatUtils';
import { markLeagueChatNoticesRead } from '../lib/leagueNotices';
import { broadcastTeamTyping, subscribeTeamTyping } from '../lib/dmTypingUtils';

/** Chatten med et hold i en liga. Alle hold i ligaen kan skrive her og aftale deres kampe. */
export function LigaTeamChatPanel({
  teamId,
  leagueId,
  mine = false,
  userId,
  userName = 'Spiller',
  userAvatar = null,
  canWrite = false,
  showToast,
}) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [otherTyping, setOtherTyping] = useState(false);

  useEffect(() => {
    if (!teamId) {
      setMessages([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setFailed(false);

    fetchLeagueTeamMessages(teamId)
      .then((rows) => {
        if (!cancelled) setMessages(rows);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    const unsubscribe = subscribeToLeagueTeamMessages(
      teamId,
      (row) => {
        if (!row?.id) return;
        setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]));
      },
      (row) => {
        if (!row?.id) return;
        setMessages((prev) => prev.map((m) => (m.id === row.id ? { ...m, ...row } : m)));
      }
    );

    const typingUnsub = userId
      ? subscribeTeamTyping(teamId, userId, () => {
          setOtherTyping(true);
          window.setTimeout(() => setOtherTyping(false), 2800);
        })
      : () => {};

    return () => {
      cancelled = true;
      unsubscribe();
      typingUnsub();
      setOtherTyping(false);
    };
  }, [teamId, userId, attempt]);

  useEffect(() => {
    void markLeagueChatNoticesRead(userId, leagueId);
  }, [userId, leagueId]);

  const handleDraftChange = (next) => {
    setDraft(next);
    if (teamId && userId) broadcastTeamTyping(teamId, userId);
  };

  const handleSend = async () => {
    const text = draft.trim();
    if (!text || !canWrite || sending || !teamId || !userId) return;
    setSending(true);
    setDraft('');
    try {
      const msg = await sendLeagueTeamMessage({
        teamId,
        leagueId,
        senderId: userId,
        senderName: userName,
        senderAvatar: userAvatar,
        content: text,
      });
      if (msg) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
    } catch {
      setDraft(text);
      showToast?.('Kunne ikke sende beskeden.');
    } finally {
      setSending(false);
    }
  };

  const handleReact = async (message, emoji) => {
    const nextReaction = message.reaction === emoji ? '' : emoji;
    try {
      const updated = await setLeagueTeamMessageReaction(message.id, nextReaction);
      if (updated) {
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)));
      }
    } catch {
      showToast?.('Kunne ikke gemme reaktion.');
    }
  };

  return (
    <EventChat
      chatKey={teamId}
      userId={userId}
      messages={messages}
      loading={loading}
      failed={failed}
      onRetry={() => setAttempt((n) => n + 1)}
      draft={draft}
      onDraftChange={handleDraftChange}
      onSend={handleSend}
      sending={sending}
      canWrite={canWrite}
      readOnlyNote="Tilmeld et hold i ligaen for at skrive til de andre hold."
      emptyText={mine
        ? 'Ingen beskeder endnu. Her skriver de andre hold til jer om jeres kampe.'
        : 'Ingen beskeder endnu. Skriv, og aftal hvornår I skal spille.'}
      placeholder={mine ? 'Skriv et svar…' : 'Skriv til holdet…'}
      typingVisible={otherTyping}
      onReact={handleReact}
    />
  );
}
