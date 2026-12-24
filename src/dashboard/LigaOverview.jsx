/**
 * Liga-oversigten i H-stil (prototypen "H · Ligaer", ejeren 17. nov. 2026).
 *
 * Alt står på én side: åbne ligaer med holdpladser og "Tilmeld hold", "Sådan fungerer ligaer",
 * ligaer i gang og spillede ligaer. Samme rækkefølge og ord som på 2v2 og Americano.
 *
 * Ligaerne vises med samme kort som 2v2-kampe og Americano (KampeCard), så alle
 * formater på Kampe ser ens ud (ejeren 16. og 22. dec. 2026).
 *
 * Kun rigtige tal: ligaer har ikke et niveau-spænd i databasen, så niveauet og "passer
 * til dit niveau" fra prototypen vises ikke.
 */
import { DateTime } from 'luxon';
import { KampeCard, seatsLabel } from '../components/kampe/KampeCard';
import { listDateParts } from '../components/kampe/listDateParts.js';
import { KampeFilterEmpty, KampeListHead, KampeSection } from '../components/kampe/KampeListParts';
import { EmptyState, HelpBox } from '../components/ScreenState';
import { countLabel } from '../lib/danishCount';
import { leagueEndedOn } from '../lib/ligaDisplayUtils';
import { ligaRoundsLabel } from '../lib/ligaSchedule';
import '../styles/liga-h.css';

const STEPS = [
  'Vælg en makker, og tilmeld jer som hold.',
  'Hver runde får I en modstander og aftaler selv tid og bane.',
  'Resultaterne tæller i ligaens stilling.',
];

function fmtShort(value) {
  if (!value) return '';
  const d = DateTime.fromISO(String(value).slice(0, 10), { locale: 'da' });
  return d.isValid ? d.toFormat('d. LLL') : '';
}

const joinMeta = (parts) => parts.filter(Boolean).join(' · ');

function LeagueCard({ league, date, ...card }) {
  const parts = listDateParts(date);
  return (
    <KampeCard
      id={`pm-liga-${league.id}`}
      lead={parts ? `${parts.day}.` : ''}
      leadNote={parts ? parts.mon : ''}
      title={league.name}
      {...card}
    />
  );
}

/** En liga med åben tilmelding. Bruges også i listen med alle åbne kampe. quiet: den, der ser kortet,
 *  har selv lavet ligaen (kvitteringen), så knappen må ikke råbe. */
export function OpenLeagueCard({ item, onSignUp = undefined, onOpen, quiet = false }) {
  const { league, regionLabel, regCount, maxTeams, joined } = item;
  const free = maxTeams ? Math.max(0, maxTeams - regCount) : null;
  const isFull = free === 0;
  const deadline = league.registration_deadline && !joined && !isFull
    ? `Tilmelding senest ${fmtShort(league.registration_deadline)}`
    : '';
  return (
    <LeagueCard
      league={league}
      date={league.start_date}
      meta={joinMeta([
        league.start_date ? `Starter ${fmtShort(league.start_date)}` : '',
        ligaRoundsLabel(league),
        regionLabel,
      ])}
      tags={[{ label: 'Liga' }, ...(joined ? [{ label: 'I er med', tone: 'mine' }] : [])]}
      detail={deadline}
      seats={maxTeams ? `${regCount} af ${maxTeams} hold${isFull ? '' : ` · ${seatsLabel(free)}`}` : countLabel(regCount, 'hold', 'hold')}
      seatsTone={isFull ? 'quiet' : 'open'}
      dull={isFull && !joined}
      action={joined || isFull || !onSignUp
        ? { label: 'Se ligaen', secondary: joined || isFull || quiet }
        : { label: 'Tilmeld hold', onClick: onSignUp }}
      onOpen={onOpen}
    />
  );
}

