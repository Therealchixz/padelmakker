/**
 * Liga-oversigten i H-stil (prototypen "H · Ligaer", ejeren 17. nov. 2026).
 *
 * Alt står på én side: åbne ligaer med holdpladser og "Tilmeld hold", ligaer i gang,
 * "Sådan foregår det" og afsluttede ligaer.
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
import { KampeEmpty, KampeFilterEmpty, KampeListHead, KampeSection } from '../components/kampe/KampeListParts';
import { countLabel } from '../lib/danishCount';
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

/** En liga med åben tilmelding. Bruges også i listen med alle åbne kampe. */
export function OpenLeagueCard({ item, onSignUp = undefined, onOpen }) {
  const { league, regionLabel, regCount, maxTeams, joined, totalRounds } = item;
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
        totalRounds ? countLabel(totalRounds, 'runde', 'runder') : '',
        regionLabel,
      ])}
      tags={[{ label: 'Liga' }, ...(joined ? [{ label: 'I er med', tone: 'mine' }] : [])]}
      detail={deadline}
      seats={maxTeams ? `${regCount} af ${maxTeams} hold${isFull ? '' : ` · ${seatsLabel(free)}`}` : countLabel(regCount, 'hold', 'hold')}
      seatsTone={isFull ? 'quiet' : 'open'}
      dull={isFull && !joined}
      action={joined || isFull || !onSignUp
        ? { label: 'Se ligaen', secondary: joined || isFull }
        : { label: 'Tilmeld hold', onClick: onSignUp }}
      onOpen={onOpen}
    />
  );
}

function ActiveLeagueCard({ item, onOpen, onSchedule }) {
  const { league, teamCount, regionLabel, totalRounds, myTeamRank } = item;
  const round = league.current_round && totalRounds ? `Runde ${league.current_round} af ${totalRounds}` : '';
  return (
    <LeagueCard
      league={league}
      date={league.start_date}
      meta={joinMeta([round, countLabel(teamCount, 'hold', 'hold'), regionLabel])}
      tags={[{ label: 'I gang', tone: 'live' }, ...(myTeamRank ? [{ label: `I er nr. ${myTeamRank}`, tone: 'mine' }] : [])]}
      action={{ label: 'Se stillingen', secondary: true, onClick: onSchedule }}
      onOpen={onOpen}
    />
  );
}

function CompletedLeagueCard({ item, onOpen, onSchedule }) {
  const { league, regionLabel } = item;
  return (
    <LeagueCard
      league={league}
      date={league.end_date || league.start_date}
      meta={joinMeta([league.end_date ? `Sluttede ${fmtShort(league.end_date)}` : 'Afsluttet', regionLabel])}
      action={{ label: 'Se resultater', secondary: true, onClick: onSchedule }}
      onOpen={onOpen}
    />
  );
}

/**
 * @param {{
 *   open: any[], active: any[], completed: any[],
 *   isAdmin: boolean, onCreate?: () => void, listHead?: { filterCount?: number }, onFilterReset?: () => void,
 *   onSignUp: (id: string) => void, onOpen: (id: string) => void,
 *   onSchedule: (id: string) => void, onContact: () => void,
 * }} props
 */
export function LigaOverview({ open, active, completed, isAdmin, onCreate = undefined, listHead = {}, onFilterReset = undefined, onSignUp, onOpen, onSchedule, onContact }) {
  const filtered = open.length === 0 && (listHead.filterCount ?? 0) > 0 && !!onFilterReset;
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
        <KampeEmpty
          copy="Opret den første, så hold kan tilmelde sig."
          primary={{ label: 'Opret liga', onClick: onCreate }}
        />
      ) : (
        <KampeEmpty
          copy="Ligaer oprettes af PadelMakker. Skriv til os, hvis I vil have en liga i jeres område."
          secondary={{ label: 'Skriv til os', onClick: onContact }}
        />
      )}

      {active.length > 0 ? (
        <KampeSection title="I gang">
          {active.map((item) => (
            <ActiveLeagueCard
              key={item.league.id}
              item={item}
              onOpen={() => onOpen(item.league.id)}
              onSchedule={() => onSchedule(item.league.id)}
            />
          ))}
        </KampeSection>
      ) : null}

      <section className="pm-lh-how" aria-labelledby="pm-lh-how-title">
        <h2 id="pm-lh-how-title">Sådan foregår det</h2>
        <ol>
          {STEPS.map((text, i) => (
            <li key={i}><span aria-hidden>{i + 1}</span>{text}</li>
          ))}
        </ol>
      </section>

      {completed.length > 0 ? (
        <KampeSection title="Afsluttede">
          {completed.map((item) => (
            <CompletedLeagueCard
              key={item.league.id}
              item={item}
              onOpen={() => onOpen(item.league.id)}
              onSchedule={() => onSchedule(item.league.id)}
            />
          ))}
        </KampeSection>
      ) : null}

      {open.length > 0 ? <p className="pm-lh-foot">Ligaer oprettes af PadelMakker.</p> : null}
    </div>
  );
}
