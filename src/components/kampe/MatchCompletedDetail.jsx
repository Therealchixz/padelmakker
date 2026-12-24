import { TrendingDown, TrendingUp } from 'lucide-react';
import { AvatarCircle } from '../AvatarCircle';
import { formatMatchResultScore } from '../../lib/matchResultScore';
import { firstNameOrDeleted, hasDeletedPlayer } from '../../lib/deletedPlayer';

function teamFirstNames(players, currentUserId) {
  if (!players?.length) return '—';
  return players
    .map((p) => {
      if (currentUserId && String(p.user_id) === String(currentUserId)) return 'Dig';
      return firstNameOrDeleted(p.user_name);
    })
    .join(' & ');
}

function countSetsWon(matchResult) {
  let t1 = 0;
  let t2 = 0;
  for (let i = 1; i <= 3; i += 1) {
    const g1 = Number(matchResult[`set${i}_team1`]);
    const g2 = Number(matchResult[`set${i}_team2`]);
    if (!Number.isFinite(g1) || !Number.isFinite(g2) || (g1 === 0 && g2 === 0)) continue;
    if (g1 > g2) t1 += 1;
    else if (g2 > g1) t2 += 1;
  }
  return { t1, t2 };
}

function teamAvgEloChange(players, changesById) {
  // Den slettedes ændring findes ikke mere, så holdets snit ville være forkert.
  if (hasDeletedPlayer(players)) return null;
  const values = (players || [])
    .map((p) => changesById?.[String(p.user_id)])
    .filter((c) => c != null);
  if (!values.length) return null;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

function TeamAvatars({ players, profilesById }) {
  return (
    <div className="pm-kd-avstack">
      {players.slice(0, 2).map((p) => {
        const prof = profilesById[String(p.user_id)];
        return (
          <AvatarCircle
            key={p.id || p.user_id}
            avatar={prof?.avatar || p.user_emoji || '🎾'}
            name={prof?.full_name || p.user_name}
            size={34}
            emojiSize="14px"
          />
        );
      })}
    </div>
  );
}

function EloTeamCard({ label, sublabel, delta }) {
  const isUp = delta == null || delta >= 0;
  return (
    <div className="pm-kd-card pm-kd-elo-card">
      <div className={`pm-kd-feed-ic ${isUp ? 'pm-kd-feed-ic--up' : 'pm-kd-feed-ic--down'}`}>
        {isUp ? <TrendingUp size={16} aria-hidden /> : <TrendingDown size={16} aria-hidden />}
      </div>
      <div className="pm-kd-elo-card-copy">
        <div className="pm-kd-elo-card-title">{label}</div>
        <div className="pm-kd-elo-card-sub">{sublabel}</div>
      </div>
      {delta != null ? (
        <span className={`pm-kd-elo-card-delta ${isUp ? 'pm-kd-elo-card-delta--up' : 'pm-kd-elo-card-delta--down'}`}>
          {delta >= 0 ? '+' : ''}
          {delta}
        </span>
      ) : null}
    </div>
  );
}

export function MatchCompletedDetail({
  matchResult,
  teamStats,
  winnerTeam,
  currentUserId = null,
  profilesById = {},
}) {
  if (!matchResult?.confirmed || !winnerTeam) return null;

  const t1 = teamStats?.t1 || [];
  const t2 = teamStats?.t2 || [];
  const changes = teamStats?.playerEloChangeByUserId || {};
  const sets = countSetsWon(matchResult);
  const scoreDetail = formatMatchResultScore(matchResult);
  const t1AvgChange = teamAvgEloChange(t1, changes);
  const t2AvgChange = teamAvgEloChange(t2, changes);
  const winnerIsT1 = winnerTeam === 1;

  // Var du med, vises DIN ændring (samme tal som ved dit navn under
  // Deltagere) og det andet hold ved navn. Før stod der "Vindere" og
  // "Modstandere" med holdgennemsnit, så man efter et nederlag både var
  // "modstanderen" og så tre forskellige tal for samme kamp.
  const isIn = (players) => Boolean(currentUserId) && players.some((p) => String(p.user_id) === String(currentUserId));
  const myTeamNum = isIn(t1) ? 1 : isIn(t2) ? 2 : null;
  const myChange = myTeamNum ? changes?.[String(currentUserId)] ?? null : null;
  const teamCard = (num) => {
    const players = num === 1 ? t1 : t2;
    const won = (num === 1) === winnerIsT1;
    return {
      key: `t${num}`,
      label: teamFirstNames(players, currentUserId),
      sublabel: `${won ? 'Vandt' : 'Tabte'} · gennemsnit for holdet`,
      delta: num === 1 ? t1AvgChange : t2AvgChange,
    };
  };
  let eloCards;
  if (myTeamNum && myChange != null) {
    const iWon = (myTeamNum === 1) === winnerIsT1;
    eloCards = [
      { key: 'me', label: 'Dig', sublabel: `${iWon ? 'Du vandt' : 'Du tabte'} · din ELO-ændring`, delta: Math.round(myChange) },
      teamCard(myTeamNum === 1 ? 2 : 1),
    ];
  } else {
    // Vinderne først.
    eloCards = winnerIsT1 ? [teamCard(1), teamCard(2)] : [teamCard(2), teamCard(1)];
  }
  eloCards = eloCards.filter((c) => c.delta != null);

  return (
    <>
      <div className="pm-kd-card pm-kd-result-card">
        <span className="pm-kd-tag pm-kd-tag--amber pm-kd-result-badge">Afsluttet</span>
        <div className="pm-kd-vs-row">
          <div className="pm-kd-vs-score">
            <TeamAvatars players={t1} profilesById={profilesById} />
            <b>{teamFirstNames(t1, currentUserId)}</b>
            {winnerIsT1 ? (
              <span className="pm-kd-tag pm-kd-tag--amber pm-kd-winner-tag">Vindere</span>
            ) : null}
          </div>
          <div className="pm-kd-set-score">
            <div className="pm-kd-set-score-big">
              {sets.t1}
              <span className="pm-kd-set-score-sep"> – </span>
              {sets.t2}
            </div>
            <div className="pm-kd-set-score-detail">{scoreDetail}</div>
          </div>
          <div className="pm-kd-vs-score">
            <TeamAvatars players={t2} profilesById={profilesById} />
            <b>{teamFirstNames(t2, currentUserId)}</b>
            {!winnerIsT1 ? (
              <span className="pm-kd-tag pm-kd-tag--amber pm-kd-winner-tag">Vindere</span>
            ) : null}
          </div>
        </div>
      </div>

      {eloCards.length > 0 ? (
        <>
          <div className="pm-kd-section-h">
            <h3>ELO-ændringer</h3>
          </div>
          {eloCards.map((c) => (
            <EloTeamCard key={c.key} label={c.label} sublabel={c.sublabel} delta={c.delta} />
          ))}
        </>
      ) : null}
    </>
  );
}
