import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronRight, MessageCircle, X } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { useBackdropClose } from '../lib/useBackdropClose';
import { useCloseOnBack } from '../lib/useCloseOnBack';
import { useSheet } from '../lib/useSheet';
import { backStack } from '../lib/backStack';
import { DAYS_OF_WEEK, intentDisplayLabel } from '../lib/platformConstants';
import { displayUserText } from '../lib/platformUtils';
import { isProfileMakkerFeedVisible, isProfileMatchFeedVisible } from '../lib/seekingActivityLabel';
import { openPlayerChat, prefetchBeskedTabChunk, prefetchDmThread, prepareChatMessage } from '../lib/playerChat';
import { recordInviteSent } from '../lib/matchmakingTelemetry';
import { fetchPlayerProfile } from '../lib/playerProfileData';
import {
  matchReasons, memberSince, openQuestions, profileAvailability, profileFacts, profileFirstName, profileMetaParts,
  questionText, recordLine, tournamentCount,
} from '../lib/playerProfileView';
import { aboutTagLabels } from '../lib/aboutTags';
import { venuesNearBoth } from '../lib/venuesNearBoth';
import { kampeCount } from '../lib/danishCount';
import { AvatarCircle } from '../components/AvatarCircle';
import { BeskedChatActions } from '../components/BeskedChatActions';
import { ErrorState } from '../components/ScreenState';
import { SkeletonRows } from '../components/ScreenSkeleton';
import { RankedinButton, RankedinSheet } from '../components/RankedinSheet';
import { InviteToMatchModal } from './InviteToMatchModal';
import '../styles/player-profile-h.css';

const FORM = {
  win: { letter: 'V', word: 'vundet', tone: 'win' },
  loss: { letter: 'T', word: 'tabt', tone: 'loss' },
  draw: { letter: 'U', word: 'uafgjort', tone: 'draw' },
};
const formOf = (result) => FORM[result] || FORM.draw;

