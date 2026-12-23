import { useState } from 'react';
import { ChevronDown, ChevronUp, MessageCircle, Play, Plus, SkipForward, Trash2, Trophy } from 'lucide-react';
import { AppModal } from '../components/AppModal';
import PadelMatchResultInput from '../components/PadelMatchResultInput';
import { ReportResultErrorButton } from '../components/ReportResultErrorButton';
import { HelpBox } from '../components/ScreenState';
import { MatchDetailActionCard } from '../components/kampe/MatchDetailActionCard';
import { countLabel } from '../lib/danishCount';
import { ligaIsKnockout, ligaIsRoundRobin, ligaIsSwiss } from '../lib/ligaDisplayUtils';
import { groupByDivision, leagueScoreFrom } from '../lib/ligaStandings';
import { formatSubmittedPadelScore } from '../lib/matchResultScore';
import { completionMsForLeague } from '../lib/resultErrorReports';
import { LigaStandings, TeamAvatars, TeamRow, teamHasPlayer, teamPlayersLabel } from './LigaParts';

const SWISS_RULES = [
  'Alle hold spiller én kamp i hver runde. Ingen ryger ud.',
  'I møder hold, der har klaret sig nogenlunde lige så godt som jer. Jo flere runder, jo mere præcis bliver stillingen.',
  'To hold møder aldrig hinanden mere end én gang.',
  'En sejr giver 3 point. Taber I i tiebreak (7-6), får I 1 point. Et klart nederlag giver 0.',
  'Står to hold lige, afgør forskellen i vundne og tabte partier.',
  'Antallet af runder sættes, når ligaen starter. Den kan slutte før, hvis alle har mødt hinanden.',
  'I spiller bedst af 3 sæt. Skriv scoren for hvert sæt: 6-0 til 6-4, 7-5 eller 7-6.',
  'Næste runde kommer, når alle kampe i runden har et resultat.',
  'Er I et ulige antal hold, sidder ét hold over. Det tæller som en sejr (3 point).',
];

const RR_RULES = [
  'Hvert hold møder alle andre hold én gang.',
  'Hele kampplanen er klar fra start.',
  'Er I et ulige antal hold, sidder ét hold over i hver runde.',
  'Stillingen opdateres efter hvert resultat.',
  'Næste runde åbner, når alle kampe i runden har et resultat.',
];

const KO_RULES = [
  'Taber I, er I ude. Kun vinderne går videre til næste runde.',
  'De stærkeste hold sættes først og kan gå direkte videre fra runde 1.',
  'Turneringen slutter, når finalen er spillet.',
  'Næste runde kommer, når alle kampe i runden har et resultat.',
];

