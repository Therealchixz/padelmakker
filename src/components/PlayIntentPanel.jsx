import '../styles/screen-state.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, Clock, X, Users } from 'lucide-react';
import { theme, btn, font } from '../lib/platformTheme';
import { useScreenState } from '../lib/screenCache';
import { openQuickMatch } from '../lib/quickMatchOpen.js';
import { backStack } from '../lib/backStack.js';
import { useGoBack } from '../lib/useCloseOnBack.js';
import { AppModal } from './AppModal';
import { AvatarCircle } from './AvatarCircle';
import { PlayerProfileModal } from '../dashboard/PlayerProfileModal';
import { formatPlaytomicLevel } from '../lib/padelLevelUtils';
import {
  cancelPlayIntent,
  compactHourRange,
  dayChoiceLabel,
  dayLabel,
  deadlineInfo,
  fetchMyPlayIntents,
  fetchPendingProposals,
  parseProposalFocusId,
  pickFocusedProposal,
  iHaveAcceptedProposal,
  respondToMatchProposal,
  shortTime,
} from '../lib/playIntents';

/**
 * Knappen "Opret kamp" på Hjem og Kampe. Den åbner "Hvornår vil du spille?"
 * (QuickMatchModal), som er den ene vej til en 2v2-kamp (ejeren 22. dec. 2026).
 *
 * Forslag fra den gamle pulje ("I er 4 — bekræft") vises stadig, så længe
 * der findes nogen.
 */
function proposalFirstName(name) {
  const t = String(name || '').trim();
  if (!t) return 'Spiller';
  return t.split(/\s+/)[0];
}

function ProposalConfirmCard({ proposal, now, busy, onAccept, onDecline, onPlayerClick }) {
  const deadline = deadlineInfo(proposal.expires_at, now);
  const expired = Boolean(deadline?.expired);
  const members = Array.isArray(proposal.members) ? proposal.members : [];
  const waiting = iHaveAcceptedProposal(proposal);
  const acceptedCount = members.filter((m) => m?.response === 'accepted').length;
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: members.length ? 12 : 10 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
            <Users size={15} color={expired ? theme.textLight : theme.textMid} />
            <strong style={{ fontSize: 14, color: theme.text }}>
              {waiting ? 'Du er med — venter på de andre' : 'I er 4 — bekræft jeres kamp'}
            </strong>
          </div>
          <div style={{ fontSize: 13, color: theme.textMid }}>
            {dayLabel(proposal.play_date)} kl. {shortTime(proposal.start_time)}–{shortTime(proposal.end_time)}
            {proposal.region ? ` · ${proposal.region}` : ''}
          </div>
        </div>
        {members.length > 0 && (
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: expired ? theme.textLight : theme.text, letterSpacing: '-0.03em', lineHeight: 1 }}>
              {acceptedCount}/{members.length}
            </div>
            <div style={{ fontSize: 11, fontWeight: 600, color: theme.textLight, marginTop: 2 }}>har sagt ja</div>
          </div>
        )}
      </div>
      {members.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
            marginBottom: 10,
          }}
        >
          {members.map((m) => {
            const accepted = m.response === 'accepted';
            const level = m.level != null && m.level !== '' ? formatPlaytomicLevel(m.level) : '';
            const first = proposalFirstName(m.name);
            const canOpen = Boolean(m.id && onPlayerClick);
            const label = m.is_me ? `${first} (dig)` : first;
            return (
              <button
                key={m.id || m.name}
                type="button"
                disabled={!canOpen}
                onClick={() => canOpen && onPlayerClick(m)}
                aria-label={canOpen ? `Åbn profil for ${m.name || first}` : undefined}
                style={{
                  padding: 10,
                  borderRadius: 999,
                  border: `1px solid ${accepted ? 'var(--pm-success-border)' : theme.border}`,
                  background: accepted ? 'var(--pm-green-bg)' : 'var(--pm-surface)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  minWidth: 0,
                  fontFamily: 'inherit',
                  textAlign: 'left',
                  cursor: canOpen ? 'pointer' : 'default',
                  appearance: 'none',
                  WebkitAppearance: 'none',
                  color: 'inherit',
                }}
              >
                <AvatarCircle avatar={m.avatar} name={m.name} size={32} emojiSize="15px" alt="" clickable={canOpen} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: theme.text,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {label}
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: accepted ? 'var(--pm-green)' : theme.textLight }}>
                    {accepted ? 'Ja' : 'Venter'}
                  </div>
                  {level ? (
                    <div style={{ fontSize: 11, color: theme.textMid }}>Niveau {level}</div>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      )}
      {deadline && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            marginBottom: 12,
            padding: '3px 9px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 700,
            color: deadline.urgent ? theme.red : theme.textMid,
            background: 'transparent',
            border: `1px solid ${deadline.urgent ? theme.red : theme.border}`,
          }}
        >
          <Clock size={12} /> {deadline.label}
        </div>
      )}
      {waiting ? (
        <button
          type="button"
          disabled={busy}
          onClick={onDecline}
          style={{ ...btn(false), width: '100%' }}
        >
          Kan alligevel ikke
        </button>
      ) : (
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            disabled={busy || expired}
            onClick={onAccept}
            style={{
              ...btn(true),
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              opacity: expired ? 0.5 : 1,
            }}
          >
            <Check size={15} /> Jeg er med
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onDecline}
            style={{ ...btn(false), flex: 1 }}
          >
            Kan ikke
          </button>
        </div>
      )}
    </>
  );
}

