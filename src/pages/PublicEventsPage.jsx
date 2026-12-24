import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { formatTimeSlotDa } from '../lib/matchDisplayUtils';
import { buildPublicTournamentPath } from '../lib/publicShareRoutes';
import { authReturnSignupUrl } from '../lib/authReturnPath';
import { KampeCard, seatsLabel } from '../components/kampe/KampeCard';
import { KampeDayList, KampeListSkeleton } from '../components/kampe/KampeListParts';
import { PublicPanel } from '../components/PublicPanel';
import { PublicSiteHeader } from '../components/PublicSiteHeader';
import { PublicSiteFooter } from '../components/PublicSiteFooter';
import { EmptyState, ErrorState } from '../components/ScreenState';

/** Kommende turneringer uden login: samme kort og dage som under Kampe. Aldrig deltagernes navne. */
export function PublicEventsPage() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const loggedIn = Boolean(user && profile);

  const load = useCallback(async () => {
    setFailed(false);
    if (!isSupabaseConfigured) {
      setFailed(true);
      return;
    }
    const { data, error } = await supabase.rpc('public_upcoming_americano_events', { p_limit: 40 });
    if (error) setFailed(true);
    else setRows(Array.isArray(data) ? data : []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** Tom liste: opret profil, og land direkte dér, hvor man opretter en turnering. */
  const startTournament = () => navigate(
    loggedIn ? '/dashboard/kampe?format=americano&create=1' : authReturnSignupUrl('/dashboard/kampe'),
  );

  return (
    <div className="pm-root pm-brand pm-pub pm-pub-page">
      <PublicSiteHeader />
      <main className="pm-pub-inner pm-pub-main pm-tekst">
        <div className="pm-tekst-top">
          <h1 className="pm-pub-h1">Turneringer</h1>
          <p className="pm-pub-lead">Americano og Mexicano, du kan melde dig til, eller som er i gang lige nu.</p>
        </div>
        <div className="pm-tekst-krop">
          {failed ? <ErrorState title="Turneringerne kunne ikke hentes" onRetry={load} /> : null}
          {!failed && !rows ? <KampeListSkeleton label="Henter turneringer" /> : null}
          {!failed && rows?.length === 0 ? (
            <EmptyState
              title="Ingen turneringer lige nu"
              copy="Du kan selv starte en Americano og invitere dine makkere."
              primary={{ label: loggedIn ? 'Opret turnering' : 'Opret gratis profil', onClick: startTournament }}
              secondary={loggedIn ? null : { label: 'Log ind', onClick: () => navigate('/login') }}
            />
          ) : null}
          {!failed && rows?.length > 0 ? (
            <KampeDayList
              items={rows}
              getDate={(row) => row.tournament_date}
              renderItem={(row) => <EventCard key={row.id} row={row} onOpen={() => navigate(buildPublicTournamentPath(row.id))} />}
            />
          ) : null}
          {!loggedIn && rows?.length > 0 ? (
            <PublicPanel title="Vil du være med?" copy="Med en gratis profil kan du melde dig til og følge din stilling." label="Opret gratis profil" to="/opret" />
          ) : null}
        </div>
      </main>
      <PublicSiteFooter />
    </div>
  );
}

function EventCard({ row, onOpen }) {
  const left = Math.max(0, (Number(row.player_slots) || 0) - (Number(row.participant_count) || 0));
  const playing = row.status === 'playing';
  const open = row.status === 'registration' && left > 0;
  return (
    <KampeCard
      lead={formatTimeSlotDa(row.time_slot)}
      title={row.name}
      meta={String(row.court_name || '').trim() || 'Bane ikke valgt endnu'}
      tags={playing ? [{ label: 'I gang', tone: 'live' }] : []}
      detail={row.points_per_match ? `${row.points_per_match} point pr. kamp` : ''}
      seats={playing ? '' : seatsLabel(left)}
      seatsTone={open ? 'open' : 'quiet'}
      dull={!open && !playing}
      action={open ? { label: 'Tilmeld mig' } : { label: 'Se turneringen', secondary: true }}
      onOpen={onOpen}
    />
  );
}
