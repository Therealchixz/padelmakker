import test from 'node:test';
import assert from 'node:assert/strict';

import {
  canConfirmPadelMatchResult,
  confirmPadelMatchResult,
  ownPendingResult,
  filterConfirmablePendingResults,
  rejectPadelMatchResult,
} from '../../src/lib/resolvePadelMatchResult.js';

const resultRow = {
  id: 'result-1',
  match_id: 'match-1',
  submitted_by: 'submitter',
  set1_team1: 6,
  set1_team2: 2,
  set2_team1: 2,
  set2_team2: 6,
  set3_team1: 6,
  set3_team2: 7,
  set3_tb1: 5,
  set3_tb2: 7,
};

const players = [
  { user_id: 'submitter', team: 1 },
  { user_id: 'partner', team: 1 },
  { user_id: 'confirmer', team: 2 },
  { user_id: 'opponent', team: 2 },
];

function createSupabaseDecisionMock({ admins = [], rpcResult = null, rpcError = null, removed = [{ id: 'result-1' }] } = {}) {
  const calls = [];
  return {
    calls,
    client: {
      rpc(fnName, params) {
        calls.push({ action: 'rpc', fnName, params });
        if (rpcError) return { data: null, error: rpcError };
        return {
          data: rpcResult ?? {
            success: true,
            elo: { success: true, players_updated: 4 },
          },
          error: null,
        };
      },
      from(table) {
        return {
          update(payload) {
            calls.push({ table, action: 'update', payload });
            return {
              async eq(column, value) {
                calls.push({ table, action: 'update_eq', column, value });
                return { error: null };
              },
            };
          },
          delete() {
            calls.push({ table, action: 'delete' });
            return {
              eq(column, value) {
                calls.push({ table, action: 'delete_eq', column, value });
                return { select: async () => ({ data: removed, error: null }) };
              },
            };
          },
          select(columns) {
            calls.push({ table, action: 'select', columns });
            return {
              eq(column, value) {
                calls.push({ table, action: 'select_eq', column, value });
                return {
                  async neq(neqColumn, neqValue) {
                    calls.push({ table, action: 'select_neq', column: neqColumn, value: neqValue });
                    return { data: admins, error: null };
                  },
                };
              },
            };
          },
        };
      },
    },
  };
}

test('canConfirmPadelMatchResult only allows the opposing team or admin to confirm', () => {
  assert.deepEqual(canConfirmPadelMatchResult({
    result: resultRow,
    players,
    confirmedBy: 'confirmer',
    isAdmin: false,
  }), { ok: true });

  assert.deepEqual(canConfirmPadelMatchResult({
    result: resultRow,
    players,
    confirmedBy: 'partner',
    isAdmin: false,
  }), {
    ok: false,
    reason: 'Resultatet skal bekræftes af en spiller fra modstanderholdet.',
  });

  assert.deepEqual(canConfirmPadelMatchResult({
    result: resultRow,
    players,
    confirmedBy: 'partner',
    isAdmin: true,
  }), { ok: true });
});

test('canConfirmPadelMatchResult lets a player confirm a neutral admin-submitted result', () => {
  assert.deepEqual(canConfirmPadelMatchResult({
    result: { ...resultRow, submitted_by: 'admin-user' },
    players,
    confirmedBy: 'partner',
    isAdmin: false,
  }), { ok: true });
});

test('filterConfirmablePendingResults hides same-team pending results from the modal and badge', () => {
  const results = [
    { ...resultRow, id: 'same-team-result', submitted_by: 'submitter' },
    { ...resultRow, id: 'opponent-result', submitted_by: 'confirmer' },
  ];
  const playersByMatchId = {
    'match-1': players,
  };

  assert.deepEqual(
    filterConfirmablePendingResults({
      results,
      playersByMatchId,
      userId: 'partner',
      isAdmin: false,
    }).map((result) => result.id),
    ['opponent-result'],
  );
});

test('confirmPadelMatchResult rejects same-team confirmation before touching the database', async () => {
  const supabase = createSupabaseDecisionMock();
  const notifications = [];
  const eloCalls = [];

  const outcome = await confirmPadelMatchResult({
    supabaseClient: supabase.client,
    calculateAndApplyEloFn: async (...args) => {
      eloCalls.push(args);
      return { success: true, data: { players_updated: 4 } };
    },
    createNotificationFn: async (...args) => notifications.push(args),
    matchId: 'match-1',
    result: resultRow,
    players,
    confirmedBy: 'partner',
    isAdmin: false,
    showToast: () => {},
  });

  assert.deepEqual(outcome, {
    ok: false,
    reason: 'Resultatet skal bekræftes af en spiller fra modstanderholdet.',
  });
  assert.deepEqual(supabase.calls, []);
  assert.deepEqual(eloCalls, []);
  assert.deepEqual(notifications, []);
});

