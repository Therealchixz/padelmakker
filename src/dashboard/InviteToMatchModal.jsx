import { useState, useEffect } from 'react';
import { Circle, CircleCheck, Plus } from 'lucide-react';
import { createNotification } from '../lib/notifications';
import { sendMatchInvite } from '../lib/matchInvite';
import { theme } from '../lib/platformTheme';
import { AppModal } from '../components/AppModal';
import { AvatarCircle } from '../components/AvatarCircle';
import { fmtClock, relativeDayLabelDa } from '../lib/matchDisplayUtils';
import { shareCourtLabel } from '../lib/matchShareText.js';
import { getTournamentFormatLabel } from '../features/americano/americanoDisplayUtils';
import {
  getCachedInviteMatchOptions,
  loadInviteMatchOptions,
} from '../lib/inviteMatchOptions';

function MatchRow({ item, selected, onSelect }) {
  const key = `${item._type}-${item.id}`;
  const isSel = selected === key;
  const isMatch = item._type === 'match';
  const type = isMatch ? '2v2' : getTournamentFormatLabel(item.format);
  const place = isMatch ? shareCourtLabel(item) || 'Bane ikke valgt endnu' : item.name;

  return (
    <button type="button" className="pm-vindue-choice" aria-pressed={isSel} onClick={() => onSelect(isSel ? null : key)}>
      <span className="pm-vindue-when">
        <b>{fmtClock(isMatch ? item.time : item.time_slot)}</b>
        <small>{relativeDayLabelDa(isMatch ? item.date : item.tournament_date)}</small>
      </span>
      <span>
        <b>{type}</b>
        {place ? <small>{place}</small> : null}
      </span>
      {isSel ? <CircleCheck size={24} aria-hidden /> : <Circle size={24} aria-hidden />}
    </button>
  );
}

export function InviteToMatchModal({ open = true, invitee, currentUser, showToast, onClose, onInviteSent, onCreateMatch }) {
  const cached = currentUser?.id ? getCachedInviteMatchOptions(currentUser.id) : null;
  const [items, setItems] = useState(() => cached ?? []);
  const [loading, setLoading] = useState(() => cached == null);
  const [selected, setSelected] = useState(null);
  const [sending, setSending] = useState(false);

  const inviteeName = (invitee?.full_name || invitee?.name || 'Spilleren').split(' ')[0];
  const senderName = currentUser?.full_name || currentUser?.name || 'En spiller';

  useEffect(() => {
    if (!currentUser?.id) return undefined;
    let cancelled = false;
    void loadInviteMatchOptions(currentUser.id)
      .then((next) => {
        if (cancelled) return;
        setItems(next);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [currentUser?.id]);

  useEffect(() => {
    if (!open) return;
    setSelected(null);
    setSending(false);
  }, [open, invitee?.id]);

  const handleSend = async () => {
    if (!selected || sending) return;
    setSending(true);
    const item = items.find((it) => `${it._type}-${it.id}` === selected);
    if (!item) { setSending(false); return; }
    try {
      if (item._type === 'match') {
        await sendMatchInvite({ inviteeId: invitee.id, senderName, match: item });
        onInviteSent?.({ candidateId: invitee.id, matchId: item.id });
      } else {
        const { DateTime } = await import('luxon');
        const dt = DateTime.fromISO(item.tournament_date);
        const dateStr = dt.setLocale('da').toFormat('EEE d. MMM');
        const timeStr = fmtClock(item.time_slot);
        const desc = item.description ? ` - "${item.description}"` : '';
        const inviteError = await createNotification(
          invitee.id, 'americano_invite',
          `${senderName} inviterer dig til en Americano/Mexicano!`,
          `Du er inviteret til "${item.name}" ${dateStr} kl. ${timeStr}${desc}. Gå til Kampe → Americano/Mexicano for at tilmelde dig.`,
          null, { entityType: 'americano', entityId: item.id }
        );
        if (inviteError) throw inviteError;
      }
      showToast(`Invitation sendt til ${inviteeName}! 🎾`);
      onClose();
    } catch {
      showToast('Kunne ikke sende invitation. Prøv igen.');
      setSending(false);
    }
  };

  if (!open || !invitee || !currentUser) return null;

  const noMatches = !loading && items.length === 0;

  return (
    <AppModal open onClose={onClose} title={`Invitér ${inviteeName}`} maxWidthPreset="sm" zIndex={1200} showClose>
      <div className="pm-vindue">
        <div className="pm-vindue-person">
          <AvatarCircle avatar={invitee.avatar} name={invitee.full_name || invitee.name} size={44} emojiSize="20px" style={{ background: theme.surfaceMuted, flexShrink: 0 }} />
          <p>{noMatches ? 'Du har ingen kommende kampe. Opret en, så kan du invitere derfra.' : 'Vælg en af dine kommende kampe.'}</p>
        </div>

        {loading && items.length === 0 ? (
          <div aria-hidden className="pm-vindue-choices">
            {[0, 1].map((i) => <div key={i} className="pm-vindue-ghost" />)}
          </div>
        ) : noMatches ? null : (
          <div className="pm-vindue-choices">
            {items.map((item) => (
              <MatchRow
                key={`${item._type}-${item.id}`}
                item={item}
                selected={selected}
                onSelect={setSelected}
              />
            ))}
          </div>
        )}

        <div className="pm-vindue-actions">
          {noMatches ? null : (
            <button type="button" className="pm-knap" disabled={!selected || sending} onClick={handleSend}>
              {sending ? 'Sender…' : 'Send invitation'}
            </button>
          )}
          <button
            type="button"
            className={noMatches ? 'pm-knap' : 'pm-knap pm-knap--kant'}
            onClick={() => { if (onCreateMatch) onCreateMatch(); else onClose(); }}
          >
            <Plus size={20} aria-hidden />
            Opret ny kamp
          </button>
        </div>
      </div>
    </AppModal>
  );
}
