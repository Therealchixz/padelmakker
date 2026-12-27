import { memo } from 'react';
import { availabilityTags } from '../lib/platformUtils';
import { calcAge, normalizeStringArrayField } from '../lib/profileUtils';
import { profileLevelDisplayText, formatPlaytomicLevel } from '../lib/padelLevelUtils';
import { getPlayerSeekingDetails, seekingActivityLabelDisplay } from '../lib/seekingActivityLabel';
import { isProfileMatchFeedVisible, isProfileMakkerFeedVisible } from '../lib/seekingFeedTtl';
import { DAYS_OF_WEEK } from '../lib/platformConstants';
import { aboutTagLabels } from '../lib/aboutTags';
import { resolveAmericanoEloDisplay } from '../features/americano/americanoDisplayUtils';

function InfoRow({ label, value }) {
  if (value == null || value === '' || value === '—') return null;
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

function Section({ title, children }) {
  return (
    <section>
      <h3>{title}</h3>
      <dl>{children}</dl>
    </section>
  );
}

const COURT_SIDE_LABELS = {
  backhand: 'Venstre side',
  forehand: 'Højre side',
  both: 'Begge sider',
};

/**
 * Read-only profiloversigt i admin — samme kerneinformation som Find makker / profil-modal.
 */
export const AdminUserProfileOverview = memo(function AdminUserProfileOverview({ profile, formatDateTime }) {
  if (!profile) return null;

  const p = profile;
  const games = Number(p.games_played) || 0;
  const wins = Number(p.games_won) || 0;
  const winPct = games > 0 ? `${Math.round((wins / games) * 100)}%` : '—';
  const age = calcAge(p.birth_year, p.birth_month, p.birth_day);
  const levelDisplay = profileLevelDisplayText(p.level);
  const americanoElo = resolveAmericanoEloDisplay(
    p._americanoEloDisplay ?? p.americano_elo_rating,
    p._americanoEloHistoryPreview,
  );
  const amPlayed = Number(p.americano_played) || 0;
  const seekingDetails = getPlayerSeekingDetails(p);
  const avail = availabilityTags(p);
  const days = normalizeStringArrayField(p.available_days);
  const courtLabel = COURT_SIDE_LABELS[p.court_side] || p.court_side || null;

  return (
    <div className="pm-admin-profil">
      <Section title="Konto">
        <InfoRow label="E-mail" value={p.email || '—'} />
        <InfoRow label="Rolle" value={p.role === 'admin' ? 'Admin' : 'Spiller'} />
        <InfoRow label="Oprettet" value={formatDateTime?.(p.created_at) || '—'} />
        <InfoRow label="Sidst aktiv" value={formatDateTime?.(p.last_active_at) || '—'} />
        {p.is_banned ? (
          <InfoRow label="Status" value={p.ban_reason ? `Udelukket: ${p.ban_reason}` : 'Udelukket'} />
        ) : (
          <InfoRow label="Status" value="Aktiv" />
        )}
        <InfoRow label="SMS-bekræftelse" value={p.phone_verification_exempt ? 'Undtaget' : 'Kræves'} />
      </Section>

      <Section title="Profil">
        <InfoRow
          label="Niveau (præcis)"
          value={levelDisplay || (p.level != null ? formatPlaytomicLevel(p.level) : null)}
        />
        <InfoRow label="Spillestil" value={p.play_style || null} />
        <InfoRow label="Foretrukket side" value={courtLabel} />
        <InfoRow label="Område" value={p.area || null} />
        <InfoRow label="By" value={p.city || null} />
        <InfoRow label="Korte svar" value={aboutTagLabels(p.about_tags).join(', ') || null} />
        <InfoRow label="Om spilleren" value={p.bio || null} />
        <InfoRow label="Alder" value={age ? `${age} år` : null} />
      </Section>

      <Section title="Statistik (2v2)">
        <InfoRow label="ELO" value={p.elo_rating != null ? String(p.elo_rating) : null} />
        <InfoRow label="Kampe" value={games > 0 ? String(games) : games === 0 ? '0' : null} />
        <InfoRow label="Sejre" value={games > 0 ? String(wins) : games === 0 ? '0' : null} />
        <InfoRow label="Vundet" value={winPct} />
      </Section>

      <Section title="Statistik (Americano/Mexicano)">
        <InfoRow label="ELO" value={String(americanoElo)} />
        <InfoRow label="Americano/Mexicano spillet" value={amPlayed > 0 ? String(amPlayed) : amPlayed === 0 ? '0' : null} />
        <InfoRow label="V / U / T" value={
          amPlayed > 0
            ? `${Number(p.americano_wins) || 0} / ${Number(p.americano_draws) || 0} / ${Number(p.americano_losses) || 0}`
            : null
        }
        />
      </Section>

      <Section title="Tilgængelighed">
        <InfoRow label="Tidspunkter" value={avail.length > 0 ? avail.join(', ') : 'Ikke angivet'} />
        <InfoRow label="Spilledage" value={DAYS_OF_WEEK.filter(({ key }) => days.includes(key)).map(({ label }) => label).join(', ') || null} />
      </Section>

      <Section title="Synlighed og søgning">
        <InfoRow
          label="Aktivitet"
          value={
            isProfileMatchFeedVisible(p) || isProfileMakkerFeedVisible(p)
              ? seekingActivityLabelDisplay(p)
              : 'Ikke synlig i feed'
          }
        />
        <InfoRow label="Søger kamp" value={p.seeking_match ? 'Ja' : 'Nej'} />
        <InfoRow
          label="Besked om nye kampe"
          value={p.match_watch_enabled ? 'Ja' : 'Nej'}
        />
        <InfoRow
          label="Besked om nye makkere"
          value={p.makker_watch_enabled ? 'Ja' : 'Nej'}
        />
        {p.intent_now ? <InfoRow label="Vil gerne nu" value={p.intent_now} /> : null}
        {seekingDetails?.blocks?.map((block) => (
          <InfoRow
            key={block.type}
            label={block.label}
            value={[
              block.sinceLabel ? `Siden ${block.sinceLabel}` : '',
              ...(block.details?.length ? block.details : [block.line]),
            ].filter(Boolean).join(' · ')}
          />
        ))}
      </Section>
    </div>
  );
});
