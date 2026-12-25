import { useCallback, useEffect, useState } from 'react';
import { AppModal } from './AppModal';
import { EmptyState, ErrorState } from './ScreenState';
import { supabase } from '../lib/supabase';
import { adminCorrectAmericanoTournament } from '../lib/adminCorrectAmericano';
import { tellApart } from '../lib/americanoPlayers.js';
import { complementAmericanoScore, isValidAmericanoScore } from '../lib/americanoScore';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { mapUserFacingError } from '../lib/userFacingErrors';
import '../styles/score-h.css';
import '../styles/admin-vinduer.css';

export function AdminAmericanoResultEditor({ tournament, onClose, onSaved }) {
  const ask = useConfirm();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [matches, setMatches] = useState([]);
  const [scores, setScores] = useState({});

  const ppm = Number(tournament.points_per_match);
  const P = ppm === 16 || ppm === 24 || ppm === 32 ? ppm : 16;

  const pairName = (one, two) => [one, two]
    .map((pid) => participants.find((p) => p.id === pid)?.display_name || 'Spiller')
    .join(' & ');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [pRes, mRes] = await Promise.all([
        supabase.from('americano_participants').select('*').eq('tournament_id', tournament.id).order('joined_at').order('id'),
        supabase
          .from('americano_matches')
          .select('*')
          .eq('tournament_id', tournament.id)
          .order('round_number', { ascending: true })
          .order('court_index', { ascending: true }),
      ]);
      if (pRes.error) throw pRes.error;
      if (mRes.error) throw mRes.error;
      const plist = pRes.data || [];
      const mlist = mRes.data || [];
      setParticipants(tellApart(plist));
      setMatches(mlist);
      const sc = {};
      mlist.forEach((m) => {
        const bothSet = m.team_a_score != null && m.team_b_score != null;
        sc[m.id] = {
          a: bothSet ? String(m.team_a_score) : '',
          b: bothSet ? String(m.team_b_score) : '',
        };
      });
      setScores(sc);
    } catch (e) {
      console.warn('AdminAmericanoResultEditor load:', e);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [tournament.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const resolveScores = (matchId) => {
    const row = scores[matchId] || { a: '', b: '' };
    let aStr = row.a.trim();
    let bStr = row.b.trim();
    if (aStr !== '' && bStr === '') {
      const o = complementAmericanoScore(aStr, P);
      if (o == null) return null;
      bStr = String(o);
    } else if (bStr !== '' && aStr === '') {
      const o = complementAmericanoScore(bStr, P);
      if (o == null) return null;
      aStr = String(o);
    }
    if (aStr === '' || bStr === '') return null;
    const a = parseInt(aStr, 10);
    const b = parseInt(bStr, 10);
    if (!isValidAmericanoScore(a, b, P)) return null;
    return { a, b };
  };

  /** Skriver man det ene holds point, står det andet holds der med det samme. */
  const typeScore = (matchId, side, raw) => {
    const text = raw.replace(/\D/g, '').slice(0, 2);
    const other = complementAmericanoScore(text, P);
    const otherText = other == null ? '' : String(other);
    setScores((prev) => ({
      ...prev,
      [matchId]: side === 'a' ? { a: text, b: otherText } : { a: otherText, b: text },
    }));
  };

  const isChanged = (m) => {
    const now = resolveScores(m.id);
    return Boolean(now) && (now.a !== m.team_a_score || now.b !== m.team_b_score);
  };
  const changedCount = matches.filter(isChanged).length;

  const handleSave = async () => {
    if (loadError || matches.length === 0) return;
    const payload = [];
    for (const m of matches) {
      const resolved = resolveScores(m.id);
      if (!resolved) {
        await ask({
          message: `Runde ${m.round_number} mangler point. Skriv det ene holds point, så regner vi det andet ud.`,
          notice: true,
        });
        return;
      }
      payload.push({
        id: m.id,
        team_a_score: resolved.a,
        team_b_score: resolved.b,
      });
    }

    const ok = await ask({
      message:
        `${changedCount === 1 ? '1 resultat bliver' : `${changedCount} resultater bliver`} rettet, og turnerings-ELO bliver regnet om for alle deltagere. Er det rigtigt?`,
      confirmLabel: 'Ja, gem',
      danger: true,
    });
    if (!ok) return;

    setBusy(true);
    try {
      const res = await adminCorrectAmericanoTournament(tournament.id, payload);
      await ask({
        message: `Resultaterne er rettet, og ELO er regnet om for ${res.elo?.players_updated ?? 'alle'} spillere.`,
        notice: true,
      });
      onSaved?.();
      onClose?.();
    } catch (e) {
      await ask({ message: mapUserFacingError(e, 'Resultaterne blev ikke gemt. Prøv igen.'), notice: true });
    } finally {
      setBusy(false);
    }
  };

  const canSave = !loading && !loadError && matches.length > 0;

  return (
    <AppModal
      open
      onClose={onClose}
      title="Ret resultater"
      showClose={!busy}
      maxWidth={520}
      zIndex={1100}
      closeOnBackdrop={!busy}
      closeOnEscape={!busy}
      footer={canSave ? (
        <div className="pm-vindue-actions pm-vindue-actions--row pm-admin-vindue-bund">
          <button type="button" className="pm-knap pm-knap--kant" onClick={onClose} disabled={busy}>Annuller</button>
          <button type="button" className="pm-knap" onClick={() => void handleSave()} disabled={busy || changedCount === 0}>
            {busy ? 'Gemmer…' : changedCount > 0 ? `Gem ${changedCount} ${changedCount === 1 ? 'rettelse' : 'rettelser'}` : 'Gem'}
          </button>
        </div>
      ) : null}
    >
      <div className="pm-vindue">
        <p className="pm-vindue-lead">
          {tournament.name}. Der spilles om {P} point. Ret det ene holds point, så regner vi det andet ud.
        </p>

        {loading ? (
          <div className="pm-vindue-ghost" role="status" aria-label="Henter kampe" />
        ) : loadError ? (
          <ErrorState title="Kampene kunne ikke hentes" copy="Der er ikke ændret noget. Tjek din forbindelse, og prøv igen." onRetry={() => void load()} />
        ) : matches.length === 0 ? (
          <EmptyState title="Ingen kampe" copy="Der er ingen kampe at rette i denne turnering." />
        ) : (
          matches.map((m) => {
            const row = scores[m.id] || { a: '', b: '' };
            const draft = resolveScores(m.id);
            const tooMany = [row.a, row.b].some((v) => Number(v) > P);
            return (
              <section key={m.id} className="pm-score-set pm-admin-point">
                <header className="pm-score-set-head">
                  <h3>Runde {m.round_number}</h3>
                  <span>{isChanged(m) ? 'Rettet' : `Bane ${m.court_index + 1}`}</span>
                </header>
                {[['a', pairName(m.team_a_p1, m.team_a_p2)], ['b', pairName(m.team_b_p1, m.team_b_p2)]].map(([side, name]) => (
                  <label key={side} className="pm-score-row">
                    <span className="pm-score-team">{name}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoComplete="off"
                      aria-label={`Point til ${name}, runde ${m.round_number}`}
                      value={row[side]}
                      onChange={(e) => typeScore(m.id, side, e.target.value)}
                      onFocus={(e) => e.target.select()}
                      disabled={busy}
                    />
                  </label>
                ))}
                {draft ? null : (
                  <p className="pm-score-msg pm-score-msg--error">
                    {tooMany ? `Der er kun ${P} point i en kamp.` : 'Resultatet mangler.'}
                  </p>
                )}
              </section>
            );
          })
        )}
      </div>
    </AppModal>
  );
}
