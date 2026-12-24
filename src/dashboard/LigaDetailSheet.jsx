/**
 * Rammen om en ligas side: den samme top som 2v2 og Americano (EventDetailHero) og tre små
 * tal. Resten kommer fra LigaSelectedDetail.
 */
import '../styles/kampdetalje.css';
import '../styles/liga-detalje.css';
import { EventDetailHero } from '../components/kampe/EventDetailHero';
import { KampeCreateHeader } from '../components/kampe/KampeRedesignToolbar';
import { countLabel } from '../lib/danishCount';
import { leagueEndedOn, ligaMatchSystemLabel, shortLigaDate } from '../lib/ligaDisplayUtils';
import { leagueDivisionCount, plannedLigaRounds } from '../lib/ligaSchedule';

/** Holdene på banen: din kamp i runden, når ligaen er i gang, ellers de første to hold. */
function courtTeams({ league, teams, matches, myTeam }) {
  if (league.status !== 'active') return teams.slice(0, 2);
  const now = matches.filter((m) => m.round_number === league.current_round && m.team2_id);
  const pick = now.find((m) => myTeam && (m.team1_id === myTeam.id || m.team2_id === myTeam.id)) || now[0];
  if (!pick) return teams.slice(0, 2);
  return [pick.team1_id, pick.team2_id].map((id) => teams.find((t) => t.id === id)).filter(Boolean);
}

function heroStatus({ league, teamCount, rounds }) {
  if (league.status === 'completed') return { label: 'Afsluttet', tone: 'closed' };
  if (league.status === 'active') {
    return { label: league.current_round && rounds ? `LIVE · Runde ${league.current_round}/${rounds}` : 'LIVE', tone: 'live' };
  }
  const max = Number(league.max_teams) || 0;
  if (!max) return { label: 'Åben', tone: 'open' };
  const free = Math.max(0, max - teamCount);
  return free === 0 ? { label: 'Fuld', tone: 'full' } : { label: countLabel(free, 'ledig', 'ledige'), tone: 'open' };
}

function statBoxes({ league, teamCount, matches, planned }) {
  if (league.status === 'active') {
    const now = matches.filter((m) => m.round_number === league.current_round);
    return [
      ['Runde', planned ? `${league.current_round || 1} af ${planned.rounds}` : String(league.current_round || 1)],
      ['Spillet i runden', `${now.filter((m) => m.status === 'reported').length} af ${now.length}`],
      ['Slutter', shortLigaDate(league.end_date)],
    ];
  }
  if (league.status === 'completed') {
    return [
      ['Hold', String(teamCount)],
      planned && ['Runder', String(planned.rounds)],
      ['Sluttede', shortLigaDate(leagueEndedOn(league))],
    ].filter(Boolean);
  }
  return [
    league.registration_deadline && ['Tilmeld senest', shortLigaDate(league.registration_deadline)],
    ['Starter', shortLigaDate(league.start_date)],
    planned && ['Runder', planned.upTo ? `Op til ${planned.rounds}` : String(planned.rounds)],
    ['Slutter', shortLigaDate(league.end_date)],
  ].filter(Boolean).slice(0, 3);
}

/**
 * @param {{
 *   onClose: () => void, league: any, regionLabel?: string, teams?: any[], matches?: any[], myTeam?: any,
 *   children: import('react').ReactNode,
 * }} props
 */
export function LigaDetailSheet({ onClose, league, regionLabel = '', teams = [], matches = [], myTeam = null, children }) {
  if (!league) return null;
  const planned = plannedLigaRounds(league);
  const divisions = leagueDivisionCount(league, teams);
  const players = courtTeams({ league, teams, matches, myTeam }).flatMap((t) => [
    { name: t.player1_name, avatar: t.player1_avatar },
    { name: t.player2_name, avatar: t.player2_avatar },
  ]);
  const season = [league.start_date, league.end_date].filter(Boolean).map(shortLigaDate).join(' – ');

  return (
    <div className="pm-kampe-v2-detail-page pm-kampe-v2-detail-sheet pm-americano-v2-detail-sheet pm-ld">
      <KampeCreateHeader title="Liga" onBack={onClose} />
      <div className="pm-americano-v2-detail-scroll">
        <EventDetailHero
          typeLabel="Liga"
          levelLabel={ligaMatchSystemLabel(league.match_system)}
          status={heroStatus({ league, teamCount: teams.length, rounds: planned?.rounds })}
          dateHeadline={league.name}
          venue={[regionLabel, season].filter(Boolean).join(' · ')}
          region={regionLabel}
          tags={[
            { label: 'Gratis', tone: 'green' },
            ...(divisions > 1 ? [{ label: `${divisions} divisioner` }] : []),
          ]}
          players={[0, 1, 2, 3].map((i) => players[i] || null)}
        />

        <div className="pm-americano-v2-detail-stats">
          {statBoxes({ league, teamCount: teams.length, matches, planned }).map(([label, value]) => (
            <div key={label} className="pm-americano-v2-detail-stat">
              <span className="pm-americano-v2-detail-stat-label">{label}</span>
              <span className="pm-americano-v2-detail-stat-value">{value}</span>
            </div>
          ))}
        </div>

        {children}
      </div>
    </div>
  );
}
