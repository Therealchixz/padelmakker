import { Users, Swords, Compass, ChevronRight } from 'lucide-react';
import { KvitteringTop } from './KvitteringTop';

/**
 * Velkommen-skærm efter onboarding (første login): hilsen og tre genveje. Vises kun én gang.
 * Samme opbygning som kvitteringen efter "Opret kamp" (mørk top med lime flueben).
 */
export function WelcomeScreen({ name, levelText, onFindPartner, onJoinMatch, onStartTour, onGoToApp }) {
  const firstName = String(name || '').trim().split(/\s+/)[0] || 'spiller';

  const choices = [
    { icon: Users, title: 'Find din første makker', desc: 'Spillere på dit niveau i nærheden.', onClick: onFindPartner },
    { icon: Swords, title: 'Find eller opret en kamp', desc: 'Se de åbne kampe, eller sig, hvornår du vil spille.', onClick: onJoinMatch },
    { icon: Compass, title: 'Tag den guidede rundtur', desc: 'Appen på 30 sekunder.', onClick: onStartTour },
  ];

  return (
    <div className="pm-velkommen pm-kvit" role="dialog" aria-modal="true" aria-label="Velkommen">
      <KvitteringTop
        title={`Velkommen, ${firstName}!`}
        text={`Din profil er klar${levelText ? `, og du starter på niveau ${levelText}` : ''}. Sådan kommer du hurtigt i gang.`}
      />

      <div className="pm-kvit-body">
        <div className="pm-velkommen-card">
          {choices.map(({ icon: Icon, title, desc, onClick }) => (
            <button key={title} type="button" onClick={onClick}>
              <span className="pm-velkommen-ic" aria-hidden><Icon size={22} strokeWidth={2.25} /></span>
              <span className="pm-velkommen-copy"><b>{title}</b><small>{desc}</small></span>
              <ChevronRight size={20} aria-hidden />
            </button>
          ))}
        </div>
      </div>

      <footer className="pm-kvit-foot">
        <button type="button" className="pm-kvit-share" onClick={onGoToApp}>Gå til appen</button>
      </footer>
    </div>
  );
}
