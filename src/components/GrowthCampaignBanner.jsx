import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Gift } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { useScreenState } from '../lib/screenCache';
import {
  fetchMyGrowthCampaignStatus,
  formatCampaignSpotsLabel,
  tryAutoEnrollGrowthCampaign,
} from '../lib/growthCampaign';
import '../styles/vindue.css';

export function GrowthCampaignBanner() {
  const { user } = useAuth();
  // Huskes, så banneret ikke skubber Hjem ned igen, hver gang man kommer tilbage.
  const [status, setStatus] = useScreenState(`growth-campaign:${user?.id || ''}`, null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next = await tryAutoEnrollGrowthCampaign();
      if (!cancelled) setStatus(next);
    })();
    return () => { cancelled = true; };
  }, [setStatus]);

  if (!status?.found) return null;

  const spots = formatCampaignSpotsLabel(status);
  const rules = <Link to="/kampagne/forste-200">Se regler</Link>;

  if (status.is_winner) {
    return (
      <CampaignCard title="Tillykke, du vandt Første 200!" won>
        Du blev trukket som vinder med lod nr. {status.entry_number}. Vi kontakter dig snart om præmien.
      </CampaignCard>
    );
  }
  if (status.draw_completed) {
    return status.enrolled ? (
      <CampaignCard title="Lodtrækningen er slut">
        Første 200 er trukket. Dit lod var nr. {status.entry_number}. Tak, fordi du var med!
      </CampaignCard>
    ) : null;
  }
  if (status.enrolled && status.entry_number) {
    return (
      <CampaignCard title="Du er med i Første 200">
        Dit lodnummer er <strong>{status.entry_number}</strong>. {spots} pladser er taget. {rules}
      </CampaignCard>
    );
  }
  if (status.is_open) {
    return (
      <CampaignCard title="Første 200: vær med i lodtrækningen">
        {status.qualified
          ? 'Du er klar og bliver tilmeldt automatisk.'
          : 'Udfyld din profil, og bekræft e-mail og telefon for at være med.'}
        {' '}{spots} pladser er taget. {rules}
      </CampaignCard>
    );
  }
  if (status.campaign_full && !status.enrolled) {
    return <CampaignCard title="Første 200 er fyldt">{spots} pladser er taget. Tak for interessen!</CampaignCard>;
  }
  return null;
}

/** Kortet på Hjem om lodtrækningen. */
function CampaignCard({ title, won = false, children }) {
  return (
    <section className="pm-spoerg pm-kampagne">
      <span className={won ? 'pm-vindue-mark pm-kampagne-mark--vandt' : 'pm-vindue-mark'} aria-hidden><Gift size={22} strokeWidth={2.25} /></span>
      <div>
        <h2>{title}</h2>
        <p>{children}</p>
      </div>
    </section>
  );
}

/** Hook til dashboard auto-enroll uden banner. */
export function useGrowthCampaignAutoEnroll() {
  useEffect(() => {
    void tryAutoEnrollGrowthCampaign().then((s) => {
      if (s?.enrolled) void fetchMyGrowthCampaignStatus();
    });
  }, []);
}