function Matches({ data, onRetry }) {
  const { twoVTwo, americano, league, shared } = data;
  if (!twoVTwo.games && !americano.played && !league.games) {
    return data.partial ? <LoadError title="Kampene kunne ikke hentes" onRetry={onRetry} /> : null;
  }
  return (
    <section>
      <h3>Kampe</h3>
      <ul className="pm-pp-kort">
        {twoVTwo.games ? (
          <li>
            <div>
              <b>2v2</b>
              {twoVTwo.form.length ? (
                <span className="pm-pp-form" role="img" aria-label={`Seneste kampe: ${twoVTwo.form.map((r) => formOf(r).word).join(', ')}`}>
                  {twoVTwo.form.map((result, i) => (
                    <i key={i} className={`pm-form-result-dot pm-form-result-dot--${formOf(result).tone}`} aria-hidden>{formOf(result).letter}</i>
                  ))}
                </span>
              ) : null}
            </div>
            <div className="pm-pp-tal"><strong>{twoVTwo.elo} <em>ELO</em></strong><small>{recordLine(twoVTwo.games, twoVTwo.wins)}</small></div>
          </li>
        ) : null}
        {americano.played ? (
          <li>
            <div><b>Americano/Mexicano</b></div>
            <div className="pm-pp-tal"><strong>{americano.elo} <em>ELO</em></strong><small>{tournamentCount(americano.played)}</small></div>
          </li>
        ) : null}
        {league.games ? (
          <li>
            <div><b>Liga</b></div>
            <div className="pm-pp-tal"><small>{recordLine(league.games, league.wins)}</small></div>
          </li>
        ) : null}
        {shared.games ? (
          <li>
            <div>
              <b>I har spillet {kampeCount(shared.games)} sammen</b>
              {shared.wins ? <small>Du vandt {shared.wins}</small> : null}
            </div>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

function LoadError({ title, onRetry }) {
  return <div className="pm-pp-fejl"><ErrorState title={title} onRetry={onRetry} /></div>;
}

function Fits({ reasons }) {
  return (
    <section>
      <h3>I passer godt sammen</h3>
      <ul className="pm-pp-passer">
        {reasons.map((reason) => <li key={reason}><Check size={18} strokeWidth={2.6} aria-hidden /> {reason}</li>)}
      </ul>
    </section>
  );
}

function About({ title, tags, bio }) {
  return (
    <section>
      <h3>{title}</h3>
      {tags.length ? <ul className="pm-pp-maerker">{tags.map((tag) => <li key={tag}>{tag}</li>)}</ul> : null}
      {bio ? <p className="pm-pp-bio">{bio}</p> : null}
    </section>
  );
}

function Ask({ title, questions, onAsk }) {
  return (
    <section>
      <h3>{title}</h3>
      <div className="pm-pp-spoerg">
        {questions.map((question) => <button key={question} type="button" className="pm-hit-44" onClick={() => onAsk(question)}>{question}</button>)}
      </div>
    </section>
  );
}

/** En padelbane set oppefra. */
const CourtIcon = () => (
  <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="5" width="18" height="14" rx="1.5" />
    <path d="M12 5v14M7 5v14M17 5v14M7 12h10" />
  </svg>
);

function Courts({ courts, onOpen }) {
  return (
    <section>
      <h3>Baner tæt på jer begge</h3>
      <ul className="pm-pp-kort">
        {courts.map((court) => (
          <li key={court.id}>
            <button type="button" className="pm-pp-bane" onClick={() => onOpen(court.id)}>
              <span className="pm-pp-bane-ikon"><CourtIcon /></span>
              <span><b>{court.name}</b><small>{court.away}</small></span>
              <ChevronRight size={18} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Arket vokser roligt, når svarene kommer. Ellers ville det hoppe et stykke op på én gang. */
function useGrow(sheetRef, loading, playerId) {
  const last = useRef({ playerId: null, height: 0 });
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const from = last.current.playerId === playerId ? last.current.height : 0;
    const to = sheet.offsetHeight;
    last.current = { playerId, height: to };
    if (!from || Math.abs(to - from) < 2 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    sheet.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
  }, [sheetRef, loading, playerId]);
}

function CanPlay({ availability }) {
  const { days, times, common } = availability;
  return (
    <section>
      <h3>Kan spille</h3>
      {days.length ? (
        <div className="pm-pp-dage" role="img" aria-label={DAYS_OF_WEEK.filter((d) => days.includes(d.key)).map((d) => d.label).join(', ')}>
          {DAYS_OF_WEEK.map((d) => <span key={d.key} data-on={days.includes(d.key) || undefined} aria-hidden>{d.label}</span>)}
        </div>
      ) : null}
      {times || common ? (
        <p className="pm-pp-tider">{times}{times && common ? ' · ' : ''}{common ? <b>{common}</b> : null}</p>
      ) : null}
    </section>
  );
}

/**
 * En spillers profil: arket, der kommer op, når man trykker på en spiller (ejeren 26. dec. 2026,
 * forslag "A"). Den klarer selv "Invitér til kamp" og "Skriv", så knapperne er der, uanset hvor
 * man trykker på spilleren. Før kunne man kun invitere fra Makkere.
 *
 * `onInviteSent` og `onBlockChange` er til sider, der skal rette deres egen liste bagefter.
 *
 * @param {{
 *   player: any,
 *   onClose: () => void,
 *   showToast?: (text: string) => void,
 *   onInviteSent?: (sent: { candidateId: string, matchId: string }) => void,
 *   onBlockChange?: (playerId: string, blocked: boolean) => void,
 * }} props
 */
export function PlayerProfileModal({ player, onClose, showToast, onInviteSent, onBlockChange }) {
  const open = !!player;
  const playerId = player?.id;
  const navigate = useNavigate();
  const { profile: viewer } = useAuth();
  const viewerId = viewer?.id;
  const isMe = Boolean(viewerId) && String(viewerId) === String(playerId);
  useCloseOnBack(open, onClose);
  const { sheetRef, backdropRef } = useSheet(open, onClose, { id: playerId });
  const onBackdropClick = useBackdropClose(open, onClose);

  /** @type {[{ data: any, failed: boolean }, Function]} data er null, mens der hentes. */
  const [{ data, failed }, setLoaded] = useState({ data: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [rankedinOpen, setRankedinOpen] = useState(false);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // Kun id'et: nogle sider laver et nyt objekt, hver gang de tegnes, og så blev alt hentet igen.
  useEffect(() => {
    if (!playerId) return undefined;
    let gone = false;
    setLoaded({ data: null, failed: false });
    setBlocked(false);
    fetchPlayerProfile(playerId, viewerId)
      .then((next) => {
        if (gone) return;
        setLoaded({ data: next, failed: false });
        setBlocked(next.blocked);
      })
      .catch((e) => {
        console.warn('[PlayerProfileModal] load failed:', e);
        if (!gone) setLoaded({ data: null, failed: true });
      });
    return () => { gone = true; };
  }, [playerId, viewerId, attempt]);

  const loading = !data && !failed;
  useGrow(sheetRef, loading, playerId);
  // Navnet og det, siden allerede ved, står der med det samme.
  const pRef = data?.profile || player || {};
  const missing = Boolean(data) && !data.profile;
  const canContact = Boolean(viewerId) && !isMe && !missing;

  useEffect(() => {
    if (!canContact || !playerId) return;
    prefetchBeskedTabChunk();
    void prefetchDmThread(viewerId, playerId).catch(() => {});
  }, [canContact, viewerId, playerId]);

  const closeOnEscape = !inviting && !rankedinOpen;
  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || !closeOnEscape) return;
      event.preventDefault();
      onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [closeOnEscape, onClose, open]);

  if (!open || typeof document === 'undefined') return null;

  const meta = profileMetaParts(isMe ? null : viewer, pRef);
  const facts = profileFacts(pRef);
  const playerName = pRef.full_name || pRef.name || 'Spiller';
  const firstName = profileFirstName(pRef);
  const reasons = isMe ? [] : matchReasons(viewer, pRef);
  // Står dagene allerede under "I passer godt sammen", skal de ikke stå to gange.
  const availability = profileAvailability(viewer, pRef, { isMe: isMe || reasons.length > 0 });
  const questions = canContact && !blocked && !reasons.length ? openQuestions(pRef) : [];
  const courts = isMe ? [] : venuesNearBoth(viewer, pRef, firstName);
  const about = aboutTagLabels(pRef.about_tags);
  const since = memberSince(pRef.created_at);
  const bio = displayUserText(pRef.bio || '').trim();
  const tags = missing ? [] : [
    isProfileMakkerFeedVisible(pRef) ? { text: 'Søger makker', on: true } : null,
    isProfileMatchFeedVisible(pRef) ? { text: 'Søger kamp', on: true } : null,
    pRef.intent_now ? { text: intentDisplayLabel(pRef.intent_now) } : null,
  ].filter(Boolean);

  /** Videre til en anden side: arket lukkes først, så man kommer tilbage til den side, man var på. */
  const leaveTo = (path) => {
    setInviting(false);
    onClose?.();
    backStack().whenSettled(() => navigate(path));
  };
  const ask = (question) => {
    prepareChatMessage(viewerId, playerId, questionText(pRef, question), questions.map((q) => questionText(pRef, q)));
    openPlayerChat(navigate, pRef);
  };

  return createPortal(
    <>
      <button
        key={`profile-backdrop-${playerId}`}
        ref={backdropRef}
        type="button"
        className="pm-kampe-v2-sheet-backdrop pm-kampe-v2-sheet-backdrop--stacked"
        aria-label={`Luk profil for ${playerName}`}
        onClick={onBackdropClick}
      />
      <div
        key={playerId}
        ref={sheetRef}
        className="pm-kampe-v2-sheet pm-kampe-v2-detail-sheet pm-player-profile-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`Profil for ${playerName}`}
      >
        <div className="pm-kampe-v2-sheet-top" data-sheet-top>
          <div className="pm-kampe-v2-sheet-handle" aria-hidden />
          <header className="pm-pp-top">
            <AvatarCircle avatar={pRef.avatar} name={playerName} size={64} emojiSize="32px" />
            <div className="pm-pp-hvem">
              <div className="pm-pp-knapper">
                {canContact ? (
                  <BeskedChatActions
                    round
                    otherUserId={playerId}
                    otherName={playerName}
                    iBlockedThem={blocked}
                    context="profile"
                    ariaLabel="Bloker eller anmeld spiller"
                    onBlocked={() => { setBlocked(true); onBlockChange?.(playerId, true); }}
                    onUnblocked={() => { setBlocked(false); onBlockChange?.(playerId, false); }}
                  />
                ) : null}
                <button type="button" className="pm-header-icon-btn" onClick={onClose} aria-label="Luk"><X size={18} aria-hidden /></button>
              </div>
              <h2>{playerName}</h2>
              {meta.length || loading ? (
                <p>
                  {meta.length ? meta.map((part, i) => <Fragment key={part}>{i ? ' · ' : ''}{part}</Fragment>) : '\u00a0'}
                </p>
              ) : null}
              {tags.length ? (
                <div className="pm-pp-tags">
                  {tags.map((t) => <span key={t.text} data-on={t.on}>{t.text}</span>)}
                </div>
              ) : null}
            </div>
          </header>
        </div>

        <div className="pm-kampe-v2-detail-scroll pm-pp-krop">
          {facts.length && !missing ? (
            <dl className="pm-pp-svar">
              {facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
            </dl>
          ) : null}

          {loading ? <div className="pm-pp-henter"><SkeletonRows label="Henter profilen" rows={3} low onCard /></div> : null}
          {failed ? <LoadError title="Profilen kunne ikke hentes" onRetry={retry} /> : null}
          {missing ? <p className="pm-pp-bio">Profilen findes ikke længere.</p> : null}

          {data && !missing ? (
            <>
              {reasons.length ? <Fits reasons={reasons} /> : null}
              {about.length || bio ? <About title={isMe ? 'Om dig' : `Om ${firstName}`} tags={about} bio={bio} /> : null}
              {availability ? <CanPlay availability={availability} /> : null}
              {questions.length ? <Ask title={`Spørg ${firstName}`} questions={questions} onAsk={ask} /> : null}
              <Matches data={data} onRetry={retry} />
              <RankedinButton rankedinId={pRef.rankedin_id} onOpen={() => setRankedinOpen(true)} />
              {courts.length ? <Courts courts={courts} onOpen={(id) => leaveTo(`/dashboard/baner?venue=${encodeURIComponent(id)}`)} /> : null}
              {since ? <p className="pm-pp-siden">{since}</p> : null}
            </>
          ) : null}
        </div>
        {/* Handlingerne står fast i bunden, så man ikke skal rulle for at skrive eller invitere. */}
        {!canContact ? null : blocked ? (
          <p className="pm-player-profile-blocked">Du har blokeret {playerName}. Fjern blokeringen i menuen med de tre prikker.</p>
        ) : (
          <div className="pm-player-profile-actions">
            <button type="button" className="pm-pp-action pm-pp-action--main" onClick={() => setInviting(true)}>Invitér til kamp</button>
            <button type="button" className="pm-pp-action" onClick={() => openPlayerChat(navigate, pRef)}>
              <MessageCircle size={18} aria-hidden /> Skriv
            </button>
          </div>
        )}
      </div>
      {inviting ? (
        <InviteToMatchModal
          open
          invitee={pRef}
          currentUser={viewer}
          showToast={(text) => showToast?.(text)}
          onInviteSent={(sent) => (onInviteSent ? onInviteSent(sent) : recordInviteSent(viewerId, sent))}
          onCreateMatch={() => leaveTo('/dashboard/kampe?create=1')}
          onClose={() => setInviting(false)}
        />
      ) : null}
      {rankedinOpen ? (
        <RankedinSheet rankedinId={pRef.rankedin_id} playerName={playerName} onClose={() => setRankedinOpen(false)} />
      ) : null}
    </>,
    document.body,
  );
}
