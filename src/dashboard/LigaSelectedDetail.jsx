import { useState } from 'react';
import { Flag, MessageCircle, Play, Plus, RotateCcw, Trash2, Trophy, UserMinus } from 'lucide-react';
import { AppModal } from '../components/AppModal';
import PadelMatchResultInput from '../components/PadelMatchResultInput';
import { ReportResultErrorButton } from '../components/ReportResultErrorButton';
import { HelpBox } from '../components/ScreenState';
import { MatchDetailActionCard } from '../components/kampe/MatchDetailActionCard';
import { OpretterKort, OpretterLinje } from '../components/kampe/OpretterKort';
import { countLabel } from '../lib/danishCount';
import { ligaIsKnockout, ligaIsRoundRobin, ligaIsSwiss } from '../lib/ligaDisplayUtils';
import { correctableLeagueMatch, teamStillIn, winnerFirstScore } from '../lib/ligaRun';
import { leagueDivisionCount } from '../lib/ligaSchedule';
import { groupByDivision, leagueMatchToPadelResult, leagueScoreFrom } from '../lib/ligaStandings';
import { completionMsForLeague } from '../lib/resultErrorReports';
import { LigaMatchRow, LigaStandings, TeamAvatars, TeamRow, teamHasPlayer, teamPlayersLabel } from './LigaParts';

const TABLE = 'I stillingen er V–T vundne og tabte kampe, og Diff er forskellen på vundne og tabte partier.';
const NEXT_ROUND = 'Når alle kampe i runden har et resultat, kommer næste runde af sig selv. Ligaen slutter efter den sidste.';
const WITHDRAW = 'Trækker et hold sig, tæller de kampe, det mangler, som sejre til de andre hold.';

const swissRules = ({ points_win: win, points_draw: draw, points_loss: loss }) => [
  'Alle hold spiller én kamp i hver runde. Ingen ryger ud.',
  'I møder hold, der har klaret sig nogenlunde lige så godt som jer. Jo flere runder, jo mere præcis bliver stillingen.',
  'To hold møder aldrig hinanden mere end én gang.',
  `En sejr giver ${win ?? 3} point. Taber I i tiebreak (7-6), får I ${draw ?? 1} point. Et klart nederlag giver ${loss ?? 0}.`,
  'Står to hold lige, afgør forskellen i vundne og tabte partier.',
  'Antallet af runder sættes, når ligaen starter. Den kan slutte før, hvis alle har mødt hinanden.',
  'I spiller bedst af 3 sæt. Skriv scoren for hvert sæt: 6-0 til 6-4, 7-5 eller 7-6.',
  NEXT_ROUND,
  'Er I et ulige antal hold, sidder ét hold over. Det tæller som en sejr.',
  TABLE,
  WITHDRAW,
];

const RR_RULES = [
  'Hvert hold møder alle andre hold én gang.',
  'Hele kampplanen er klar fra start.',
  'Er I et ulige antal hold, sidder ét hold over i hver runde.',
  TABLE,
  NEXT_ROUND,
  WITHDRAW,
];

const KO_RULES = [
  'Taber I, er I ude. Kun vinderne går videre til næste runde.',
  'De stærkeste hold sættes først og kan gå direkte videre fra runde 1.',
  'Når alle kampe i runden har et resultat, kommer næste runde af sig selv. Ligaen slutter, når finalen er spillet.',
  'Trækker et hold sig, går modstanderen videre.',
];

/** Reglerne for ligaens kampsystem, foldet sammen som de andre "Sådan fungerer …". */
export function LigaMatchSystemRulesBox({ league }) {
  if (ligaIsKnockout(league)) return <HelpBox title="Sådan fungerer knockout" steps={KO_RULES} />;
  if (ligaIsRoundRobin(league)) return <HelpBox title="Sådan fungerer alle mod alle" steps={RR_RULES} />;
  if (ligaIsSwiss(league)) return <HelpBox title="Sådan fungerer ligaen" steps={swissRules(league)} />;
  return null;
}

