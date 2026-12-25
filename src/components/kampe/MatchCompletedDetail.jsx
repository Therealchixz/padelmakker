import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { AvatarCircle } from '../AvatarCircle';
import { formatMatchResultScore } from '../../lib/matchResultScore';
import { hasDeletedPlayer } from '../../lib/deletedPlayer';
import { teamFirstNames } from '../../lib/matchTeams';
import { padelSetLeader } from '../../lib/padelSetRules';

/** Stillingen i sæt. Nåede ingen at vinde et sæt, er det partierne, der tæller: "3 – 3". */
function countSetsWon(matchResult) {
  let t1 = 0;
  let t2 = 0;
  let level = null;
  for (let i = 1; i <= 3; i += 1) {
    const g1 = Number(matchResult[`set${i}_team1`]);
    const g2 = Number(matchResult[`set${i}_team2`]);
    if (!Number.isFinite(g1) || !Number.isFinite(g2) || (g1 === 0 && g2 === 0)) continue;
    const leader = padelSetLeader({
      gamesTeam1: g1, gamesTeam2: g2, tiebreakTeam1: matchResult[`set${i}_tb1`], tiebreakTeam2: matchResult[`set${i}_tb2`],
    });
    if (leader === 'team1') t1 += 1;
    else if (leader === 'team2') t2 += 1;
    else level = { t1: g1, t2: g2, games: true };
  }
  return t1 + t2 === 0 && level ? level : { t1, t2 };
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
  const way = !delta ? 'even' : delta > 0 ? 'up' : 'down';
  const Icon = { even: Minus, up: TrendingUp, down: TrendingDown }[way];
  return (
    <div className="pm-kd-card pm-kd-elo-card">
      <div className={`pm-kd-feed-ic pm-kd-feed-ic--${way}`}>
        <Icon size={16} aria-hidden />
      </div>
      <div className="pm-kd-elo-card-copy">
        <div className="pm-kd-elo-card-title">{label}</div>
        <div className="pm-kd-elo-card-sub">{sublabel}</div>
      </div>
      {delta != null ? (
        <span className={`pm-kd-elo-card-delta pm-kd-elo-card-delta--${way}`}>
          {delta > 0 ? '+' : ''}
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
  const everyone = [...t1, ...t2];
  const changes = teamStats?.playerEloChangeByUserId || {};
  const sets = countSetsWon(matchResult);
  // Linjen maa kun knaekke mellem to saet, ikke midt i "7-6 (TB 7-5)".
  const scoreDetail = formatMatchResultScore(matchResult).replace(/ (?=\(TB)|(?<=\(TB) /g, '\u00a0');
  const t1AvgChange = teamAvgEloChange(t1, changes);
  const t2AvgChange = teamAvgEloChange(t2, changes);
  const draw = winnerTeam === 'draw';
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
      label: teamFirstNames(players, '—', everyone, currentUserId),
      sublabel: `${draw ? 'Uafgjort' : won ? 'Vandt' : 'Tabte'} · gennemsnit for holdet`,
      delta: num === 1 ? t1AvgChange : t2AvgChange,
    };
  };
  let eloCards;
  if (myTeamNum && myChange != null) {
    const iWon = (myTeamNum === 1) === winnerIsT1;
    eloCards = [
      { key: 'me', label: 'Dig', sublabel: `${draw ? 'Uafgjort' : iWon ? 'Du vandt' : 'Du tabte'} · din ELO-ændring`, delta: Math.round(myChange) },
      teamCard(myTeamNum === 1 ? 2 : 1),
    ];
  } else {
    // Vinderne først.
    eloCards = winnerIsT1 || draw ? [teamCard(1), teamCard(2)] : [teamCard(2), teamCard(1)];
  }
  eloCards = eloCards.filter((c) => c.delta != null);

  return (
    <>
      <div className="pm-kd-card pm-kd-result-card">
        <span className="pm-kd-tag pm-kd-tag--amber pm-kd-result-badge">{draw ? 'Uafgjort' : 'Afsluttet'}</span>
        <div className="pm-kd-vs-row">
          <div className="pm-kd-vs-score">
            <TeamAvatars players={t1} profilesById={profilesById} />
            <b>{teamFirstNames(t1, '—', everyone, currentUserId)}</b>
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
            {sets.games ? null : <div className="pm-kd-set-score-detail">{scoreDetail}</div>}
          </div>
          <div className="pm-kd-vs-score">
            <TeamAvatars players={t2} profilesById={profilesById} />
            <b>{teamFirstNames(t2, '—', everyone, currentUserId)}</b>
            {winnerTeam === 2 ? (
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
