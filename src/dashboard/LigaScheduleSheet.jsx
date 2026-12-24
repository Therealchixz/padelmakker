import '../styles/kampdetalje.css';
import '../styles/liga-detalje.css';
import { KampeCreateHeader } from '../components/kampe/KampeRedesignToolbar';
import { EmptyState } from '../components/ScreenState';
import { countLabel } from '../lib/danishCount';
import { ligaIsKnockout } from '../lib/ligaDisplayUtils';
import { leagueDivisionCount } from '../lib/ligaSchedule';
import { LigaMatchRow } from './LigaParts';

function roundStatus({ round, currentRound, matches, completed }) {
  const pending = matches.filter((m) => m.status !== 'reported').length;
  if (matches.length > 0 && pending === 0) return { label: 'Spillet', tone: 'green' };
  if (completed) return { label: 'Ikke spillet færdig', tone: 'navy' };
  if (round === currentRound) return { label: `${countLabel(pending, 'kamp', 'kampe')} mangler`, tone: 'amber' };
  return { label: 'Kommer', tone: 'navy' };
}

/** Alle ligaens kampe, runde for runde. */
export function LigaScheduleSheet({ onClose, league, teams, matches, myTeam }) {
  const teamsById = Object.fromEntries(teams.map((t) => [t.id, t]));
  const completed = league.status === 'completed';
  const currentRound = Number(league.current_round) || 0;
  const lastRound = Math.max(completed ? 0 : Number(league.total_rounds) || 0, currentRound, ...matches.map((m) => m.round_number));
  const rounds = Array.from({ length: lastRound }, (_, i) => i + 1);
  const divided = leagueDivisionCount(league, teams) > 1;
  const divisionOf = (match) => Number(teamsById[match.team1_id]?.division) || 1;

  return (
    <div className="pm-kampe-v2-detail-page pm-kampe-v2-detail-sheet pm-americano-v2-detail-sheet pm-ld">
      <KampeCreateHeader title={completed ? 'Alle kampe' : 'Kampplan'} onBack={onClose} />
      <div className="pm-americano-v2-detail-scroll">
        <h2 className="pm-kd-title pm-ld-page-title">{league.name}</h2>
        {!completed && rounds.length > 0 ? (
          <p className="pm-kd-next-step pm-ld-plan-lead">I aftaler selv tid og bane med det andet hold.</p>
        ) : null}

        {rounds.length === 0 ? (
          <EmptyState title="Kampplanen er ikke klar endnu" copy="Den kommer, når ligaen starter." />
        ) : null}

        {rounds.map((round) => {
          const roundMatches = matches.filter((m) => m.round_number === round);
          const status = roundStatus({ round, currentRound, matches: roundMatches, completed });
          const divisions = divided ? [...new Set(roundMatches.map(divisionOf))].sort((a, b) => a - b) : [null];
          return (
            <section key={round} aria-label={`Runde ${round}`}>
              <div className="pm-kd-section-h">
                <h3>Runde {round}</h3>
                <span className={`pm-kd-tag pm-kd-tag--${status.tone}`}>{status.label}</span>
              </div>
              {roundMatches.length === 0 ? (
                <p className="pm-kd-about">
                  {ligaIsKnockout(league) ? 'Vinderne går videre hertil.' : 'Kampene kommer, når runden før er spillet.'}
                </p>
              ) : (
                <div className="pm-kd-card pm-ld-list">
                  {divisions.map((division) => (
                    <div key={division ?? 'alle'}>
                      {division ? <h4 className="pm-ld-list-head">Division {division}</h4> : null}
                      {roundMatches
                        .filter((m) => division == null || divisionOf(m) === division)
                        .map((m) => <LigaMatchRow key={m.id} match={m} teamsById={teamsById} myTeamId={myTeam?.id} />)}
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