function SectionHead({ title, children = null }) {
  return (
    <div className="pm-kd-section-h">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

/** Beskrivelsen, særlige regler og hvem der holder ligaen. */
function AboutLeague({ league, creatorLabel, creatorInTeams }) {
  const by = creatorLabel && !creatorInTeams ? `Oprettet af ${creatorLabel}` : '';
  const notes = String(league.rules_notes || '').trim();
  if (!league.description && !notes && !by) return null;
  return (
    <>
      <SectionHead title="Om ligaen" />
      {league.description ? <p className="pm-kd-about">{league.description}</p> : null}
      {notes ? <p className="pm-kd-about pm-ld-about-more"><b>Særlige regler:</b> {notes}</p> : null}
      {by ? <p className="pm-kd-about pm-ld-about-more">{by}</p> : null}
    </>
  );
}

/** "Slet liga" hos opretteren under tilmelding og altid hos admin. */
function DeleteLeagueLine({ onClick, disabled }) {
  return <OpretterLinje icon={Trash2} danger onClick={onClick} disabled={disabled}>Slet liga</OpretterLinje>;
}

/** Er der plads, siger den ledige linje og "Del ligaen" det allerede. */
function registrationNextStep({ joined, isFull }) {
  if (joined && isFull) return 'Alle pladser er taget. I får besked, når ligaen starter.';
  if (joined) return '';
  if (isFull) return 'Alle pladser er taget i denne liga.';
  return 'I er to på et hold. Du vælger din makker, når du tilmelder jer.';
}

function RegistrationDetail({
  league,
  regTeams,
  myTeam,
  user,
  invite,
  creatorLabel,
  creatorInTeams,
  onSignUp,
  onShare,
  onLeaveLeague,
  onKickTeam,
  onTeamProfile,
  busyId,
  busy,
  isAdmin,
  isCreator,
  canManageTeams,
  onStartLeague,
  onDeleteLeague,
}) {
  /** Admin, der ikke selv har oprettet ligaen, slår "Fjern" til først. */
  const [removing, setRemoving] = useState(false);
  const filled = regTeams.length;
  const maxTeams = Number(league.max_teams) || 0;
  const left = Math.max(0, maxTeams - filled);
  const isFull = maxTeams > 0 && left === 0;
  const joined = Boolean(myTeam);
  const pending = myTeam?.status === 'pending';
  const partner = myTeam && String(myTeam.player1_id) === String(user.id) ? myTeam.player2_name : myTeam?.player1_name;
  const nextStep = pending
    ? `${partner || 'Din makker'} skal sige ja, før I er med. Beskeden er sendt.`
    : registrationNextStep({ joined, isFull });

  return (
    <>
      {invite}

      <SectionHead title="Hold">
        <span className="pm-kd-count">{maxTeams > 0 ? `${filled} af ${maxTeams}` : filled}</span>
      </SectionHead>
      {league.max_teams ? (
        <div
          className={`pm-americano-v2-detail-progress pm-ld-progress${isFull ? ' pm-americano-v2-detail-progress--full' : ''}`}
          role="progressbar"
          aria-valuenow={filled}
          aria-valuemin={0}
          aria-valuemax={maxTeams}
          aria-label={`${filled} af ${maxTeams} hold tilmeldt`}
        >
          <div className="pm-americano-v2-detail-progress-fill" style={{ width: `${Math.min(100, Math.round((filled / maxTeams) * 100))}%` }} />
        </div>
      ) : null}

      <div className="pm-kd-team pm-ld-teams">
        {regTeams.map((team) => (
          <TeamRow
            key={team.id}
            team={team}
            userId={user.id}
            creatorId={league.created_by}
            onOpen={onTeamProfile}
            onKick={canManageTeams && (isCreator || removing) && !teamHasPlayer(team, user.id) ? onKickTeam : null}
            kickBusy={busyId === `${team.id}-kick`}
          />
        ))}
        {!isFull ? (
          <div className="pm-kd-slot pm-kd-slot--empty">
            <span className="pm-kd-ghost" aria-hidden><Plus size={16} /></span>
            <b className="pm-kd-slot-name">
              {left > 0
                ? `Plads til ${left} hold${filled > 0 ? ' mere' : ''}`
                : filled > 0 ? 'Plads til flere hold' : 'Ingen hold endnu'}
            </b>
          </div>
        ) : null}
      </div>

      <AboutLeague league={league} creatorLabel={creatorLabel} creatorInTeams={creatorInTeams} />
      <LigaMatchSystemRulesBox league={league} />

      {invite ? null : (
        <>
          {nextStep ? <p className="pm-kd-next-step pm-ld-next-step">{nextStep}</p> : null}
          {!joined && !isFull ? (
            <button type="button" className="pm-kd-primary" onClick={onSignUp}>Tilmeld dit hold</button>
          ) : null}
          {joined && !pending && !isFull ? (
            <button type="button" className="pm-kd-primary" onClick={onShare}>Del ligaen</button>
          ) : null}
        </>
      )}

      <MatchDetailActionCard
        joined={joined}
        joinedPending={pending}
        joinedLabel={pending ? `Venter på svar til ${myTeam.name}` : `I er tilmeldt som ${myTeam?.name}`}
        showShare={joined && (pending || isFull)}
        shareLabel="Del ligaen"
        onShare={onShare}
        showLeave={joined}
        onLeave={onLeaveLeague}
        leaveLabel="Afmeld holdet"
        leaveBusy={busy}
      />

      {canManageTeams ? (
        <OpretterKort title={isCreator ? 'Din liga' : 'Admin'}>
          {isAdmin ? (
            <OpretterLinje icon={Play} onClick={onStartLeague} disabled={busy}>
              {String(busyId || '').endsWith('-start') ? 'Starter…' : 'Start ligaen'}
            </OpretterLinje>
          ) : null}
          {filled > 0 && !isCreator ? (
            <OpretterLinje icon={UserMinus} pressed={removing} onClick={() => setRemoving((v) => !v)}>
              {removing ? 'Færdig med at fjerne hold' : 'Fjern et hold'}
            </OpretterLinje>
          ) : null}
          {onDeleteLeague ? <DeleteLeagueLine onClick={onDeleteLeague} disabled={busy} /> : null}
        </OpretterKort>
      ) : null}
    </>
  );
}

/** To hold over for hinanden, som på en 2v2-kamp. Er kampen spillet, står sættene imellem. */
function MyMatchCard({ match, myTeam, opponent, userId, onTeamProfile }) {
  const reported = match.status === 'reported';
  const iWon = match.winner_id === myTeam.id;
  const { sets, won } = leagueScoreFrom(match.score_text, iWon);
  const side = (team, isWinner) => (
    <button type="button" className="pm-kd-vs-score pm-ld-vs-side" onClick={() => onTeamProfile(team)}>
      <span className="pm-kd-avstack"><TeamAvatars team={team} size={44} /></span>
      <b>{team.name}</b>
      <span className="pm-ld-vs-players">{teamPlayersLabel(team, userId, { firstNames: true })}</span>
      {isWinner ? <span className="pm-kd-tag pm-kd-tag--green pm-kd-winner-tag">Vindere</span> : null}
    </button>
  );
  return (
    <div className="pm-kd-card pm-ld-match-card">
      <div className="pm-kd-vs-row">
        {side(myTeam, reported && iWon)}
        <div className="pm-kd-set-score">
          {reported && sets.length > 0 ? (
            <>
              <div className="pm-kd-set-score-big">{won[0]}<span className="pm-kd-set-score-sep"> – </span>{won[1]}</div>
              <div className="pm-kd-set-score-detail">{sets.map(([a, b]) => `${a}-${b}`).join(', ')}</div>
            </>
          ) : (
            <div className="pm-ld-vs">mod</div>
          )}
        </div>
        {side(opponent, reported && !iWon)}
      </div>
    </div>
  );
}

/**
 * Skriv eller ret resultatet af en kamp. `left` står til venstre i vinduet: ens eget hold, eller hold 1,
 * når den, der holder ligaen, skriver for andre. Kun de kan sige, at kampen ikke bliver spillet.
 */
function LigaResultModal({ match, left, right, busy, host = false, onSubmit, onClose }) {
  const [walkover, setWalkover] = useState(false);
  const correct = match.status === 'reported';
  const seen = { ...match, team1_id: left.id, team2_id: right.id };
  return (
    <AppModal open onClose={busy ? undefined : onClose} title={walkover ? 'Kampen bliver ikke spillet' : correct ? 'Ret resultatet' : 'Indtast resultat'} showClose={!busy} maxWidthPreset="md">
      <div className="pm-vindue">
        {walkover ? (
          <>
            <p className="pm-vindue-lead">Hvem skal have sejren? Vælg det hold, der kunne spille.</p>
            <div className="pm-vindue-actions">
              {[left, right].map((team) => (
                <button key={team.id} type="button" className="pm-knap pm-knap--kant" disabled={busy} onClick={() => onSubmit(match, team, null)}>
                  {team.name}
                </button>
              ))}
              <button type="button" className="pm-knap pm-knap--tekst" disabled={busy} onClick={() => setWalkover(false)}>Tilbage</button>
            </div>
          </>
        ) : (
          <>
            {host && !correct ? (
              <button type="button" className="pm-knap pm-knap--kant pm-knap--lille pm-ld-walkover" disabled={busy} onClick={() => setWalkover(true)}>Kampen bliver ikke spillet</button>
            ) : null}
            <PadelMatchResultInput
              playersEditable={false}
              title=""
              allowOneSet={false}
              submitLabel={busy ? 'Gemmer…' : correct ? 'Gem' : undefined}
              note={host ? 'Resultatet tæller i stillingen med det samme.' : 'Resultatet tæller i stillingen med det samme. Sørg for, at I er enige, før du sender.'}
              initialData={leagueMatchToPadelResult(seen, left.name, right.name)}
              onSubmit={(result) => {
                if (!busy) onSubmit(match, result.winner === 'team1' ? left : right, winnerFirstScore(result), { correct });
              }}
              onCancel={busy ? undefined : onClose}
            />
          </>
        )}
      </div>
    </AppModal>
  );
}

/** Har ens eget hold skrevet forkert, kan det rettes det næste døgn. */
function CorrectOwnResult({ matches, teams, myTeam, busyId, reportingMatch, setReportingMatch, onReportResult }) {
  const match = correctableLeagueMatch(matches, myTeam);
  const opponent = match && teams.find((t) => t.id === (match.team1_id === myTeam.id ? match.team2_id : match.team1_id));
  if (!opponent) return null;
  return (
    <>
      <button type="button" className="pm-knap pm-knap--tekst pm-ld-ret" onClick={() => setReportingMatch(match.id)}>
        Ret resultatet fra runde {match.round_number}
      </button>
      {reportingMatch === match.id ? (
        <LigaResultModal
          match={match}
          left={myTeam}
          right={opponent}
          busy={busyId === match.id}
          onSubmit={onReportResult}
          onClose={() => setReportingMatch(null)}
        />
      ) : null}
    </>
  );
}

function activeNextStep({ league, myTeam, myMatch, opponent, pendingCount }) {
  if (!myTeam) return '';
  if (myTeam.stopped) return 'I har trukket jer fra ligaen. Følg med i resten af kampene i kampplanen.';
  if (!myMatch) return ligaIsKnockout(league) ? 'I er ude af ligaen. Følg med i resten af kampene i kampplanen.' : '';
  const next = pendingCount > 0 ? `Næste runde kommer, når ${pendingCount === 1 ? 'den sidste kamp' : `de sidste ${pendingCount} kampe`} i runden har et resultat.` : '';
  if (!myMatch.team2_id) return `I sidder over i denne runde. Det tæller som en sejr. ${next}`.trim();
  if (myMatch.status === 'reported') return next;
  if (!opponent) return '';
  return `Aftal selv tid og bane med ${opponent.name}. Skriv resultatet ind, når I har spillet.`;
}

function ActiveDetail({
  league,
  teams,
  matches,
  myTeam,
  user,
  standings,
  creatorLabel,
  creatorInTeams,
  onTeamProfile,
  onSchedule,
  reportingMatch,
  setReportingMatch,
  onReportResult,
  busyId,
  busy,
  isAdmin,
  onUndoStart,
  onCompleteLeague,
  onWithdraw,
  onDeleteLeague,
}) {
  // Den kamp, admin er ved at skrive et resultat ind for.
  const [hostMatchId, setHostMatchId] = useState(null);
  const roundMatches = matches.filter((m) => m.round_number === league.current_round);
  const pending = roundMatches.filter((m) => m.status === 'pending');
  const pendingCount = pending.length;
  const teamsById = Object.fromEntries(teams.map((t) => [t.id, t]));
  const hostMatch = isAdmin ? pending.find((m) => m.id === hostMatchId) : null;
  const nothingPlayed = !matches.some((m) => m.status === 'reported' && m.team2_id);
  const myMatch = myTeam ? roundMatches.find((m) => m.team1_id === myTeam.id || m.team2_id === myTeam.id) : null;
  const opponentId = myMatch ? (myMatch.team1_id === myTeam.id ? myMatch.team2_id : myMatch.team1_id) : null;
  const opponent = opponentId ? teams.find((t) => t.id === opponentId) : null;
  const canReport = Boolean(opponent) && myMatch.status === 'pending';
  const nextStep = activeNextStep({ league, myTeam, myMatch, opponent, pendingCount });

  return (
    <>
      {myTeam ? <SectionHead title={myMatch ? `Jeres kamp i runde ${league.current_round || 1}` : 'Jeres hold'} /> : null}
      {opponent ? (
        <MyMatchCard match={myMatch} myTeam={myTeam} opponent={opponent} userId={user.id} onTeamProfile={onTeamProfile} />
      ) : null}
      {nextStep ? <p className="pm-kd-next-step pm-ld-next-step">{nextStep}</p> : null}
      {canReport ? (
        <>
          <button type="button" className="pm-kd-primary" onClick={() => setReportingMatch(myMatch.id)}>Indtast resultat</button>
          <button type="button" className="pm-kd-btn-ghost pm-ld-write" onClick={() => onTeamProfile(opponent, { chat: true })}>
            <MessageCircle size={17} aria-hidden /> Skriv til {opponent.name}
          </button>
        </>
      ) : null}
      {canReport && reportingMatch === myMatch.id ? (
        <LigaResultModal
          match={myMatch}
          left={myTeam}
          right={opponent}
          busy={busyId === myMatch.id}
          onSubmit={onReportResult}
          onClose={() => setReportingMatch(null)}
        />
      ) : null}
      <CorrectOwnResult {...{ matches, teams, myTeam, busyId, reportingMatch, setReportingMatch, onReportResult }} />

      {standings.length > 0 ? (
        <>
          <SectionHead title="Stilling" />
          <LigaStandings
            standings={standings}
            myTeamId={myTeam?.id}
            numDivisions={leagueDivisionCount(league, teams)}
            onTeam={onTeamProfile}
            knockout={ligaIsKnockout(league)}
          />
        </>
      ) : null}
      <button type="button" className="pm-kd-btn-ghost pm-ld-plan-btn" onClick={onSchedule}>Se kampplan og resultater</button>

      <AboutLeague league={league} creatorLabel={creatorLabel} creatorInTeams={creatorInTeams} />
      <LigaMatchSystemRulesBox league={league} />

      <MatchDetailActionCard
        showLeave={teamStillIn(myTeam, standings)}
        onLeave={onWithdraw}
        leaveLabel="Træk holdet fra ligaen"
        leaveBusy={busy}
      />

      {isAdmin ? (
        <>
          {pendingCount > 0 ? (
            <>
              <SectionHead title="Mangler resultat">
                <span className="pm-kd-tag pm-kd-tag--amber">{countLabel(pendingCount, 'kamp', 'kampe')}</span>
              </SectionHead>
              <div className="pm-kd-card pm-ld-list">
                <div>
                  {pending.map((m) => (
                    <div key={m.id} className="pm-ld-edit-row">
                      <LigaMatchRow match={m} teamsById={teamsById} />
                      <button
                        type="button"
                        className="pm-ld-edit-btn"
                        aria-label={`Skriv resultatet for ${teamsById[m.team1_id]?.name} mod ${teamsById[m.team2_id]?.name}`}
                        disabled={busy}
                        onClick={() => setHostMatchId(m.id)}
                      >
                        Skriv
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : null}
          {hostMatch && teamsById[hostMatch.team1_id] && teamsById[hostMatch.team2_id] ? (
            <LigaResultModal
              host
              match={hostMatch}
              left={teamsById[hostMatch.team1_id]}
              right={teamsById[hostMatch.team2_id]}
              busy={busyId === hostMatch.id}
              onSubmit={onReportResult}
              onClose={() => setHostMatchId(null)}
            />
          ) : null}
          <OpretterKort title="Admin">
            {nothingPlayed ? (
              <OpretterLinje icon={RotateCcw} onClick={onUndoStart} disabled={busy}>Fortryd start</OpretterLinje>
            ) : null}
            <OpretterLinje icon={Flag} onClick={onCompleteLeague} disabled={busy}>Afslut ligaen</OpretterLinje>
            {onDeleteLeague ? <DeleteLeagueLine onClick={onDeleteLeague} disabled={busy} /> : null}
          </OpretterKort>
        </>
      ) : null}
    </>
  );
}

function CompletedDetail({
  league,
  teams,
  matches,
  standings,
  myTeam,
  busyId,
  reportingMatch,
  setReportingMatch,
  onReportResult,
  user,
  isCreator,
  creatorLabel,
  creatorInTeams,
  onTeamProfile,
  onSchedule,
}) {
  const divisions = leagueDivisionCount(league, teams) > 1 ? groupByDivision(standings) : [[0, standings]];
  const knockout = ligaIsKnockout(league);
  return (
    <>
      {divisions.map(([division, rows]) => {
        const winner = rows[0];
        if (!winner) return null;
        return (
          <button key={division} type="button" className="pm-kd-card pm-ld-winner" onClick={() => onTeamProfile(winner)}>
            <TeamAvatars team={winner} size={52} />
            <span className="pm-ld-winner-copy">
              <small><Trophy size={14} aria-hidden /> {division ? `Vinder af division ${division}` : 'Vinder'}</small>
              <b>{winner.name}</b>
              <span>{teamPlayersLabel(winner, user.id)}</span>
            </span>
          </button>
        );
      })}

      {standings.length > 0 ? (
        <>
          <SectionHead title="Slutstilling" />
          <LigaStandings
            standings={standings}
            myTeamId={myTeam?.id}
            numDivisions={leagueDivisionCount(league, teams)}
            onTeam={onTeamProfile}
            knockout={knockout}
            completed
          />
        </>
      ) : null}
      <button type="button" className="pm-kd-btn-ghost pm-ld-plan-btn" onClick={onSchedule}>Se alle kampe</button>
      <CorrectOwnResult {...{ matches, teams, myTeam, busyId, reportingMatch, setReportingMatch, onReportResult }} />

      <AboutLeague league={league} creatorLabel={creatorLabel} creatorInTeams={creatorInTeams} />

      {isCreator ? (
        <div className="pm-ld-report">
          <ReportResultErrorButton
            sourceType="league"
            entityId={league.id}
            completedAtMs={completionMsForLeague(league)}
            isCreator={isCreator}
            entityLabel={`Liga · ${league.name}`}
          />
        </div>
      ) : null}
    </>
  );
}

export function LigaSelectedDetail(props) {
  const status = props.league?.status;
  if (status === 'registration') return <RegistrationDetail {...props} />;
  if (status === 'active') return <ActiveDetail {...props} />;
  if (status === 'completed') return <CompletedDetail {...props} />;
  return null;
}
