import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { AppModal } from '../components/AppModal';
import { courtSideLabel, freeMatchCourtSides, playerFirstName, teamPlayerNameWithSide } from '../lib/matchPlayerCourtSide';

function teamRoster(matchPlayers, teamNum) {
  return (matchPlayers || []).filter((p) => Number(p.team) === teamNum);
}

/** "Fuldt" · "Mads · Venstre" · "Ingen endnu, to ledige pladser" */
function teamNote(players) {
  const names = players.map((p) => teamPlayerNameWithSide(p)).join(', ');
  if (players.length >= 2) return `Fuldt: ${names}`;
  if (players.length === 1) return `Sammen med ${names}`;
  return 'Ingen endnu';
}

export function TeamSelectModal({ matchPlayers, onSelect, onClose }) {
  const [pickedTeam, setPickedTeam] = useState(null);
  const rosters = { 1: teamRoster(matchPlayers, 1), 2: teamRoster(matchPlayers, 2) };

  const pickTeam = (teamNum) => {
    const roster = rosters[teamNum];
    if (roster.length >= 2) return;
    const free = freeMatchCourtSides(roster);
    if (free.length === 2) {
      setPickedTeam(teamNum);
      return;
    }
    onSelect(teamNum, free[0] || null);
  };

  // Kun én plads tilbage: der er intet at vælge. Der spørges stadig, for de andre får straks besked om,
  // at kampen er fuld.
  const openTeams = [1, 2].filter((num) => rosters[num].length < 2);
  const lastTeam = openTeams.length === 1 && rosters[openTeams[0]].length === 1 ? openTeams[0] : null;
  if (lastTeam) {
    const side = freeMatchCourtSides(rosters[lastTeam])[0] || null;
    return (
      <AppModal open onClose={onClose} title="Den sidste plads" maxWidthPreset="sm" showClose>
        <div className="pm-vindue">
          <p className="pm-vindue-lead">
            Du kommer på hold {lastTeam} sammen med {playerFirstName(rosters[lastTeam][0])}
            {side ? `, i ${courtSideLabel(side).toLowerCase()} side` : ''}. Så er kampen fuld, og de andre får besked.
          </p>
          <div className="pm-vindue-actions">
            <button type="button" className="pm-knap pm-knap--lime" onClick={() => onSelect(lastTeam, side)}>Tilmeld mig</button>
          </div>
        </div>
      </AppModal>
    );
  }

  if (pickedTeam) {
    return (
      <AppModal open onClose={onClose} title="Vælg side" maxWidthPreset="sm" showClose>
        <div className="pm-vindue">
          <p className="pm-vindue-lead">Begge sider er ledige på hold {pickedTeam}. Hvor vil du stå?</p>
          <div className="pm-vindue-choices">
            {['left', 'right'].map((side) => (
              <button key={side} type="button" className="pm-vindue-choice" onClick={() => onSelect(pickedTeam, side)}>
                <span><b>{courtSideLabel(side)}</b></span>
                <ChevronRight size={20} aria-hidden />
              </button>
            ))}
          </div>
          <div className="pm-vindue-actions">
            <button type="button" className="pm-knap pm-knap--kant" onClick={() => setPickedTeam(null)}>Tilbage til hold</button>
          </div>
        </div>
      </AppModal>
    );
  }

  return (
    <AppModal open onClose={onClose} title="Vælg hold" maxWidthPreset="sm" showClose>
      <div className="pm-vindue">
        <p className="pm-vindue-lead">Hvilket hold vil du spille på?</p>
        <div className="pm-vindue-choices">
          {[1, 2].map((num) => {
            const full = rosters[num].length >= 2;
            return (
              <button key={num} type="button" className="pm-vindue-choice" disabled={full} onClick={() => pickTeam(num)}>
                <span>
                  <b>Hold {num}</b>
                  <small>{teamNote(rosters[num])}</small>
                </span>
                {full ? null : <ChevronRight size={20} aria-hidden />}
              </button>
            );
          })}
        </div>
      </div>
    </AppModal>
  );
}
