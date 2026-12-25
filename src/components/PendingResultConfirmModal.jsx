import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppModal } from './AppModal';
import { ResultatSvar } from './kampe/ResultatSvar';
import { supabase } from '../lib/supabase';
import { createNotification, createNotificationsForUsers } from '../lib/notifications';
import { resolveDisplayName } from '../lib/platformUtils';
import { hasGuest } from '../lib/matchGuests';
import { splitPlayersByTeam, teamFirstNames } from '../lib/matchTeams';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { mapUserFacingError } from '../lib/userFacingErrors';
import {
  REJECT_RESULT_CONFIRM,
  REJECT_RESULT_TOAST,
  canConfirmPadelMatchResult,
  confirmPadelMatchResult,
  filterConfirmablePendingResults,
  rejectPadelMatchResult,
} from '../lib/resolvePadelMatchResult';
import { buildKampe2v2DetailPath } from '../lib/kampeDetailRoutes.js';
import { parseProposalFocusId } from '../lib/playIntentUtils.js';

/**
 * Globalt pop-up som tvinger brugeren til at forholde sig til ubekræftede
 * resultater på kampe de selv spiller — men ikke selv har indsendt.
 *
 * Vises kun når der findes mindst ét ubekræftet resultat hvor:
 *   - brugeren er deltager i kampen (match_players)
 *   - brugeren IKKE er submitter (mr.submitted_by !== user.id)
 *   - mr.confirmed = false
 *
 * Brugeren har tre muligheder:
 *   - Bekræft resultat  → atomisk confirm + ELO RPC + notifikationer
 *   - Afvis resultat    → DELETE + notifikationer
 *   - Vis kampen        → naviger til kampen og luk popup midlertidigt
 */
