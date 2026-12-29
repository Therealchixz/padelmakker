/**
 * Rankedin-spillerside vist inde i PadelMakker (ejeren 7. okt. 2026).
 *
 * Rankedin har ingen åben adgang til kampe og resultater, men deres
 * spillerside må gerne vises i andre apps (ingen X-Frame-Options/frame-ancestors).
 * Siden vises derfor i et vindue nederst på skærmen, og "Åbn på Rankedin"
 * er reserven, hvis de en dag slår det fra.
 */
import { useState } from 'react';
import { ChevronRight, ExternalLink } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { PillTabs } from './PillTabs';
import { RANKEDIN_TABS, rankedinProfileUrl } from '../lib/rankedin.js';
import '../styles/rankedin.css';

const TABS = RANKEDIN_TABS.map((t) => ({ id: t.key, label: t.label }));

/*
 * Faner i stedet for tilbage-knap (ejeren 8. okt. 2026: "Tilbage knappen
 * virker ikke"). Rankedin ligger på et andet domæne, så appen kan ikke se,
 * hvor man er inde i rammen, og browserens tilbage virkede ikke på iPhone.
 * Fanerne sætter selv adressen på rammen, så de virker på alle telefoner:
 * man kommer altid tilbage til Info, Kampe osv. med ét tryk. Trykker man på
 * den fane, man står på, genindlæses den (fx efter at have klikket rundt).
 */
export function RankedinSheet({ rankedinId, playerName = '', onClose }) {
  const url = rankedinProfileUrl(rankedinId);
  const [tab, setTab] = useState('info');
  const [frameKey, setFrameKey] = useState(0);
  const frameUrl = rankedinProfileUrl(rankedinId, tab);
  const pickTab = (key) => {
    setTab(key);
    setFrameKey((k) => k + 1);
  };
  const title = playerName ? `${playerName} på Rankedin` : 'Rankedin';
  return (
    <BottomSheet open={Boolean(url)} onClose={onClose} title={title} className="pm-rankedin">
      <PillTabs className="pm-rankedin-tabs" ariaLabel="Sider på Rankedin" tabs={TABS} value={tab} onChange={pickTab} />
      <iframe
        key={frameKey}
        className="pm-rankedin-frame"
        src={frameUrl}
        title={title}
        loading="lazy"
        referrerPolicy="no-referrer"
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"
      />
      <a className="pm-rankedin-open" href={url} target="_blank" rel="noopener noreferrer">
        Åbn på Rankedin <ExternalLink size={15} aria-hidden />
      </a>
    </BottomSheet>
  );
}

/** Linjen, der åbner Rankedin. Vises kun, når der er et gyldigt nummer. */
export function RankedinButton({ rankedinId, onOpen }) {
  if (!rankedinProfileUrl(rankedinId)) return null;
  return (
    <button type="button" className="pm-rankedin-button" aria-haspopup="dialog" onClick={onOpen}>
      <span aria-hidden>R</span>
      Rankedin-profil
      <ChevronRight size={16} aria-hidden />
    </button>
  );
}
