import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppModal } from './AppModal';
import PadelMatchResultInput from './PadelMatchResultInput';
import { EmptyState, ErrorState } from './ScreenState';
import { supabase } from '../lib/supabase';
import { adminCorrectLeagueMatch } from '../lib/adminCorrectLeagueMatch';
import { resolveLigaMatchSystem } from '../lib/ligaSchedule';
import { leagueMatchToPadelResult, parseLeagueSets } from '../lib/ligaStandings';
import { formatSubmittedPadelScore } from '../lib/matchResultScore';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { LigaMatchRow } from '../dashboard/LigaParts';

const turnSet = (set) => ({
  ...set,
  gamesTeam1: set.gamesTeam2,
  gamesTeam2: set.gamesTeam1,
  tiebreakTeam1: set.tiebreakTeam2,
  tiebreakTeam2: set.tiebreakTeam1,
});

/** Admin retter et liga-resultat. Sættene tastes ind som hos spillerne (ejeren 23. dec. 2026). */
export function AdminLeagueResultEditor({ league, onClose, onSaved }) {
  const ask = useConfirm();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [teams, setTeams] = useState([]);
  const [matches, setMatches] = useState([]);
  const [editing, setEditing] = useState(null);

  const teamsById = useMemo(() => Object.fromEntries(teams.map((t) => [t.id, t])), [teams]);
  const teamName = (id) => teamsById[id]?.name || 'Hold';

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [tRes, mRes] = await Promise.all([
        supabase.from('league_teams').select('*').eq('league_id', league.id),
        supabase
          .from('league_matches')
          .select('*')
          .eq('league_id', league.id)
          .order('round_number', { ascending: true }),
      ]);
      if (tRes.error) throw tRes.error;
      if (mRes.error) throw mRes.error;
      setTeams(tRes.data || []);
      setMatches(mRes.data || []);
    } catch (e) {
      console.warn('AdminLeagueResultEditor load:', e);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [league.id]);

  useEffect(() => {
    void load();
  }, [load]);

  // En runde, hvor holdet sidder over, har intet resultat at rette.
  const played = matches.filter((m) => m.status === 'reported' && m.team2_id);
  const rounds = [...new Set(played.map((m) => m.round_number))];

  /** I knockout er vinderen allerede sat ind i næste runde, og den kamp følger ikke med. */
  const nextRoundWarning = (match, winnerId) => {
    if (winnerId === match.winner_id || resolveLigaMatchSystem(league) !== 'knockout') return '';
    const next = matches.find((m) => Number(m.round_number) > Number(match.round_number)
      && [m.team1_id, m.team2_id].includes(match.winner_id));
    return next
      ? ` Bemærk: ${teamName(match.winner_id)} er allerede sat ind i runde ${next.round_number}. Den kamp bliver ikke ændret.`
      : '';
  };

  const save = async (match, result) => {
    const oneWon = result.winner === 'team1';
    const winnerId = oneWon ? match.team1_id : match.team2_id;
    // Skrives med vinderens tal først, så teksten kan læses højt.
    const score = formatSubmittedPadelScore(oneWon ? result.sets : result.sets.map(turnSet));
    const ok = await ask({
      message: `${teamName(winnerId)} vandt ${score}. Stillingen bliver regnet om. Er det rigtigt?${nextRoundWarning(match, winnerId)}`,
      confirmLabel: 'Ja, gem',
      danger: true,
    });
    if (!ok) return;

    setBusy(true);
    try {
      await adminCorrectLeagueMatch(match.id, winnerId, score);
      setEditing(null);
      await load();
      onSaved?.();
      await ask({ message: 'Resultatet er rettet, og stillingen er regnet om.', notice: true });
    } catch (e) {
      await ask({ message: e?.message || 'Resultatet blev ikke gemt. Prøv igen.', notice: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppModal
      open
      onClose={onClose}
      ariaLabel="Ret liga-resultater"
      maxWidth={520}
      zIndex={1100}
      closeOnBackdrop={!busy}
      closeOnEscape={!busy}
      showClose={!busy}
      contentStyle={{ maxHeight: '92vh' }}
    >
      <div className="pm-modal-body pm-modal-body--compact" style={{ overflowY: 'auto', maxHeight: '92vh' }}>
        {editing ? (
          <fieldset className="pm-ld-edit-form" disabled={busy}>
            <PadelMatchResultInput
              key={editing.id}
              playersEditable={false}
              // De første ligaer blev spillet med ét sæt. Ellers er en ligakamp bedst af tre.
              allowOneSet={parseLeagueSets(editing.score_text).length <= 1}
              title="Ret resultat"
              submitLabel={busy ? 'Gemmer…' : 'Gem'}
              note={`${league.name}, runde ${editing.round_number}. Stillingen bliver regnet om med det samme.`}
              initialData={leagueMatchToPadelResult(editing, teamName(editing.team1_id), teamName(editing.team2_id))}
              onSubmit={(result) => { void save(editing, result); }}
              onCancel={() => setEditing(null)}
            />
          </fieldset>
        ) : (
          <>
            <h2 className="pm-score-title">Ret liga-resultater</h2>
            <p className="pm-ld-edit-lead">{league.name}. Vælg den kamp, der skal rettes.</p>
            {loading ? (
              <p className="pm-ld-edit-lead" role="status">Henter kampe…</p>
            ) : loadError ? (
              <ErrorState title="Kampene kunne ikke hentes" onRetry={() => void load()} />
            ) : played.length === 0 ? (
              <EmptyState title="Ingen resultater endnu" copy="Der er ingen spillede kampe at rette i denne liga." />
            ) : (
              rounds.map((round) => (
                <section key={round}>
                  <h3 className="pm-ld-edit-round">Runde {round}</h3>
                  <div className="pm-kd-card pm-ld-list">
                    {played.filter((m) => m.round_number === round).map((m) => (
                      <div key={m.id} className="pm-ld-edit-row">
                        <LigaMatchRow match={m} teamsById={teamsById} />
                        <button
                          type="button"
                          className="pm-ld-edit-btn"
                          aria-label={`Ret ${teamName(m.team1_id)} mod ${teamName(m.team2_id)}`}
                          onClick={() => setEditing(m)}
                        >
                          Ret
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              ))
            )}
          </>
        )}
      </div>
    </AppModal>
  );
}