/** Reglerne for ligaens kampsystem, foldet sammen som de andre "Sådan fungerer …". */
export function LigaMatchSystemRulesBox({ league }) {
  if (ligaIsKnockout(league)) return <HelpBox title="Sådan fungerer knockout" steps={KO_RULES} />;
  if (ligaIsRoundRobin(league)) return <HelpBox title="Sådan fungerer alle mod alle" steps={RR_RULES} />;
  if (ligaIsSwiss(league)) return <HelpBox title="Sådan fungerer ligaen" steps={SWISS_RULES} />;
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

function ManageTools({ label, open, onToggle, children }) {
  return (
    <div className="pm-ld-tools">
      <button type="button" className="pm-ld-tools-toggle" aria-expanded={open} onClick={onToggle}>
        <span>{label}</span>
        {open ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
      </button>
      {open ? <div className="pm-ld-tools-body">{children}</div> : null}
    </div>
  );
}

/** "Slet liga" i værktøjerne (opretter under tilmelding, admin altid). */
function DeleteLeagueButton({ onClick, disabled }) {
  return (
    <button type="button" className="pm-ld-tools-danger" onClick={onClick} disabled={disabled}>
      <Trash2 size={15} aria-hidden /> Slet liga
    </button>
  );
}

function registrationNextStep({ joined, isFull, left }) {
  if (joined && isFull) return 'Alle pladser er taget. I får besked, når ligaen starter.';
  if (joined && left > 0) return `Der er plads til ${countLabel(left, 'hold', 'hold')} mere. Del ligaen med nogen, der kunne have lyst.`;
  if (joined) return 'Del ligaen med andre, der kunne have lyst til at være med.';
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
  manageToolsOpen,
  toggleManageTools,
  onStartLeague,
  onDeleteLeague,
}) {
  const filled = regTeams.length;
  const maxTeams = Number(league.max_teams) || 0;
  const left = Math.max(0, maxTeams - filled);
  const isFull = maxTeams > 0 && left === 0;
  const joined = Boolean(myTeam);
  const pending = myTeam?.status === 'pending';
  const partner = myTeam && String(myTeam.player1_id) === String(user.id) ? myTeam.player2_name : myTeam?.player1_name;

  return (
    <>
      {invite}

      <SectionHead title={maxTeams > 0 ? `Hold (${filled}/${maxTeams})` : `Hold (${filled})`}>
        {left > 0 ? (
          <span className="pm-kd-tag pm-kd-tag--amber">{countLabel(left, 'plads', 'pladser')} tilbage</span>
        ) : null}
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

      <div className="pm-ld-teams">
        {regTeams.map((team) => (
          <TeamRow
            key={team.id}
            team={team}
            userId={user.id}
            creatorId={league.created_by}
            onOpen={onTeamProfile}
            onKick={canManageTeams && manageToolsOpen && !teamHasPlayer(team, user.id) ? onKickTeam : null}
            kickBusy={busyId === `${team.id}-kick`}
          />
        ))}
        {!isFull ? (
          <div className="pm-kd-slot pm-kd-slot--empty">
            <span className="pm-kd-ghost" aria-hidden><Plus size={18} /></span>
            <b>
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
          <p className="pm-kd-next-step pm-ld-next-step">
            {pending
              ? `${partner || 'Din makker'} skal sige ja, før I er med. Beskeden er sendt.`
              : registrationNextStep({ joined, isFull, left })}
          </p>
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
        <ManageTools
          label={isCreator && !isAdmin ? 'Opretter-værktøjer' : 'Admin-værktøjer'}
          open={manageToolsOpen}
          onToggle={toggleManageTools}
        >
          {isAdmin ? (
            <button type="button" className="pm-ld-tools-btn" onClick={onStartLeague} disabled={busy}>
              <Play size={15} aria-hidden /> Start ligaen
            </button>
          ) : null}
          {onDeleteLeague ? <DeleteLeagueButton onClick={onDeleteLeague} disabled={busy} /> : null}
          {filled > 0 ? <p className="pm-ld-tools-note">Tryk Fjern ud for et hold for at tage det ud af ligaen.</p> : null}
        </ManageTools>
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

function LigaResultModal({ match, myTeam, opponent, busy, onSubmit, onClose }) {
  return (
    <AppModal open onClose={busy ? undefined : onClose} title="Indtast resultat" showClose={!busy} maxWidthPreset="md">
      <div className="pm-vindue">
        <PadelMatchResultInput
          playersEditable={false}
          title=""
          allowOneSet={false}
          note="Resultatet tæller i stillingen med det samme. Sørg for, at I er enige, før du sender."
          initialData={{ team1: myTeam.name, team2: opponent.name, sets: [], winner: null, completed: false }}
          onSubmit={(result) => {
            const winner = result.winner === 'team1' ? myTeam : opponent;
            onSubmit(match, winner, formatSubmittedPadelScore(result.sets));
          }}
          onCancel={busy ? undefined : onClose}
        />
      </div>
    </AppModal>
  );
}

function activeNextStep({ league, myTeam, myMatch, opponent, pendingCount }) {
  if (!myTeam) return '';
  if (!myMatch) return ligaIsKnockout(league) ? 'I er ude af ligaen. Følg med i resten af kampene i kampplanen.' : '';
  const next = pendingCount > 0
    ? 'Næste runde kommer, når alle kampe i runden har et resultat.'
    : 'Alle kampe i runden er spillet.';
  if (!myMatch.team2_id) return `I sidder over i denne runde. Det tæller som en sejr. ${next}`;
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
  manageToolsOpen,
  toggleManageTools,
  onNextRound,
  onCompleteLeague,
  onDeleteLeague,
}) {
  const roundMatches = matches.filter((m) => m.round_number === league.current_round);
  const pendingCount = roundMatches.filter((m) => m.status === 'pending').length;
  const myMatch = myTeam ? roundMatches.find((m) => m.team1_id === myTeam.id || m.team2_id === myTeam.id) : null;
  const opponentId = myMatch ? (myMatch.team1_id === myTeam.id ? myMatch.team2_id : myMatch.team1_id) : null;
  const opponent = opponentId ? teams.find((t) => t.id === opponentId) : null;
  const canReport = Boolean(opponent) && myMatch.status === 'pending';
  const nextStep = activeNextStep({ league, myTeam, myMatch, opponent, pendingCount });

  return (
    <>
      {myTeam ? <SectionHead title={`Jeres kamp i runde ${league.current_round || 1}`} /> : null}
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
          myTeam={myTeam}
          opponent={opponent}
          busy={busyId === myMatch.id}
          onSubmit={onReportResult}
          onClose={() => setReportingMatch(null)}
        />
      ) : null}

      {standings.length > 0 ? (
        <>
          <SectionHead title="Stilling" />
          <LigaStandings
            standings={standings}
            myTeamId={myTeam?.id}
            numDivisions={league.num_divisions}
            onTeam={onTeamProfile}
            knockout={ligaIsKnockout(league)}
          />
        </>
      ) : null}
      <button type="button" className="pm-kd-btn-ghost pm-ld-plan-btn" onClick={onSchedule}>Se kampplan og resultater</button>

      <AboutLeague league={league} creatorLabel={creatorLabel} creatorInTeams={creatorInTeams} />
      <LigaMatchSystemRulesBox league={league} />

      {isAdmin ? (
        <ManageTools label="Admin-værktøjer" open={manageToolsOpen} onToggle={toggleManageTools}>
          <p className="pm-ld-tools-note">
            {pendingCount > 0
              ? `${countLabel(pendingCount, 'kamp', 'kampe')} mangler et resultat, før næste runde kan starte.`
              : 'Alle kampe i runden har et resultat.'}
          </p>
          <button type="button" className="pm-ld-tools-btn" onClick={onNextRound} disabled={busy || pendingCount > 0}>
            <SkipForward size={15} aria-hidden /> Næste runde
          </button>
          <button type="button" className="pm-ld-tools-btn" onClick={onCompleteLeague} disabled={busy}>Afslut ligaen</button>
          {onDeleteLeague ? <DeleteLeagueButton onClick={onDeleteLeague} disabled={busy} /> : null}
        </ManageTools>
      ) : null}
    </>
  );
}

function CompletedDetail({
  league,
  standings,
  myTeam,
  user,
  isCreator,
  creatorLabel,
  creatorInTeams,
  onTeamProfile,
  onSchedule,
}) {
  const divisions = Number(league.num_divisions) > 1 ? groupByDivision(standings) : [[0, standings]];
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
            numDivisions={league.num_divisions}
            onTeam={onTeamProfile}
            knockout={knockout}
          />
        </>
      ) : null}
      <button type="button" className="pm-kd-btn-ghost pm-ld-plan-btn" onClick={onSchedule}>Se alle kampe</button>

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
  const [openTools, setOpenTools] = useState(false);
  const shared = { ...props, manageToolsOpen: openTools, toggleManageTools: () => setOpenTools((v) => !v) };
  if (status === 'registration') return <RegistrationDetail {...shared} />;
  if (status === 'active') return <ActiveDetail {...shared} />;
  if (status === 'completed') return <CompletedDetail {...shared} />;
  return null;
}
