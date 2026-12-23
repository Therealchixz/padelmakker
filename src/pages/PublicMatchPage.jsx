import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { DeltKort, DeltSide, DeltVenter } from '../components/DeltSide';
import { parseMatchLevelRange } from '../lib/matchLevelRange';
import { formatMatchLevelRangeLabel } from '../lib/padelLevelUtils';
import { buildKampe2v2DetailPath } from '../lib/kampeDetailRoutes';
import { buildPublicMatchPath } from '../lib/publicShareRoutes';
import { authReturnSignupUrl } from '../lib/authReturnPath';
import { applyPublicShareMeta } from '../lib/publicShareMeta';
import { matchPreviewMeta, shareCourtLabel, shareSpotsLeft, shareWhenLabel } from '../lib/matchShareText.js';

export function PublicMatchPage() {
  const { matchId } = useParams();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const [row, setRow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!isSupabaseConfigured || !matchId) {
        setLoading(false);
        setError('konfiguration');
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const { data, error: rpcErr } = await supabase.rpc('public_match_preview', { p_match_id: matchId });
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
  }, [matchId]);

  useEffect(() => {
    if (!row) return;
    const meta = matchPreviewMeta(row);
    applyPublicShareMeta({
      pathname: buildPublicMatchPath(row.id),
      title: `${meta.title} | PadelMakker`,
      description: meta.description,
    });
  }, [row]);

  const ctaPrimary = () => {
    const returnPath = buildPublicMatchPath(matchId);
    if (user && profile) {
      navigate(buildKampe2v2DetailPath(matchId));
      return;
    }
    navigate(authReturnSignupUrl(returnPath));
  };

  const ctaSecondary = () => {
    navigate(`/login?next=${encodeURIComponent(buildPublicMatchPath(matchId))}`);
  };

  const loggedIn = Boolean(user && profile);

  if (loading) return <DeltSide><DeltVenter label="Henter kampen" /></DeltSide>;

  if (!row) {
    return (
      <DeltSide>
        <h1>Kampen er ikke åben længere</h1>
        <p className="pm-delt-note">
          {error === 'past'
            ? 'Den er spillet eller lukket. Der kommer hele tiden nye kampe.'
            : error === 'konfiguration' || error === 'missing'
              ? 'Linket virker ikke, eller også er kampen lukket.'
              : 'Vi kunne ikke hente kampen. Tjek din forbindelse, og prøv igen.'}
        </p>
        <div className="pm-delt-knapper">
          {error === 'past' || error === 'missing' || error === 'konfiguration' ? null : (
            <button type="button" className="pm-knap" onClick={() => window.location.reload()}>Prøv igen</button>
          )}
          <button type="button" className="pm-knap pm-knap--lime" onClick={() => navigate(loggedIn ? '/dashboard/kampe' : '/opret')}>
            {loggedIn ? 'Se åbne kampe' : 'Opret profil, og find en kamp'}
          </button>
        </div>
      </DeltSide>
    );
  }

  const prefs = parseMatchLevelRange(row.level_range);
  const court = shareCourtLabel(row);
  const left = shareSpotsLeft(row);
  const [day = '', time = ''] = shareWhenLabel(row).split(' kl. ');

  return (
    <DeltSide>
      <p className="pm-delt-hvem">{row.creator_first_name || 'En spiller'} har oprettet en padelkamp (2v2)</p>
      <h1>{row.status === 'in_progress' ? 'Kampen er i gang' : left > 0 ? `Mangler ${left} ${left === 1 ? 'spiller' : 'spillere'}` : 'Kampen er fuld'}</h1>
      <DeltKort
        time={time}
        day={day}
        place={court || 'Bane ikke valgt endnu'}
        tags={[
          formatMatchLevelRangeLabel(prefs?.min, prefs?.max) || 'Alle niveauer',
          ...(row.match_type === 'closed' ? ['Skal godkendes'] : []),
        ]}
        description={row.description}
        taken={Number(row.current_players) || 0}
        total={Number(row.max_players) || 4}
        seats={`${row.current_players} af ${row.max_players} er med`}
      >
        <button type="button" className="pm-knap pm-knap--lime" onClick={ctaPrimary}>
          {loggedIn ? 'Gå til kampen' : left > 0 ? 'Opret gratis profil, og meld dig til' : 'Opret gratis profil'}
        </button>
        {loggedIn ? null : <button type="button" className="pm-knap pm-knap--kant" onClick={ctaSecondary}>Jeg har en profil: log ind</button>}
      </DeltKort>
      <p className="pm-delt-note">
        PadelMakker er gratis. Af hensyn til privatlivet viser vi ikke her, hvem der er med.{' '}
        <Link to="/kampagne/forste-200">Se Første 200-kampagnen</Link>
      </p>
    </DeltSide>
  );
}
