/**
 * De små dele, som liga-, hold- og kampplansiden deler, så et hold og en kamp ser ens ud alle
 * tre steder (ejeren 23. dec. 2026: liga skal ligne 2v2 og Americano).
 */
import { ChevronRight } from 'lucide-react';
import { AvatarCircle } from '../components/AvatarCircle';
import { CreatorTag } from '../components/kampe/CreatorTag';
import { firstNameOrDeleted } from '../lib/deletedPlayer';
import { groupByDivision, leagueScoreFrom } from '../lib/ligaStandings';
import '../styles/kampdetalje.css';
import '../styles/liga-detalje.css';

const same = (a, b) => a != null && b != null && String(a) === String(b);

/** Holdets to profilbilleder, der overlapper hinanden. */
export function TeamAvatars({ team, size = 38 }) {
  return (
    <span className="pm-ld-avs" aria-hidden>
      {[1, 2].map((n) => (
        <AvatarCircle
          key={n}
          avatar={team?.[`player${n}_avatar`]}
          name={team?.[`player${n}_name`]}
          size={size}
          emojiSize={`${Math.round(size * 0.42)}px`}
        />
      ))}
    </span>
  );
}

/** "Dig og Jonas Kvist" (én selv først). */
export function teamPlayersLabel(team, userId, { firstNames = false } = {}) {
  const short = (name) => (firstNames ? firstNameOrDeleted(name) : name || '?');
  const names = [1, 2].map((n) => (same(team?.[`player${n}_id`], userId) ? 'Dig' : short(team?.[`player${n}_name`])));
  if (names[1] === 'Dig') names.reverse();
  return names.join(' og ');
}

/** Den, der er spurgt som makker, er altid spiller 2. */
export function pendingTeamLabel(team, userId) {
  return same(team?.player2_id, userId) ? 'Venter på dit svar' : 'Venter på svar fra makkeren';
}

export const teamHasPlayer = (team, userId) => same(team?.player1_id, userId) || same(team?.player2_id, userId);

/** Et hold i listen over tilmeldte. */
export function TeamRow({ team, userId, creatorId, onOpen, onKick = null, kickBusy = false }) {
  const pending = team.status === 'pending';
  return (
    <div className="pm-ld-team">
      <button type="button" className="pm-kd-slot pm-ld-team-main" onClick={() => onOpen(team)}>
        <TeamAvatars team={team} />
        <span className="pm-ld-team-copy">
          <b>{team.name}</b>
          <span className="pm-ld-team-players">
            {teamPlayersLabel(team, userId)}
            {teamHasPlayer(team, creatorId) ? <CreatorTag /> : null}
          </span>
          {pending ? <span className="pm-kd-tag pm-kd-tag--amber">{pendingTeamLabel(team, userId)}</span> : null}
        </span>
        <ChevronRight size={18} className="pm-kd-action-chevron" aria-hidden />
      </button>
      {onKick ? (
        <button type="button" className="pm-ld-kick" onClick={() => onKick(team)} disabled={kickBusy}>
          Fjern
        </button>
      ) : null}
    </div>
  );
}

/**
 * En kamp i kampplanen: holdene under hinanden med partierne pr. sæt til højre, som på en
 * resultattavle. Vinderen står med fed.
 */
export function LigaMatchRow({ match, teamsById, myTeamId = null }) {
  const t1 = teamsById[match.team1_id];
  const t2 = match.team2_id ? teamsById[match.team2_id] : null;
  const mine = same(match.team1_id, myTeamId) || same(match.team2_id, myTeamId);
  const name = (team) => team?.name || 'Hold';

  if (!match.team2_id) {
    return (
      <div className={`pm-ld-match${mine ? ' pm-ld-match--mine' : ''}`}>
        <div className="pm-ld-match-line pm-ld-match-line--won"><span>{name(t1)}</span></div>
        <p className="pm-ld-match-note">Sidder over i denne runde. Det tæller som en sejr.</p>
      </div>
    );
  }

  const played = match.status === 'reported';
  const oneWon = played && same(match.winner_id, match.team1_id);
  const loser = oneWon ? t2 : t1;
  const { sets } = played ? leagueScoreFrom(match.score_text, oneWon) : { sets: [] };
  const line = (team, side, won) => (
    <div className={`pm-ld-match-line${won ? ' pm-ld-match-line--won' : ''}`}>
      <span>{name(team)}</span>
      {sets.map((set, i) => <i key={i} className={set[side] > set[1 - side] ? 'is-won' : ''}>{set[side]}</i>)}
      {played && sets.length === 0 && won ? <em>Vandt</em> : null}
    </div>
  );
  return (
    <div className={`pm-ld-match${mine ? ' pm-ld-match--mine' : ''}`}>
      {line(t1, 0, oneWon)}
      {line(t2, 1, played && !oneWon)}
      {played ? null : <p className="pm-ld-match-note">Ikke spillet endnu</p>}
      {played && sets.length === 0 ? (
        <p className="pm-ld-match-note">{loser?.stopped ? `${name(loser)} trak sig.` : 'Blev ikke spillet.'}</p>
      ) : null}
    </div>
  );
}

function StandingsTable({ rows, myTeamId, onTeam, knockout, completed }) {
  return (
    <div className={`pm-ld-table${knockout ? ' pm-ld-table--ko' : ''}`}>
      <div className="pm-ld-table-head">
        <span className="pm-sr-only">Plads</span>
        <span>Hold</span>
        <span>V–T</span>
        {knockout ? <span>Status</span> : <><span>Diff</span><span>Point</span></>}
      </div>
      {rows.map((t, index) => {
        const mine = same(t.id, myTeamId);
        return (
          <button
            key={t.id}
            type="button"
            className={`pm-ld-table-row${mine ? ' pm-ld-table-row--mine' : ''}`}
            onClick={() => onTeam(t)}
          >
            <span className="pm-ld-rank">{index + 1}</span>
            <span className="pm-ld-table-name"><b>{t.name}</b>{mine ? <small>Jer</small> : null}{t.stopped ? <i>Trak sig</i> : null}</span>
            <span>{t.wins}–{t.losses}</span>
            {knockout ? (
              <span className={t.out ? 'is-out' : 'is-in'}>{t.out ? 'Ude' : completed ? 'Vandt' : 'Med'}</span>
            ) : (
              <>
                <span>{t.gameDiff > 0 ? '+' : ''}{t.gameDiff}</span>
                <b className="pm-ld-points">{t.points}</b>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Stillingen, delt op efter division. Man trykker på et hold for at se det. */
export function LigaStandings({ standings, myTeamId, numDivisions = 1, onTeam, knockout = false, completed = false }) {
  const groups = Number(numDivisions) > 1 ? groupByDivision(standings) : [[0, standings]];
  return (
    <>
      {groups.map(([division, rows]) => (
        <div key={division} className="pm-ld-standings">
          {division ? <h4>Division {division}</h4> : null}
          <StandingsTable rows={rows} myTeamId={myTeamId} onTeam={onTeam} knockout={knockout} completed={completed} />
        </div>
      ))}
      <p className="pm-ld-caption">
        V–T er vundne og tabte kampe.{knockout ? '' : ' Diff er forskellen i vundne og tabte partier.'}
      </p>
    </>
  );
}