export function PlayIntentPanel({ user, showToast, onMatchCreated, onMessagePlayer, style, startCopy = '', showStart = true }) {
  const location = useLocation();
  const navigate = useNavigate();
  const goBack = useGoBack();
  const userId = user?.id;
  // Huskes, så dine spilletider og forslag står der med det samme, når man kommer tilbage.
  const [intents, setIntents] = useScreenState(`play-intents:${userId}`, []);
  const [proposals, setProposals] = useScreenState(`play-proposals:${userId}`, []);
  const [droppingId, setDroppingId] = useState(null);
  const [busyProposal, setBusyProposal] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [proposalsLoaded, setProposalsLoaded] = useState(false);
  const [viewPlayer, setViewPlayer] = useState(null);
  const skipMissingFocusToastRef = useRef(false);

  const focusId = parseProposalFocusId(location.search);
  const focusedProposal = useMemo(
    () => pickFocusedProposal(proposals, focusId),
    [proposals, focusId],
  );

  /* Fristen kan være helt nede på 30 minutter ved kort varsel, så nedtællingen
     skal opdatere sig selv frem for at fryse på det tidspunkt siden blev åbnet. */
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const reload = useCallback(async () => {
    if (!userId) return;
    const [mine, pending] = await Promise.all([
      fetchMyPlayIntents(userId),
      fetchPendingProposals(userId),
    ]);
    setIntents(mine);
    setProposals(pending);
    setProposalsLoaded(true);
  }, [userId, setIntents, setProposals]);

  const clearProposalFocus = useCallback(() => {
    if (!parseProposalFocusId(location.search)) return;
    // Åbnet fra klokken på Hjem: et skridt tilbage, så Hjem ikke ligger der to gange.
    if (backStack().previousPath() === '/dashboard/hjem') goBack('/dashboard/hjem', { leavePage: true });
    else navigate('/dashboard/hjem', { replace: true });
  }, [location.search, navigate, goBack]);

  useEffect(() => {
    if (!focusId || !proposalsLoaded) return;
    if (focusedProposal) return;
    if (skipMissingFocusToastRef.current) {
      skipMissingFocusToastRef.current = false;
      return;
    }
    showToast?.('Forslaget er ikke længere aktivt', 'info');
    clearProposalFocus();
  }, [focusId, proposalsLoaded, focusedProposal, showToast, clearProposalFocus, proposals.length]);

  useEffect(() => { void reload(); }, [reload]);

  const waitingOnOthers = useMemo(
    () => proposals.some((p) => iHaveAcceptedProposal(p)),
    [proposals],
  );

  useEffect(() => {
    if (!waitingOnOthers || !userId) return undefined;
    const id = setInterval(() => { void reload(); }, 20000);
    return () => clearInterval(id);
  }, [waitingOnOthers, userId, reload]);

  const respond = useCallback(async (proposalId, accept) => {
    setBusyProposal(proposalId);
    const res = await respondToMatchProposal(proposalId, accept);
    setBusyProposal(null);

    if (!res.ok) {
      showToast?.(res.error, 'error');
      return;
    }
    if (res.status === 'confirmed') {
      skipMissingFocusToastRef.current = true;
      showToast?.('Kampen er oprettet — aftal bane i chatten', 'success');
      clearProposalFocus();
      onMatchCreated?.(res.matchId);
    } else if (res.status === 'pending') {
      showToast?.(`Du er med. Mangler svar fra ${res.awaiting}.`, 'success');
    } else if (res.status === 'declined') {
      skipMissingFocusToastRef.current = true;
      showToast?.('Du har sagt nej til forslaget', 'info');
      clearProposalFocus();
    } else if (res.status === 'expired') {
      skipMissingFocusToastRef.current = true;
      showToast?.('Forslaget er udløbet', 'info');
      clearProposalFocus();
    }
    await reload();
  }, [showToast, onMatchCreated, reload, clearProposalFocus]);

  const drop = useCallback(async (intentId) => {
    if (droppingId) return;
    setDroppingId(intentId);
    const res = await cancelPlayIntent(intentId);
    setDroppingId(null);
    if (!res.ok) {
      showToast?.(res.error, 'error');
      return;
    }
    await reload();
  }, [droppingId, showToast, reload]);

  const openMemberProfile = useCallback((member) => {
    if (!member?.id) return;
    setViewPlayer({
      id: member.id,
      full_name: member.name,
      avatar: member.avatar,
    });
  }, []);

  if (!userId) return null;

  // På Hjem vises "Opret kamp" kun, når der ingen åbne kampe er (showStart). Dine egne
  // spilletider, kampforslag og et forslag åbnet fra en notifikation vises stadig.
  const showStartBlock = showStart || intents.length > 0;
  if (!showStartBlock && proposals.length === 0 && !focusId && !viewPlayer) return null;

  return (
    <div style={{ margin: '0 0 18px', ...style }}>
      {proposals.map((p) => {
        if (focusedProposal && String(p.id) === String(focusedProposal.id)) return null;
        const expired = Boolean(deadlineInfo(p.expires_at, now)?.expired);
        return (
          <div
            key={p.id}
            style={{
              border: `1.5px solid ${expired ? theme.border : theme.accent}`,
              borderRadius: 'var(--pm-radius-sm)',
              padding: '14px 16px',
              marginBottom: 10,
              background: 'var(--pm-surface-muted)',
            }}
          >
            <ProposalConfirmCard
              proposal={p}
              now={now}
              busy={busyProposal === p.id}
              onAccept={() => respond(p.id, true)}
              onDecline={() => respond(p.id, false)}
              onPlayerClick={openMemberProfile}
            />
          </div>
        );
      })}

      <AppModal
        open={Boolean(focusedProposal)}
        onClose={clearProposalFocus}
        // Vinduet hører til adressen (?forslag=), så tilbage lukker det af sig selv.
        closeOnBack={false}
        ariaLabel="Bekræft jeres kamp"
        maxWidthPreset="sm"
        showClose
      >
        <div className="pm-modal-body pm-modal-body--compact" style={{ fontFamily: font }}>
          <ProposalConfirmCard
            proposal={focusedProposal || {}}
            now={now}
            busy={busyProposal === focusedProposal?.id}
            onAccept={() => focusedProposal && respond(focusedProposal.id, true)}
            onDecline={() => focusedProposal && respond(focusedProposal.id, false)}
            onPlayerClick={openMemberProfile}
          />
        </div>
      </AppModal>

      {viewPlayer && (
        <PlayerProfileModal
          player={viewPlayer}
          onClose={() => setViewPlayer(null)}
          onMessage={
            onMessagePlayer
              ? () => {
                  onMessagePlayer(viewPlayer);
                }
              : undefined
          }
        />
      )}

      {showStartBlock ? (
        <div className="pm-play-intent-block pm-state">
          {showStart ? (
            <>
              {startCopy ? <p>{startCopy}</p> : null}
              <button type="button" className="pm-state-main" onClick={() => openQuickMatch()}>Opret kamp</button>
            </>
          ) : (
            <p className="pm-play-intent-label">Her har du sagt, at du kan spille</p>
          )}

          {intents.length > 0 && (
            <div className="pm-play-intent-chips" aria-label="Dine spilletider">
              {intents.map((it) => {
                const proposed = it.status === 'proposed';
                return (
                  <span
                    key={it.id}
                    className={`pm-play-intent-chip${proposed ? ' pm-play-intent-chip--proposed' : ''}`}
                  >
                    {proposed ? (
                      <span className="pm-play-intent-chip__dot" title="Afventer svar" />
                  ) : null}
                  <span>
                    {dayChoiceLabel(it.play_date)} · {compactHourRange(it.start_time, it.end_time)}
                  </span>
                  {it.status === 'open' && (
                    <button
                      type="button"
                      className="pm-play-intent-chip__x"
                      onClick={() => drop(it.id)}
                      disabled={droppingId === it.id}
                      aria-label={`Fortryd ${dayLabel(it.play_date)}`}
                    >
                      <X size={14} aria-hidden />
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        )}
      </div>
      ) : null}
    </div>
  );
}
