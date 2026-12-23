import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { mailReturnRows, mailSentSummary } from '../lib/mailReturnStats.js';

const DAYS = 30;

/** Admin: hvor mange kom tilbage til appen via et link i en mail. */
export function AdminMailReturnsCard() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: rpcError } = await supabase.rpc('admin_mail_return_stats', { p_days: DAYS });
    if (rpcError) setError('Kunne ikke hente tallene.');
    else setStats(data || null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = mailReturnRows(stats);

  return (
    <section className="pm-admin-kort pm-admin-tal">
      <header className="pm-admin-kort-top"><h2>Hvor kommer folk ind fra?</h2></header>
      <p className="pm-admin-stille">
        Personer, der trykkede på et link i en mail eller en delt kamp og bagefter var logget ind, de sidste {DAYS} dage.
        {stats ? ` ${mailSentSummary(stats)}.` : ''}
      </p>
      {error ? <p className="pm-admin-error-msg">{error}</p> : null}
      {loading && !stats ? (
        <div className="pm-vindue-ghost" role="status" aria-label="Henter" />
      ) : (
        <dl>
          {rows.map((r) => (
            <div key={r.kilde}><dt>{r.label}</dt><dd>{r.personer} {r.personer === 1 ? 'person' : 'personer'}</dd></div>
          ))}
        </dl>
      )}
    </section>
  );
}