/* Knappen på en liga i gang eller en spillet liga åbner ligaen selv, ligesom resten af
   kortet. Kampene ligger derinde bag "Se alle kampe" (ejeren 23. dec. 2026). */
function ActiveLeagueCard({ item, onOpen }) {
  const { league, teamCount, regionLabel, totalRounds, myTeamRank } = item;
  const round = league.current_round && totalRounds ? `Runde ${league.current_round} af ${totalRounds}` : '';
  return (
    <LeagueCard
      league={league}
      date={league.start_date}
      meta={joinMeta([round, countLabel(teamCount, 'hold', 'hold'), regionLabel])}
      tags={[{ label: 'I gang', tone: 'live' }, ...(myTeamRank ? [{ label: `I er nr. ${myTeamRank}`, tone: 'mine' }] : [])]}
      action={{ label: 'Se stillingen', secondary: true }}
      onOpen={onOpen}
    />
  );
}

function CompletedLeagueCard({ item, onOpen }) {
  const { league, regionLabel } = item;
  const ended = leagueEndedOn(league);
  return (
    <LeagueCard
      league={league}
      date={ended || league.start_date}
      meta={joinMeta([ended ? `Sluttede ${fmtShort(ended)}` : 'Afsluttet', regionLabel])}
      action={{ label: 'Se resultater', secondary: true }}
      onOpen={onOpen}
    />
  );
}

/**
 * @param {{
 *   open: any[], active: any[], completed: any[],
 *   isAdmin: boolean, onCreate?: () => void, listHead?: { filterCount?: number }, filterHides?: boolean, onFilterReset?: () => void,
 *   onSignUp: (id: string) => void, onOpen: (id: string) => void,
 *   onContact: () => void,
 * }} props
 */
export function LigaOverview({ open, active, completed, isAdmin, onCreate = undefined, listHead = {}, filterHides = false, onFilterReset = undefined, onSignUp, onOpen, onContact }) {
  const filtered = open.length === 0 && filterHides && !!onFilterReset;
  return (
    <div className="pm-lh pm-kl-grid--solo">
      <KampeListHead
        title={open.length > 0 ? countLabel(open.length, 'åben liga', 'åbne ligaer') : filtered ? 'Ingen ligaer passer' : 'Ingen åbne ligaer lige nu'}
        {...listHead}
      />
      {open.length > 0 ? (
        <div className="pm-kl-days">
          {open.map((item) => (
            <OpenLeagueCard
              key={item.league.id}
              item={item}
              onSignUp={() => onSignUp(item.league.id)}
              onOpen={() => onOpen(item.league.id)}
            />
          ))}
        </div>
      ) : filtered ? (
        <KampeFilterEmpty onReset={onFilterReset} />
      ) : isAdmin && onCreate ? (
        <EmptyState
          copy="Opret den første, så hold kan tilmelde sig."
          primary={{ label: 'Opret liga', onClick: onCreate }}
        />
      ) : (
        <EmptyState
          copy="Ligaer oprettes af PadelMakker. Skriv til os, hvis I vil have en liga i jeres område."
          secondary={{ label: 'Skriv til os', onClick: onContact }}
        />
      )}

      <HelpBox title="Sådan fungerer ligaer" steps={STEPS} />

      {active.length > 0 ? (
        <KampeSection title="I gang">
          {active.map((item) => (
            <ActiveLeagueCard
              key={item.league.id}
              item={item}
              onOpen={() => onOpen(item.league.id)}
            />
          ))}
        </KampeSection>
      ) : null}

      {completed.length > 0 ? (
        <KampeSection title="Spillede ligaer">
          {completed.map((item) => (
            <CompletedLeagueCard
              key={item.league.id}
              item={item}
              onOpen={() => onOpen(item.league.id)}
            />
          ))}
        </KampeSection>
      ) : null}

      {open.length > 0 ? <p className="pm-lh-foot">Ligaer oprettes af PadelMakker.</p> : null}
    </div>
  );
}
