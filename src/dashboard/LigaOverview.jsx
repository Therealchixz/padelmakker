/**
 * Liga-oversigten i H-stil (prototypen "H · Ligaer", ejeren 17. nov. 2026).
 *
 * I stedet for tre faner (Tilmelding · Aktiv · Afsluttede) vises alt på én side:
 * åbne ligaer med holdpladser og "Tilmeld dit hold", derunder "Sådan foregår det",
 * ligaer i gang og afsluttede ligaer.
 *
 * Ligaerne vises med samme slags kort som 2v2-kampe og Americano (EventListCard),
 * så de tre faner på Kampe ser ens ud (ejeren 16. dec. 2026).
 *
 * Kun rigtige tal: ligaer har ikke et niveau-spænd i databasen, så prototypens
 * niveau-spaendet og "passer til dit niveau" fra prototypen vises ikke.
 */
import { DateTime } from 'luxon';
import {
  EventListCard,
  ListCardCta,
  ListRosterCount,
  ListSlots,
} from '../components/kampe/EventListCard';
import '../styles/liga-h.css';

const STEPS = [
  'Vælg en makker, og tilmeld jer som hold.',
  'Hver runde får I en modstander og aftaler selv tid og bane.',
  'Resultaterne tæller i ligaens stilling.',
];

function fmtDay(value) {
  if (!value) return '';
  const d = DateTime.fromISO(String(value).slice(0, 10), { locale: 'da' });
  return d.isValid ? d.toFormat('ccc d. LLL') : '';
}

function fmtShort(value) {
  if (!value) return '';
  const d = DateTime.fromISO(String(value).slice(0, 10), { locale: 'da' });
  return d.isValid ? d.toFormat('d. LLL') : '';
}

/** "7 runder" med fast mellemrum, så tal og ord ikke deles på to linjer. */
function plural(n, one, many) {
  return `${n}\u00A0${n === 1 ? one : many}`;
}

function OpenLeagueCard({ item, onSignUp, onOpen }) {
  const { league, regionLabel, regCount, maxTeams, joined, totalRounds } = item;
  const free = maxTeams ? Math.max(0, maxTeams - regCount) : null;
  const isFull = free === 0;
  const when = [
    league.start_date ? `Start ${fmtDay(league.start_date)}` : null,
    totalRounds ? plural(totalRounds, 'runde', 'runder') : null,
  ].filter(Boolean).join(' · ');
  const deadline = league.registration_deadline ? `Tilmelding senest ${fmtShort(league.registration_deadline)}` : '';
  const badge = joined
    ? { label: 'Tilmeldt', tone: 'green' }
    : isFull
      ? { label: 'Fuld', tone: 'full' }
      : free === 1
        ? { label: '1 plads', tone: 'warm' }
        : { label: 'Åben', tone: 'open' };

  return (
    <EventListCard
      id={`pm-liga-${league.id}`}
      date={league.start_date}
      title={league.name}
      meta={(
        <>
          {when ? <span>{when}</span> : null}
          {regionLabel ? <span className="pm-kampe-v2-list-meta-place">{regionLabel}</span> : null}
        </>
      )}
      chips={[{ label: '2 spillere pr. hold', tone: 'neutral' }]}
      badge={badge}
      note={deadline && !joined && !isFull ? deadline : null}
      ariaLabel={`Åbn liga: ${league.name}`}
      onClick={onOpen}
      style={{ scrollMarginTop: '88px' }}
    >
      <div className="pm-kampe-v2-list-card-bottom pm-kampe-v2-list-card-bottom--open">
        <div className="pm-kampe-v2-list-roster">
          {maxTeams ? (
            <ListSlots
              taken={regCount}
              max={maxTeams}
              mine={joined ? 1 : 0}
              label={`${regCount} af ${maxTeams} holdpladser taget${joined ? ', heraf jeres' : ''}`}
            />
          ) : null}
          <ListRosterCount filled={regCount} max={maxTeams || 0} unit="hold" full={isFull && !joined} />
        </div>
        {joined || isFull ? (
          <ListCardCta secondary label="Se ligaen" />
        ) : (
          <ListCardCta label="Tilmeld dit hold" onClick={onSignUp} />
        )}
      </div>
    </EventListCard>
  );
}

