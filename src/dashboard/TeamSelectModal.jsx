import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { AppModal } from '../components/AppModal';
import { courtSideLabel, freeMatchCourtSides, teamPlayerNameWithSide } from '../lib/matchPlayerCourtSide';
import { shortNamesIn } from '../lib/matchTeams';

function teamRoster(matchPlayers, teamNum) {
  return (matchPlayers || []).filter((p) => Number(p.team) === teamNum);
}

/** "Fuldt" · "Mads · Venstre" · "Ingen endnu, to ledige pladser" */
function teamNote(players, everyone) {
  const nameOf = shortNamesIn(everyone);
  const names = players.map((p) => teamPlayerNameWithSide(p, nameOf(p) || undefined)).join(', ');
  if (players.length >= 2) return `Fuldt: ${names}`;
  if (players.length === 1) return `Sammen med ${names}`;
  return 'Ingen endnu';
}

/**
 * Hold og side, når man melder sig til en 2v2-kamp. Der spørges kun om det, der er noget at vælge
 * imellem. `seat` er den ledige plads, man har trykket på.
 *
 * @param {{ matchPlayers: any[], seat?: { team: 1 | 2, side: 'left' | 'right' } | null, onSelect: (team: number, side: string | null) => void, onClose: () => void }} props
 */
export function TeamSelectModal({ matchPlayers, seat = null, onSelect, onClose }) {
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
  const seatIsFree = seat != null && freeMatchCourtSides(rosters[seat.team]).includes(seat.side);
  const place = lastTeam
    ? { team: lastTeam, side: freeMatchCourtSides(rosters[lastTeam])[0] || null }
    : seatIsFree ? seat : null;
  if (place) {
    const partner = rosters[place.team][0];
    return (
      <AppModal open onClose={onClose} title={lastTeam ? 'Den sidste plads' : 'Tag pladsen'} maxWidthPreset="sm" showClose>
        <div className="pm-vindue">
          <p className="pm-vindue-lead">
            Du kommer på hold {place.team}{partner ? ` sammen med ${shortNamesIn(matchPlayers)(partner)}` : ''}
            {place.side ? `, i ${courtSideLabel(place.side).toLowerCase()} side` : ''}.
            {lastTeam ? ' Så er kampen fuld, og de andre får besked.' : ''}
          </p>
          <div className="pm-vindue-actions">
            <button type="button" className="pm-knap pm-knap--lime" onClick={() => onSelect(place.team, place.side)}>Tilmeld mig</button>
          </div>
        </div>
      </AppModal>
    );
  }

  // Er det ene hold fuldt, er der kun siden at vælge.
  const onlyTeam = openTeams.length === 1 ? openTeams[0] : null;
  const sideTeam = pickedTeam ?? onlyTeam;
  if (sideTeam) {
    return (
      <AppModal open onClose={onClose} title="Vælg side" maxWidthPreset="sm" showClose>
        <div className="pm-vindue">
          <p className="pm-vindue-lead">{onlyTeam ? `Hold ${3 - onlyTeam} er fuldt, så du kommer på hold ${onlyTeam}.` : `Begge sider er ledige på hold ${sideTeam}.`} Hvor vil du stå?</p>
          <div className="pm-vindue-choices">
            {['left', 'right'].map((side) => (
              <button key={side} type="button" className="pm-vindue-choice" onClick={() => onSelect(sideTeam, side)}>
                <span><b>{courtSideLabel(side)}</b></span>
                <ChevronRight size={20} aria-hidden />
              </button>
            ))}
          </div>
          {onlyTeam ? null : (
            <div className="pm-vindue-actions">
              <button type="button" className="pm-knap pm-knap--kant" onClick={() => setPickedTeam(null)}>Tilbage til hold</button>
            </div>
          )}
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
                  <small>{teamNote(rosters[num], matchPlayers)}</small>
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
