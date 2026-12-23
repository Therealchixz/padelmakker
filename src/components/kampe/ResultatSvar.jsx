import { ResultatTavle } from './ResultatTavle';
import { setsFromMatchResult } from '../../lib/matchResultScore';
import { formatMatchDateHeadlineDa, matchTimeLabel } from '../../lib/matchDisplayUtils';

/**
 * Indholdet i "Bekræft resultat", både når appen selv spørger (PendingResultConfirmModal), og når
 * man åbner det fra kampen (ConfirmResultModal).
 */
export function ResultatSvar({
  submitterName, match, matchResult, team1Names, team2Names, guestMatch = false, busy = false, error = '', note = '', onConfirm, onReject, onViewMatch = null,
}) {
  const meta = match
    ? [formatMatchDateHeadlineDa(match.date), matchTimeLabel(match), match.court_name].filter(Boolean).join(' · ')
    : '';
  return (
    <div className="pm-vindue">
      <p className="pm-vindue-lead">
        {submitterName
          ? <><strong>{submitterName}</strong> har skrevet resultatet af jeres kamp. Passer det?</>
          : 'Resultatet af jeres kamp er skrevet ind. Passer det?'}
      </p>
      <ResultatTavle
        team1={team1Names}
        team2={team2Names}
        sets={setsFromMatchResult(matchResult)}
        winner={matchResult.match_winner}
        meta={meta}
      />
      {error ? <p className="pm-vindue-error" role="alert">{error}</p> : null}
      <div className="pm-vindue-actions">
        <button type="button" className="pm-knap" disabled={busy} onClick={onConfirm}>
          {busy ? 'Arbejder…' : 'Bekræft resultat'}
        </button>
        <button type="button" className="pm-knap pm-knap--kant-roed" disabled={busy} onClick={onReject}>
          Afvis resultat
        </button>
        {onViewMatch ? (
          <button type="button" className="pm-knap pm-knap--tekst" disabled={busy} onClick={onViewMatch}>Se kampen først</button>
        ) : null}
      </div>
      <p className="pm-vindue-note" style={{ textAlign: 'center' }}>
        {note || (guestMatch
          ? 'Kampen tæller ikke i ELO, fordi der var en gæst med.'
          : 'ELO fordeles, når resultatet er bekræftet.')}
      </p>
    </div>
  );
}
