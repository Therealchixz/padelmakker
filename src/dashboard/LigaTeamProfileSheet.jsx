import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ChevronRight, UserMinus } from 'lucide-react';
import '../styles/kampdetalje.css';
import '../styles/liga-detalje.css';
import { AvatarCircle } from '../components/AvatarCircle';
import { KampeCreateHeader } from '../components/kampe/KampeRedesignToolbar';
import { MatchDetailActionCard } from '../components/kampe/MatchDetailActionCard';
import { countLabel } from '../lib/danishCount';
import { ligaIsKnockout } from '../lib/ligaDisplayUtils';
import { teamStillIn } from '../lib/ligaRun';
import { leagueDivisionCount, leagueRanking, leagueTeamRank } from '../lib/ligaSchedule';
import { LigaMatchRow, TeamAvatars, pendingTeamLabel, teamHasPlayer } from './LigaParts';
import { LigaTeamChatPanel } from './LigaTeamChatPanel';

/** Hvor mange kampe holdet har vundet eller tabt i træk til sidst: "2 sejre" eller "1 nederlag". */
function streakLabel(played, teamId) {
  const newestFirst = [...played].sort((a, b) => (b.round_number || 0) - (a.round_number || 0));
  if (newestFirst.length === 0) return '';
  const won = newestFirst[0].winner_id === teamId;
  const breakAt = newestFirst.findIndex((m) => (m.winner_id === teamId) !== won);
  const count = breakAt === -1 ? newestFirst.length : breakAt;
  return won ? countLabel(count, 'sejr', 'sejre') : countLabel(count, 'nederlag', 'nederlag');
}

function rankLine(league, teams, matches, team) {
  // I knockout er man enten med eller ude; en plads midt i det hele giver ikke mening.
  if (!league || !['active', 'completed'].includes(league.status) || ligaIsKnockout(league)) return '';
  const place = leagueTeamRank(league, leagueRanking(league, teams, matches), team.id);
  if (!place || team.stopped) return '';
  const division = leagueDivisionCount(league, teams) > 1 ? ` i division ${Number(team.division) || 1}` : '';
  return `Nr. ${place.rank} af ${place.of}${division}`;
}

