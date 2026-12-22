import { ChevronRight, Swords, Shuffle, Trophy } from 'lucide-react';
import { AppModal } from './AppModal';
import { useCloseOnBack } from '../lib/useCloseOnBack';

const OPTIONS = [
  {
    // Én vej til en 2v2-kamp (ejeren 22. dec. 2026). Før stod "Jeg vil spille" og "2v2-kamp"
    // over hinanden og endte begge i en åben kamp. Åbner "Hvornår vil du spille?"
    // (QuickMatchModal), og derfra kan man udfylde det hele selv.
    id: '2v2',
    title: '2v2-kamp',
    text: 'Sig hvornår du kan, så får spillere på dit niveau besked.',
    icon: Swords,
    quick: true,
  },
  {
    id: 'americano',
    title: 'Americano / Mexicano',
    text: 'Turnering, hvor makkerne skifter fra runde til runde.',
    icon: Shuffle,
    search: 'format=americano&create=1',
  },
  {
    id: 'liga',
    title: 'Liga',
    text: 'Hold på to spiller mod andre hold over flere runder.',
    textNoAdmin: 'Ligaer oprettes af PadelMakker. Se dem og tilmeld dit hold.',
    icon: Trophy,
    search: 'format=liga&create=1',
    searchNoAdmin: 'format=liga',
  },
];

/**
 * Valget bag Spil-knappen: hvilken slags kamp du vil spille.
 * `onPick(search)` går til Kampe med formularen åben; `onQuick()` åbner "Hvornår vil du
 * spille?", som er vejen til en 2v2-kamp.
 * Paa telefonen glider det op nedefra som et ark; paa computer er det en lille dialog.
 */
export function SpilChooser({ open, onClose, onPick, onQuick, asSheet = false, canCreateLiga = false }) {
  useCloseOnBack(open, onClose, 'spil');
  return (
    <AppModal
      open={open}
      onClose={onClose}
      ariaLabel="Hvad vil du spille?"
      maxWidthPreset="sm"
      backdropStyle={asSheet ? { alignItems: 'flex-end', padding: 0 } : undefined}
      contentStyle={asSheet
        ? {
          width: '100%',
          maxWidth: '100%',
          margin: 0,
          borderRadius: '24px 24px 0 0',
          borderBottom: 0,
          paddingBottom: 'max(12px, env(safe-area-inset-bottom, 0px))',
        }
        : undefined}
    >
      <div className={'pm-spil-sheet' + (asSheet ? ' pm-spil-sheet--sheet' : '')}>
        {asSheet ? <div className="pm-spil-sheet-grip" aria-hidden /> : null}
        <h2 className="pm-spil-sheet-title">Hvad vil du spille?</h2>
        <ul className="pm-spil-sheet-list">
          {OPTIONS.map(({ id, title, text, textNoAdmin, icon: Icon, search, searchNoAdmin, quick }) => {
            const limited = !canCreateLiga && Boolean(searchNoAdmin);
            return (
            <li key={id}>
              <button type="button" className="pm-spil-option" data-spil-option={id} onClick={() => (quick ? onQuick() : onPick(limited ? searchNoAdmin : search))}>
                <span className="pm-spil-option-icon" aria-hidden><Icon size={22} /></span>
                <span className="pm-spil-option-text">
                  <span className="pm-spil-option-title">{title}</span>
                  <span className="pm-spil-option-desc">{limited ? textNoAdmin : text}</span>
                </span>
                <ChevronRight size={18} aria-hidden className="pm-spil-option-chev" />
              </button>
            </li>
            );
          })}
        </ul>
        <button type="button" className="pm-spil-sheet-cancel" onClick={onClose}>Annullér</button>
      </div>
    </AppModal>
  );
}
