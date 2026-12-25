import '../styles/screen-state.css';
import '../styles/vindue.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Clock, X } from 'lucide-react';
import { useScreenState } from '../lib/screenCache';
import { backStack } from '../lib/backStack.js';
import { useGoBack } from '../lib/useCloseOnBack.js';
import { AppModal } from './AppModal';
import { AvatarCircle } from './AvatarCircle';
import { PlayerProfileModal } from '../dashboard/PlayerProfileModal';
import { mapUserFacingError } from '../lib/userFacingErrors';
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
 * Knappen "Opret kamp" på Hjem. Den åbner opret-formularen, som er den ene vej til en 2v2-kamp
 * (ejeren 22. dec. 2026).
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
      <h2>{waiting ? 'Du er med. Venter på de andre' : 'I er 4: bekræft jeres kamp'}</h2>
      <p>
        {dayLabel(proposal.play_date)} kl. {shortTime(proposal.start_time)}–{shortTime(proposal.end_time)}
        {proposal.region ? ` · ${proposal.region}` : ''}
      </p>
      {members.length > 0 ? (
        <ul className="pm-forslag-list" aria-label={`${acceptedCount} af ${members.length} har sagt ja`}>
          {members.map((m) => {
            const accepted = m.response === 'accepted';
            const level = m.level != null && m.level !== '' ? formatPlaytomicLevel(m.level) : '';
            const first = proposalFirstName(m.name);
            const canOpen = Boolean(m.id && onPlayerClick);
            return (
              <li key={m.id || m.name}>
                <button
                  type="button"
                  disabled={!canOpen}
                  onClick={() => canOpen && onPlayerClick(m)}
                  aria-label={canOpen ? `Åbn profil for ${m.name || first}` : undefined}
                >
                  <AvatarCircle avatar={m.avatar} name={m.name} size={38} emojiSize="17px" alt="" style={{ background: 'var(--pm-surface-muted)', flexShrink: 0 }} clickable={canOpen} />
                  <span>
                    <b>{m.is_me ? `${first} (dig)` : first}</b>
                    {level ? <small>Niveau {level}</small> : null}
                  </span>
                  <em className={accepted ? 'pm-forslag-ja' : undefined}>{accepted ? 'Er med' : 'Venter'}</em>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {deadline ? (
        <p className={deadline.urgent ? 'pm-forslag-frist pm-forslag-frist--snart' : 'pm-forslag-frist'}>
          <Clock size={16} aria-hidden /> {deadline.label}
        </p>
      ) : null}
      <div className="pm-spoerg-actions pm-spoerg-actions--ens">
        {waiting ? null : (
          <button type="button" className="pm-knap" disabled={busy || expired} onClick={onAccept}>Jeg er med</button>
        )}
        <button type="button" className="pm-knap pm-knap--kant" disabled={busy} onClick={onDecline}>
          {waiting ? 'Kan alligevel ikke' : 'Kan ikke'}
        </button>
      </div>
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
      showToast?.(mapUserFacingError(res.error), 'error');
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
      showToast?.(mapUserFacingError(res.error), 'error');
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
        return (
          <div key={p.id} className="pm-spoerg" style={{ marginBottom: 12 }}>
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
        <div className="pm-vindue pm-spoerg pm-spoerg--vindue">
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
              <button type="button" className="pm-state-main" onClick={() => navigate('/dashboard/kampe?create=1')}>Opret kamp</button>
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