test('confirmPadelMatchResult confirms result, applies ELO and notifies all players with tiebreak score', async () => {
  const supabase = createSupabaseDecisionMock();
  const notifications = [];

  const outcome = await confirmPadelMatchResult({
    supabaseClient: supabase.client,
    createNotificationFn: async (...args) => {
      notifications.push(args);
      return null;
    },
    matchId: 'match-1',
    result: resultRow,
    players,
    confirmedBy: 'confirmer',
    showToast: () => {},
  });

  assert.deepEqual(outcome, {
    ok: true,
    eloApplied: true,
    scoreDisplay: '6-2, 2-6, 6-7 (TB 5-7)',
    playersUpdated: 4,
  });
  assert.deepEqual(supabase.calls[0], {
    action: 'rpc',
    fnName: 'confirm_match_result_and_apply_elo',
    params: { p_match_result_id: 'result-1' },
  });
  assert.deepEqual(notifications.map((n) => n[0]), ['submitter', 'partner', 'confirmer', 'opponent']);
  assert.equal(notifications.every((n) => n[1] === 'result_confirmed'), true);
  assert.equal(notifications.every((n) => String(n[3]).includes('6-7 (TB 5-7)')), true);
});

test('confirmPadelMatchResult throws when atomic RPC fails so confirmation rolls back', async () => {
  const supabase = createSupabaseDecisionMock({
    rpcError: { message: 'ELO application failed: RPC failed' },
  });
  const notifications = [];

  await assert.rejects(
    async () => {
      await confirmPadelMatchResult({
        supabaseClient: supabase.client,
        createNotificationFn: async (...args) => notifications.push(args),
        matchId: 'match-1',
        result: resultRow,
        players,
        confirmedBy: 'confirmer',
        showToast: () => {},
      });
    },
    (err) => String(err?.message || err).includes('ELO application failed'),
  );
  assert.equal(notifications.length, 0);
});

test('nåede makkeren at bekræfte først, er det ikke en fejl, og de andre får ikke besked to gange', async () => {
  const supabase = createSupabaseDecisionMock({ rpcResult: { error: 'Resultatet er allerede bekræftet' } });
  const notifications = [];
  const outcome = await confirmPadelMatchResult({
    supabaseClient: supabase.client,
    createNotificationFn: async (...args) => notifications.push(args),
    matchId: 'match-1',
    result: resultRow,
    players,
    confirmedBy: 'confirmer',
  });
  assert.equal(outcome.ok, true);
  assert.equal(outcome.already, true);
  assert.equal(notifications.length, 0);
});

test('har en anden allerede svaret, siger appen ikke, at resultatet er afvist', async () => {
  const supabase = createSupabaseDecisionMock({ removed: [] });
  const notifications = [];
  const outcome = await rejectPadelMatchResult({
    supabaseClient: supabase.client,
    createNotificationFn: async (...args) => notifications.push(args),
    matchId: 'match-1',
    result: resultRow,
    rejectedBy: 'confirmer',
    rejecterName: 'Bo',
  });
  assert.equal(outcome.ok, false);
  assert.match(outcome.reason, /allerede svaret/);
  assert.equal(notifications.length, 0);
});

test('kun ens eget resultat kan rettes, og kun til det er bekræftet', () => {
  const mine = { submitted_by: 'a', confirmed: false };
  assert.equal(ownPendingResult(mine, 'a'), mine);
  assert.equal(ownPendingResult(mine, 'b'), null);
  assert.equal(ownPendingResult({ ...mine, confirmed: true }, 'a'), null);
  assert.equal(ownPendingResult(null, 'a'), null);
});

test('confirmPadelMatchResult returns RPC validation error without notifying', async () => {
  const supabase = createSupabaseDecisionMock({
    rpcResult: { error: 'Kun modstanderholdet kan bekræfte' },
  });
  const notifications = [];

  const outcome = await confirmPadelMatchResult({
    supabaseClient: supabase.client,
    createNotificationFn: async (...args) => notifications.push(args),
    matchId: 'match-1',
    result: resultRow,
    players,
    confirmedBy: 'confirmer',
    showToast: () => {},
  });

  assert.deepEqual(outcome, {
    ok: false,
    reason: 'Kun modstanderholdet kan bekræfte',
    eloApplied: false,
  });
  assert.equal(notifications.length, 0);
});

test('rejectPadelMatchResult deletes result and notifies submitter plus admins', async () => {
  const supabase = createSupabaseDecisionMock({
    admins: [{ id: 'admin-1' }, { id: 'admin-2' }],
  });
  const notifications = [];

  const outcome = await rejectPadelMatchResult({
    supabaseClient: supabase.client,
    createNotificationFn: async (...args) => {
      notifications.push(args);
      return null;
    },
    matchId: 'match-1',
    result: resultRow,
    rejectedBy: 'confirmer',
    rejecterName: 'Bo',
  });

  assert.deepEqual(outcome, { ok: true, adminsNotified: 2, submitterNotified: true });
  assert.deepEqual(supabase.calls.slice(0, 2), [
    { table: 'match_results', action: 'delete' },
    { table: 'match_results', action: 'delete_eq', column: 'id', value: 'result-1' },
  ]);
  assert.deepEqual(notifications.map((n) => n[0]), ['submitter', 'admin-1', 'admin-2']);
  assert.equal(notifications.every((n) => n[1] === 'result_submitted'), true);
  assert.equal(notifications.every((n) => String(n[3]).includes('afvist')), true);
});