export function PendingResultConfirmModal({ user, showToast }) {
  const navigate = useNavigate();
  const { search } = useLocation();
  const ask = useConfirm();
  const [pending, setPending] = useState([]); // [{ result, match, submitterName }]
  const [busy, setBusy] = useState(false);
  // Fejlen hører til ét resultat og følger ikke med over på det næste.
  const [failed, setFailed] = useState({ id: null, text: '' });
  const [dismissedIds, setDismissedIds] = useState(() => new Set());
  const reloadRef = useRef(null);

  const userId = user?.id;
  const isAdmin = user?.role === 'admin';
  const myDisplayName = resolveDisplayName(user, user);

  const load = useCallback(async () => {
    if (!userId) {
      setPending([]);
      return;
    }
    try {
      const { data: myPlayerRows, error: mpErr } = await supabase
        .from('match_players')
        .select('match_id')
        .eq('user_id', userId)
        .limit(2000);
      if (mpErr) throw mpErr;
      const matchIds = [...new Set((myPlayerRows || []).map((r) => r.match_id).filter(Boolean))];
      if (!matchIds.length) {
        setPending([]);
        return;
      }

      const { data: results, error: mrErr } = await supabase
        .from('match_results')
        .select('id, match_id, submitted_by, sets_won_team1, sets_won_team2, score_display, match_winner, created_at, set1_team1, set1_team2, set1_tb1, set1_tb2, set2_team1, set2_team2, set2_tb1, set2_tb2, set3_team1, set3_team2, set3_tb1, set3_tb2')
        .in('match_id', matchIds)
        .eq('confirmed', false)
        .neq('submitted_by', userId)
        .order('created_at', { ascending: true });
      if (mrErr) throw mrErr;
      if (!results?.length) {
        setPending([]);
        return;
      }

      const submitterIds = [...new Set(results.map((r) => r.submitted_by).filter(Boolean))];
      const matchIdsForResults = [...new Set(results.map((r) => r.match_id).filter(Boolean))];

      const [submittersRes, matchesRes, playersRes] = await Promise.all([
        submitterIds.length
          ? supabase.from('profiles').select('id, name, full_name').in('id', submitterIds)
          : Promise.resolve({ data: [] }),
        matchIdsForResults.length
          ? supabase.from('matches').select('id, date, time, time_end, court_name').in('id', matchIdsForResults)
          : Promise.resolve({ data: [] }),
        matchIdsForResults.length
          ? supabase.from('match_players').select('match_id, user_id, user_name, team, court_side, is_guest').in('match_id', matchIdsForResults)
          : Promise.resolve({ data: [] }),
      ]);

      const submitterById = {};
      (submittersRes.data || []).forEach((p) => { submitterById[p.id] = p; });
      const matchById = {};
      (matchesRes.data || []).forEach((m) => { matchById[m.id] = m; });
      const playersByMatchId = {};
      (playersRes.data || []).forEach((p) => {
        if (!p.match_id) return;
        if (!playersByMatchId[p.match_id]) playersByMatchId[p.match_id] = [];
        playersByMatchId[p.match_id].push(p);
      });

      const confirmableResults = filterConfirmablePendingResults({
        results,
        playersByMatchId,
        userId,
        isAdmin,
      });

      const merged = confirmableResults
        .filter((r) => matchById[r.match_id])
        .map((r) => ({
          result: r,
          match: matchById[r.match_id],
          players: playersByMatchId[r.match_id] || [],
          submitterName: resolveDisplayName(submitterById[r.submitted_by], submitterById[r.submitted_by]) || 'En spiller',
        }));
      setPending(merged);
    } catch (e) {
      console.warn('PendingResultConfirmModal load:', e?.message || e);
      setPending([]);
    }
  }, [isAdmin, userId]);

  reloadRef.current = load;

  useEffect(() => {
    void load();
  }, [load]);

  // Realtime: hent igen, når et resultat kommer ind eller ændrer sig, og når der lander en besked om
  // det (result_submitted: nyt resultat venter; result_confirmed/match_cancelled: en anden tog
  // stilling, så vinduet kan lukke).
  useEffect(() => {
    if (!userId) return undefined;
    const RELEVANT_TYPES = new Set([
      'result_submitted',
      'result_confirmed',
      'match_cancelled',
    ]);
    const channel = supabase
      .channel('pending-result-modal-' + userId)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: 'user_id=eq.' + userId,
        },
        (payload) => {
          const type = payload?.new?.type;
          if (type && RELEVANT_TYPES.has(type)) {
            if (reloadRef.current) void reloadRef.current();
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'match_results' },
        () => {
          if (reloadRef.current) void reloadRef.current();
        },
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [userId]);

  // Fallback: re-load når appen kommer i forgrunden eller får fokus.
  // Dækker iOS PWA hvor WebSocket dør i baggrunden, og almindelige
  // tab-skift hvor klienten missede et realtime-event.
  useEffect(() => {
    if (!userId) return undefined;
    const onVisible = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'visible') {
        if (reloadRef.current) void reloadRef.current();
      }
    };
    const onFocus = () => {
      if (reloadRef.current) void reloadRef.current();
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisible);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onFocus);
    }
    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisible);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', onFocus);
      }
    };
  }, [userId]);

  // Aktuelle "ikke-dismissede" pending-rækker
  const visible = pending.filter((p) => !dismissedIds.has(p.result.id));
  const current = visible[0];

  // Kommer man fra mailen eller beskeden "I er 4", svarer man på dét først. Ellers lå
  // "Bekræft resultat" for en gammel kamp øverst, og man kunne godkende det forkerte.
  if (parseProposalFocusId(search) || !current) return null;

  const { result, match, submitterName } = current;
  const totalCount = visible.length;
  const setError = (text) => setFailed({ id: result.id, text });

  const handleConfirm = async () => {
    setBusy(true);
    setError('');
    try {
      const outcome = await confirmPadelMatchResult({
        supabaseClient: supabase,
        createNotificationFn: createNotification,
        createNotificationsForUsersFn: createNotificationsForUsers,
        matchId: result.match_id,
        result,
        players: current.players,
        confirmedBy: userId,
        isAdmin,
      });
      if (!outcome.ok) {
        setError(outcome.reason || 'Du kan ikke bekræfte dette resultat.');
        await load();
        return;
      }
      showToast?.('Tak. Resultatet er bekræftet.', 'success');
      await load();
    } catch (e) {
      setError(mapUserFacingError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (!(await ask(REJECT_RESULT_CONFIRM))) return;
    setBusy(true);
    setError('');
    try {
      const rejectionAccess = canConfirmPadelMatchResult({
        result,
        players: current.players,
        confirmedBy: userId,
        isAdmin,
      });
      if (!rejectionAccess.ok) {
        setError(rejectionAccess.reason || 'Du kan ikke afvise dette resultat.');
        await load();
        return;
      }

      const rejection = await rejectPadelMatchResult({
        supabaseClient: supabase,
        createNotificationFn: createNotification,
        createNotificationsForUsersFn: createNotificationsForUsers,
        matchId: result.match_id,
        result,
        rejectedBy: userId,
        rejecterName: myDisplayName,
        onWarn: (notifyErr) => {
          console.warn('notify admins on modal reject:', notifyErr?.message || notifyErr);
        },
      });
      showToast?.(rejection.ok ? REJECT_RESULT_TOAST : rejection.reason, 'info');

      await load();
    } catch (e) {
      setError(mapUserFacingError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleViewMatch = () => {
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(result.id);
      return next;
    });
    navigate(buildKampe2v2DetailPath(result.match_id));
  };

  const { t1, t2 } = splitPlayersByTeam(current.players);

  return (
    <AppModal
      open
      onClose={() => {}}
      title="Bekræft resultat"
      maxWidthPreset="sm"
      zIndex={2900}
      closeOnBackdrop={false}
      closeOnEscape={false}
      closeOnBack={false}
    >
      <ResultatSvar
        submitterName={submitterName}
        match={match}
        matchResult={result}
        team1Names={teamFirstNames(t1, 'Hold 1', current.players, userId)}
        team2Names={teamFirstNames(t2, 'Hold 2', current.players, userId)}
        busy={busy}
        error={failed.id === result.id ? failed.text : ''}
        guestMatch={hasGuest(current.players)}
        note={totalCount > 1 ? `Du har ${totalCount} resultater, der venter på svar. Det næste kommer bagefter.` : ''}
        onConfirm={handleConfirm}
        onReject={handleReject}
        onViewMatch={handleViewMatch}
      />
    </AppModal>
  );
}
