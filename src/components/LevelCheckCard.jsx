import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { formatPlaytomicLevel } from '../lib/padelLevelUtils';
import { levelCheckSuggestion, shouldShowLevelCheck } from '../lib/levelCheck.js';
import '../styles/vindue.css';

/** "Passede niveauet?" på Hjem efter de første 1–3 kampe (se levelCheck.js). */
export function LevelCheckCard({ user, showToast }) {
  const { user: authUser, updateProfile } = useAuth();
  const [answer, setAnswer] = useState(null);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);

  if (hidden || !shouldShowLevelCheck(user, authUser?.user_metadata || null)) return null;

  const level = Number(user.level);
  const games = Number(user.games_played) || 0;
  const suggestion = answer ? levelCheckSuggestion(level, answer) : null;

  const finish = async (chosenAnswer, newLevel) => {
    setBusy(true);
    try {
      if (newLevel != null) await updateProfile({ level: newLevel });
      await supabase.auth.updateUser({
        data: { level_check_at: new Date().toISOString(), level_check_answer: chosenAnswer },
      });
      if (newLevel != null) showToast?.(`Dit niveau er nu ${formatPlaytomicLevel(newLevel)}.`);
      else if (chosenAnswer === 'passede') showToast?.('Tak! Godt at høre.');
    } catch {
      showToast?.('Kunne ikke gemme. Prøv igen.', 'error');
      setBusy(false);
      return;
    }
    setHidden(true);
  };

  const pick = (a) => {
    if (a === 'passede') {
      void finish(a, null);
      return;
    }
    setAnswer(a);
  };

  return (
    <section className="pm-spoerg" style={{ margin: '4px 18px 12px' }}>
      {!answer ? (
        <>
          <h2>Passede niveauet i {games === 1 ? 'din første kamp' : 'dine første kampe'}?</h2>
          <p>Du står som niveau {formatPlaytomicLevel(level)}. Så matcher vi dig bedre.</p>
          <div className="pm-spoerg-actions pm-spoerg-actions--ens">
            <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" disabled={busy} onClick={() => pick('for_let')}>For let</button>
            <button type="button" className="pm-knap pm-knap--lille" disabled={busy} onClick={() => pick('passede')}>Passede</button>
            <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" disabled={busy} onClick={() => pick('for_svaert')}>For svært</button>
          </div>
        </>
      ) : (
        <>
          <h2>{answer === 'for_let' ? 'Skal vi hæve dit niveau?' : 'Skal vi sænke dit niveau?'}</h2>
          <p>
            {suggestion != null
              ? `Fra ${formatPlaytomicLevel(level)} til ${formatPlaytomicLevel(suggestion)}. Du kan altid rette det under Profil.`
              : 'Du kan rette dit niveau under Profil.'}
          </p>
          <div className="pm-spoerg-actions pm-spoerg-actions--ens">
            {suggestion != null ? (
              <button type="button" className="pm-knap pm-knap--lille" disabled={busy} onClick={() => void finish(answer, suggestion)}>
                Ja, sæt {formatPlaytomicLevel(suggestion)}
              </button>
            ) : null}
            <button type="button" className="pm-knap pm-knap--kant pm-knap--lille" disabled={busy} onClick={() => void finish(answer, null)}>
              Nej, behold {formatPlaytomicLevel(level)}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