/** Et holds side i en liga: hvem de er, hvordan det går, deres kampe og chatten med dem. */
export function LigaTeamProfileSheet({
  onClose,
  team,
  league,
  teams = [],
  matches = [],
  onPlayerClick,
  onOpenInMessages,
  userId,
  userName = 'Spiller',
  userAvatar = null,
  canWriteTeamChat = false,
  showToast,
  onWithdraw = null,
  busy = false,
}) {
  const [chatOpen, setChatOpen] = useState(true);
  // "Skriv til …" fører lige ned til chatten; den ligger ellers under holdets kampe.
  const jumpToChat = Boolean(useLocation().state?.holdChat);
  const chatRef = useRef(null);
  useEffect(() => {
    if (jumpToChat) chatRef.current?.scrollIntoView({ block: 'end' });
  }, [jumpToChat]);
  const mine = teamHasPlayer(team, userId);
  const pending = team.status === 'pending';
  const teamsById = Object.fromEntries(teams.map((t) => [t.id, t]));
  const teamMatches = matches
    .filter((m) => m.team1_id === team.id || m.team2_id === team.id)
    .sort((a, b) => (a.round_number || 0) - (b.round_number || 0));
  const played = teamMatches.filter((m) => m.status === 'reported' && m.winner_id);
  const wins = played.filter((m) => m.winner_id === team.id).length;
  const players = [
    { id: team.player1_id, name: team.player1_name, avatar: team.player1_avatar },
    { id: team.player2_id, name: team.player2_name, avatar: team.player2_avatar, pending },
  ];

  return (
    <div className="pm-kampe-v2-detail-page pm-kampe-v2-detail-sheet pm-americano-v2-detail-sheet pm-ld">
      <KampeCreateHeader title="Hold" onBack={onClose} />
      <div className="pm-americano-v2-detail-scroll">
        <div className="pm-kd-card pm-ld-teamcard">
          <TeamAvatars team={team} size={76} />
          <h2 className="pm-kd-title">{team.name}</h2>
          <p className="pm-kd-venue">
            {[league?.name, rankLine(league, teams, matches, team)].filter(Boolean).join(' · ')}
          </p>
          {mine || pending || team.stopped ? (
            <div className="pm-ld-teamcard-tags">
              {mine ? <span className="pm-kd-tag pm-kd-tag--green">Dit hold</span> : null}
              {team.stopped ? <span className="pm-kd-tag pm-kd-tag--navy">Trak sig</span> : null}
              {pending ? <span className="pm-kd-tag pm-kd-tag--amber">{pendingTeamLabel(team, userId)}</span> : null}
            </div>
          ) : null}
        </div>

        {played.length > 0 ? (
          <div className="pm-americano-v2-detail-stats pm-ld-teamstats">
            {[['Vundet', wins], ['Tabt', played.length - wins], ['I træk', streakLabel(played, team.id)]].map(([label, value]) => (
              <div key={label} className="pm-americano-v2-detail-stat">
                <span className="pm-americano-v2-detail-stat-label">{label}</span>
                <span className="pm-americano-v2-detail-stat-value">{value}</span>
              </div>
            ))}
          </div>
        ) : null}

        <div className="pm-kd-section-h"><h3>Spillere</h3></div>
        <div className="pm-kd-team pm-ld-players">
        {players.map((p, i) => (p.id ? (
          <button
            key={p.id}
            type="button"
            className="pm-kd-slot pm-ld-player"
            onClick={() => onPlayerClick?.(p.id, p.name, p.avatar)}
          >
            <AvatarCircle avatar={p.avatar} name={p.name} size={40} emojiSize="17px" />
            <span className="pm-ld-team-copy">
              <b>{p.name}{String(p.id) === String(userId) ? ' (dig)' : ''}</b>
              {p.pending ? <span className="pm-ld-team-players">Har ikke svaret endnu</span> : null}
            </span>
            <ChevronRight size={18} className="pm-kd-action-chevron" aria-hidden />
          </button>
        ) : (
          // En slettet spiller har ingen profil at åbne.
          <div key={`slettet-${i}`} className="pm-kd-slot pm-ld-player is-static">
            <AvatarCircle avatar={null} name={p.name} size={40} emojiSize="17px" />
            <span className="pm-ld-team-copy"><b>{p.name}</b></span>
          </div>
        )))}
        </div>

        {teamMatches.length > 0 ? (
          <>
            <div className="pm-kd-section-h"><h3>Kampe</h3></div>
            <div className="pm-kd-card pm-ld-list">
              {teamMatches.map((m) => (
                <div key={m.id}>
                  <h4 className="pm-ld-list-head">Runde {m.round_number}</h4>
                  <LigaMatchRow match={m} teamsById={teamsById} />
                </div>
              ))}
            </div>
          </>
        ) : null}

        <div className="pm-ld-teamchat" ref={chatRef}>
        <MatchDetailActionCard
          canUseMatchChat
          chatLabel={mine ? 'Chat med de andre hold' : `Chat med ${team.name}`}
          chatOpen={chatOpen}
          onToggleChat={() => setChatOpen((v) => !v)}
          chatPanel={(
            <LigaTeamChatPanel
              teamId={team.id}
              leagueId={league?.id}
              mine={mine}
              userId={userId}
              userName={userName}
              userAvatar={userAvatar}
              canWrite={canWriteTeamChat}
              showToast={showToast}
            />
          )}
          extraAction={canWriteTeamChat ? (
            <button type="button" className="pm-kd-action-btn pm-ld-open-messages" onClick={() => onOpenInMessages(team.id)}>
              Åbn i Beskeder
            </button>
          ) : null}
        />
        </div>
        {onWithdraw && league?.status === 'active' && teamStillIn(team, leagueRanking(league, teams, matches)) ? (
          <button type="button" className="pm-ld-tools-danger pm-ld-withdraw" disabled={busy} onClick={() => onWithdraw(league)}>
            <UserMinus size={15} aria-hidden /> Tag holdet ud af ligaen
          </button>
        ) : null}
      </div>
    </div>
  );
}
