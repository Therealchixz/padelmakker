import { ResultatTavle } from './ResultatTavle';
import { setsFromMatchResult } from '../../lib/matchResultScore';
import { teamFirstNames } from '../../lib/matchTeams';

/**
 * Resultatet af en 2v2-kamp: sæt for sæt, og hvem der vandt. Hver spillers ELO står ved navnet under
 * "Holdene", så det samme ikke står to steder (ejeren 29. dec. 2026). Et resultat, der venter på
 * modstandernes ja, vises på samme måde; hvem der har skrevet det, står over knappen.
 */
export function MatchResult({ matchResult, teamStats, currentUserId = null }) {
  const t1 = teamStats?.t1 || [];
  const t2 = teamStats?.t2 || [];
  const names = (players, fallback) => teamFirstNames(players, fallback, [...t1, ...t2], currentUserId);
  return (
    <>
      <div className="pm-kd-section-h">
        <h3>Resultat</h3>
        {matchResult.confirmed ? null : <span className="pm-kd-tag pm-kd-tag--amber">Ikke bekræftet</span>}
      </div>
      <ResultatTavle
        team1={names(t1, 'Hold 1')}
        team2={names(t2, 'Hold 2')}
        sets={setsFromMatchResult(matchResult)}
        winner={matchResult.match_winner}
      />
    </>
  );
}
