import { supabase } from './supabase';

const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** Det, knappen siger, når vi ved, hvordan det gik. Null = ikke afgjort endnu. */
export function testPushText(row) {
  if (row?.state === 'sent') return { ok: true, text: 'Testen er sendt. Kig på telefonen.' };
  if (row?.state === 'failed') {
    return {
      ok: false,
      text: row.reason === 'no_device'
        ? 'Telefonen er ikke tilmeldt længere. Slå fra og til igen.'
        : 'Testen kom ikke af sted. Prøv igen om lidt.',
    };
  }
  return null;
}

/** Sender en test ad samme vej som alle andre beskeder, og venter på at høre, om den kom af sted. */
export async function sendTestPush() {
  const { data: id, error } = await supabase.rpc('send_test_push');
  if (error) {
    console.warn('send_test_push:', error.message || error);
    return { ok: false, text: /for mange|rate|vent/i.test(error.message || '') ? 'Du har testet mange gange. Vent lidt.' : 'Testen fejlede. Prøv igen.' };
  }
  for (let i = 0; i < 8; i++) {
    await wait(i ? 1200 : 700);
    const { data: row } = await supabase.from('push_outbox').select('state, reason').eq('id', id).maybeSingle();
    const answer = testPushText(row);
    if (answer) return answer;
  }
  return { ok: false, text: 'Testen er på vej, men det tager længere tid end normalt.' };
}
