import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellRing } from 'lucide-react';
import { allowAgainSteps, deviceWord, usePushDevice } from '../lib/usePushDevice';
import { BottomSheet } from './BottomSheet';
import '../styles/vindue.css';
import '../styles/notifikationer.css';

/** Har man sagt nej, kan appen ikke spørge igen. Så vises vejen i telefonens indstillinger. */
export function AllowAgainSheet({ open, onClose }) {
  return (
    <BottomSheet open={open} title="Giv lov igen" onClose={onClose}>
      <ol className="pm-notif-trin">
        {allowAgainSteps().map((step) => <li key={step}>{step}</li>)}
      </ol>
    </BottomSheet>
  );
}

/**
 * Øverst i notifikationerne, når de ikke kommer frem på telefonen. Er de slået til, er der ingenting
 * at vise: man slår dem fra igen under indstillinger.
 */
export function PushOffer({ userId, onLeave = undefined }) {
  const navigate = useNavigate();
  const { state, busy, turnOn } = usePushDevice(userId);
  const [problem, setProblem] = useState('');
  const [help, setHelp] = useState(false);
  if (!userId || (state !== 'off' && state !== 'denied' && state !== 'install')) return null;

  const act = async () => {
    if (state === 'off') setProblem(await turnOn());
    else if (state === 'denied') setHelp(true);
    else {
      onLeave?.();
      navigate('/app');
    }
  };
  return (
    <div className="pm-notif-tilbud">
      <span className="pm-notif-ikon" aria-hidden><BellRing size={18} /></span>
      <p role={problem ? 'alert' : undefined}>{problem || `Få dem også på ${deviceWord()}`}</p>
      <button type="button" className="pm-knap pm-hit-44" disabled={busy} onClick={() => { void act(); }}>
        {busy ? 'Vent…' : state === 'off' ? 'Slå til' : 'Sådan gør du'}
      </button>
      <AllowAgainSheet open={help} onClose={() => setHelp(false)} />
    </div>
  );
}
