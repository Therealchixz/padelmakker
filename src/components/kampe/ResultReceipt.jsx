import { AppModal } from '../AppModal';
import { KvitteringTop } from '../KvitteringTop';
import { ResultatTavle } from './ResultatTavle';
import { setsFromSubmitted } from '../../lib/matchResultScore';
import { formatMatchDateHeadlineDa, matchTimeLabel } from '../../lib/matchDisplayUtils';

/** Kvitteringen, når resultatet er sendt: samme mørke top og lime flueben som efter "Opret kamp". */
export function ResultReceipt({ result, team1Names, team2Names, match, onClose, settled, guestMatch }) {
  const when = match
    ? [formatMatchDateHeadlineDa(match.date), matchTimeLabel(match), match.court_name].filter(Boolean).join(' · ')
    : '';
  const next = settled
    ? 'Jeres modstandere var gæster, så ingen skal godkende det. Kampen tæller ikke i ELO.'
    : guestMatch
      ? 'Modstanderne skal godkende det. Kampen tæller ikke i ELO, fordi der var en gæst med.'
      : 'Modstanderne har fået besked. Når de har godkendt det, tæller det med i statistik og ELO.';

  return (
    <AppModal
      open
      onClose={onClose}
      ariaLabel={settled ? 'Resultatet er gemt' : 'Resultatet er sendt'}
      className="pm-kvit-bag"
      maxWidth="480px"
      zIndex={1200}
      contentStyle={{ border: 0, borderRadius: 'var(--pm-radius-lg)', background: 'var(--pm-bg)' }}
    >
      <div className="pm-kvit">
        <KvitteringTop title={settled ? 'Resultatet er gemt' : 'Resultatet er sendt'} text={when} />
        <div className="pm-kvit-body">
          <ResultatTavle
            team1={team1Names}
            team2={team2Names}
            sets={setsFromSubmitted(result?.sets)}
            winner={result?.winner}
          />
          <p className="pm-kvit-news">{next}</p>
        </div>
        <footer className="pm-kvit-foot">
          <button type="button" className="pm-kvit-share" onClick={onClose}>Færdig</button>
        </footer>
      </div>
    </AppModal>
  );
}