function ActiveLeagueCard({ item, onOpen, onSchedule }) {
  const { league, teamCount, regionLabel, totalRounds, myTeamRank } = item;
  const round = league.current_round && totalRounds ? `Runde ${league.current_round} af ${totalRounds}` : 'I gang';
  return (
    <EventListCard
      id={`pm-liga-${league.id}`}
      date={league.start_date}
      title={league.name}
      meta={(
        <>
          <span>{round} · {plural(teamCount, 'hold', 'hold')}</span>
          {regionLabel ? <span className="pm-kampe-v2-list-meta-place">{regionLabel}</span> : null}
        </>
      )}
      chips={myTeamRank ? [{ label: `I er nr. ${myTeamRank}`, tone: 'neutral' }] : []}
      badge={{ label: 'I gang', tone: 'green' }}
      ariaLabel={`Åbn liga: ${league.name}`}
      onClick={onOpen}
      style={{ scrollMarginTop: '88px' }}
    >
      <div className="pm-kampe-v2-list-card-bottom pm-kampe-v2-list-card-bottom--open">
        <ListCardCta secondary label="Se stillingen" onClick={onSchedule} />
      </div>
    </EventListCard>
  );
}

function CompletedLeagueCard({ item, onOpen, onSchedule }) {
  const { league, regionLabel } = item;
  return (
    <EventListCard
      id={`pm-liga-${league.id}`}
      date={league.end_date || league.start_date}
      title={league.name}
      meta={(
        <>
          <span>{league.end_date ? `Sluttede ${fmtShort(league.end_date)}` : 'Afsluttet'}</span>
          {regionLabel ? <span className="pm-kampe-v2-list-meta-place">{regionLabel}</span> : null}
        </>
      )}
      badge={{ label: 'Afsluttet', tone: 'warm' }}
      ariaLabel={`Åbn liga: ${league.name}`}
      onClick={onOpen}
      style={{ scrollMarginTop: '88px' }}
    >
      <div className="pm-kampe-v2-list-card-bottom pm-kampe-v2-list-card-bottom--open">
        <ListCardCta secondary label="Se resultater →" onClick={onSchedule} />
      </div>
    </EventListCard>
  );
}

/**
 * @param {{
 *   open: any[], active: any[], completed: any[],
 *   isAdmin: boolean, emptyAdminHint?: string,
 *   onSignUp: (id: string) => void, onOpen: (id: string) => void,
 *   onSchedule: (id: string) => void, onContact: () => void,
 * }} props
 */
export function LigaOverview({ open, active, completed, isAdmin, emptyAdminHint, onSignUp, onOpen, onSchedule, onContact }) {
  return (
    <div className="pm-lh">
      {open.length > 0 ? (
        <div className="pm-kampe-v2-list">
          {open.map((item) => (
            <OpenLeagueCard
              key={item.league.id}
              item={item}
              onSignUp={() => onSignUp(item.league.id)}
              onOpen={() => onOpen(item.league.id)}
            />
          ))}
        </div>
      ) : (
        <section className="pm-lh-empty">
          <h2>Ingen åbne ligaer lige nu</h2>
          {isAdmin ? (
            <p>{emptyAdminHint}</p>
          ) : (
            <>
              <p>Ligaer oprettes af PadelMakker. Skriv til os, hvis I vil have en liga i jeres område.</p>
              <button type="button" className="pm-lh-empty-btn" onClick={onContact}>Skriv til os</button>
            </>
          )}
        </section>
      )}

      <section className="pm-lh-how" aria-labelledby="pm-lh-how-title">
        <h2 id="pm-lh-how-title">Sådan foregår det</h2>
        <ol>
          {STEPS.map((text, i) => (
            <li key={i}><span aria-hidden>{i + 1}</span>{text}</li>
          ))}
        </ol>
      </section>

      {active.length > 0 ? (
        <section className="pm-lh-list" aria-labelledby="pm-lh-active-title">
          <h2 id="pm-lh-active-title" className="pm-lh-list-title">I gang</h2>
          <div className="pm-kampe-v2-list">
            {active.map((item) => (
              <ActiveLeagueCard
                key={item.league.id}
                item={item}
                onOpen={() => onOpen(item.league.id)}
                onSchedule={() => onSchedule(item.league.id)}
              />
            ))}
          </div>
        </section>
      ) : null}

      {completed.length > 0 ? (
        <section className="pm-lh-list" aria-labelledby="pm-lh-done-title">
          <h2 id="pm-lh-done-title" className="pm-lh-list-title">Afsluttede</h2>
          <div className="pm-kampe-v2-list">
            {completed.map((item) => (
              <CompletedLeagueCard
                key={item.league.id}
                item={item}
                onOpen={() => onOpen(item.league.id)}
                onSchedule={() => onSchedule(item.league.id)}
              />
            ))}
          </div>
        </section>
      ) : null}

      <p className="pm-lh-foot">Ligaer oprettes af PadelMakker.</p>
    </div>
  );
}
