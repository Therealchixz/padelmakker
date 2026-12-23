import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { DeltKort, DeltSide, DeltVenter } from '../components/DeltSide';
import { shareWhenLabel } from '../lib/matchShareText.js';
import { formatMatchDateDa } from '../lib/matchDisplayUtils';
import { buildKampeAmericanoDetailPath } from '../lib/kampeDetailRoutes';
import { buildPublicTournamentPath } from '../lib/publicShareRoutes';
import { authReturnSignupUrl } from '../lib/authReturnPath';
import { applyPublicShareMeta } from '../lib/publicShareMeta';
import { getTournamentFormatLabel } from '../features/americano/americanoDisplayUtils';

export function PublicTournamentPage() {
  const { tournamentId } = useParams();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const [row, setRow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!isSupabaseConfigured || !tournamentId) {
        setLoading(false);
        setError('konfiguration');
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const { data, error: rpcErr } = await supabase.rpc('public_americano_preview', { p_tournament_id: tournamentId });
        if (cancelled) return;
        if (rpcErr) throw rpcErr;
        if (!data?.found) {
          setRow(null);
          setError(data?.reason === 'past' ? 'past' : 'missing');
        } else {
          setRow(data);
        }
      } catch (e) {
        if (!cancelled) {
          setRow(null);
          setError(e?.message || 'fetch');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [tournamentId]);

  useEffect(() => {
    if (!row) return;
    const when = row.tournament_date ? formatMatchDateDa(row.tournament_date) : '';
    applyPublicShareMeta({
      pathname: buildPublicTournamentPath(row.id),
      title: `${row.name}${when ? ` · ${when}` : ''} | PadelMakker`,
      description: `${getTournamentFormatLabel(row.format)} på PadelMakker — ${row.participant_count}/${row.player_slots} tilmeldt. Opret gratis profil og deltag.`,
    });
  }, [row]);

  const ctaPrimary = () => {
    const returnPath = buildPublicTournamentPath(tournamentId);
    if (user && profile) {
      navigate(buildKampeAmericanoDetailPath(tournamentId));
      return;
    }
    navigate(authReturnSignupUrl(returnPath));
  };

  const ctaSecondary = () => {
    navigate(`/login?next=${encodeURIComponent(buildPublicTournamentPath(tournamentId))}`);
  };

  const loggedIn = Boolean(user && profile);

  if (loading) return <DeltSide><DeltVenter label="Henter turneringen" /></DeltSide>;

  if (!row) {
    return (
      <DeltSide>
        <h1>Turneringen er ikke åben længere</h1>
        <p className="pm-delt-note">
          {error === 'past'
            ? 'Den er spillet eller lukket.'
            : error === 'konfiguration' || error === 'missing'
              ? 'Linket virker ikke, eller også er tilmeldingen lukket.'
              : 'Vi kunne ikke hente turneringen. Tjek din forbindelse, og prøv igen.'}
        </p>
        <div className="pm-delt-knapper">
          {error === 'past' || error === 'missing' || error === 'konfiguration' ? null : (
            <button type="button" className="pm-knap" onClick={() => window.location.reload()}>Prøv igen</button>
          )}
          <button type="button" className="pm-knap pm-knap--lime" onClick={() => navigate('/events')}>Se andre turneringer</button>
        </div>
      </DeltSide>
    );
  }

  const total = Number(row.player_slots) || 0;
  const taken = Number(row.participant_count) || 0;
  const left = Math.max(0, total - taken);
  const open = row.status !== 'playing' && left > 0;
  const [day = '', time = ''] = shareWhenLabel({ date: row.tournament_date, time: row.time_slot }).split(' kl. ');

  return (
    <DeltSide>
      <p className="pm-delt-hvem">
        {getTournamentFormatLabel(row.format)}: {row.status === 'playing' ? 'turneringen er i gang' : left > 0 ? 'tilmeldingen er åben' : 'alle pladser er taget'}
      </p>
      <h1>{row.name}</h1>
      <DeltKort
        time={time}
        day={day}
        place={row.court_name || 'Bane ikke valgt endnu'}
        tags={row.points_per_match ? [`${row.points_per_match} point pr. kamp`] : []}
        description={row.description}
        taken={taken}
        total={total}
        seats={`${taken} af ${total} er tilmeldt`}
      >
        <button type="button" className="pm-knap pm-knap--lime" onClick={ctaPrimary}>
          {loggedIn ? 'Gå til turneringen' : open ? 'Opret gratis profil, og tilmeld dig' : 'Opret gratis profil'}
        </button>
        {loggedIn ? null : <button type="button" className="pm-knap pm-knap--kant" onClick={ctaSecondary}>Jeg har en profil: log ind</button>}
      </DeltKort>
      <p className="pm-delt-note">
        Af hensyn til privatlivet viser vi ikke her, hvem der er med. <Link to="/events">Se alle turneringer</Link>
      </p>
    </DeltSide>
  );
}
