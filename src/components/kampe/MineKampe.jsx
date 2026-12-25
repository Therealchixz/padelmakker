/**
 * "Mine kampe": alt, du er med i, på tværs af formater (ejeren 16. dec. 2026). Kommende står
 * dag for dag med samme kort som listen over åbne kampe, så man genkender kampen (ejeren
 * 22. dec. 2026). Øverst et lime banner, når du skal gøre noget (starte kampen, indtaste eller
 * bekræfte resultatet), og et roligt banner, når I venter på modstanderne. De spillede kampe
 * er rækker med Vundet/Tabt/Uafgjort, score og ELO-ændring. Data kommer fra Kampe-siden.
 */
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { KampeCard } from './KampeCard';
import { KampeDayList, KampeListSkeleton, KampeSection } from './KampeListParts';
import { EmptyState, ErrorState } from '../ScreenState';
import '../../styles/mine-kampe.css';

/** En turnering eller ligakamp, du er med i. 2v2-kampene tegnes af Kampe-siden (renderMatch). */
function OtherCard({ item, onOpen }) {
  return (
    <KampeCard
      lead={item.time || ''}
      title={item.title}
      meta={item.subtitle}
      tags={[{ label: item.tag }]}
      detail={item.time ? '' : item.whenLabel}
      seats={item.status}
      seatsTone="quiet"
      action={{ label: 'Åbn', secondary: true }}
      onOpen={() => onOpen(item.id, item)}
    />
  );
}

const PLAYED_LABEL = { win: 'Vundet', loss: 'Tabt', draw: 'Uafgjort' };

export default function MineKampe({
  upcoming,
  played,
  needsResult,
  onOpen,
  onCreate,
  renderMatch,
  onFind = undefined,
  loading = false,
  /** 'all': intet kunne hentes. 'events': 2v2-kampene er her, men ikke turneringer og ligakampe. */
  failed = '',
  onRetry = undefined,
  initialView = 'kommende',
  onViewChange = undefined,
}) {
  const [view, setViewState] = useState(initialView === 'spillede' ? 'spillede' : 'kommende');
  const setView = (next) => {
    setViewState(next);
    onViewChange?.(next);
  };
  const showPlayed = view === 'spillede';
  // Ligakampe har ingen dag: holdene aftaler selv tiden. De står samlet efter kampene med dag.
  const dated = upcoming.filter((m) => m.kind !== 'liga');
  const league = upcoming.filter((m) => m.kind === 'liga');
  // Er noget ikke hentet, siger vi hverken "0" eller "ingen kampe": det kan være forkert.
  const nothing = (showPlayed ? played : upcoming).length === 0;
  const count = (n) => (loading || failed ? '' : ` · ${n}`);

  return (
    <section className="pm-mine pm-kl-grid--solo" aria-labelledby="pm-mine-title">
      {/* "Mine kampe" står allerede på den valgte knap øverst, så overskriften er kun til skærmlæsere. */}
      <h2 id="pm-mine-title" className="pm-sr-only">Mine kampe</h2>
      <div className="pm-kampe-pills" role="tablist" aria-label="Vis">
        <button type="button" role="tab" aria-selected={!showPlayed} onClick={() => setView('kommende')}>
          Kommende{count(upcoming.length)}
        </button>
        <button type="button" role="tab" aria-selected={showPlayed} onClick={() => setView('spillede')}>
          Spillede{count(played.length)}
        </button>
      </div>

      {needsResult.length > 0 ? (
        <div className="pm-mine-banners">
          {needsResult.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`pm-mine-banner${m.kind === 'wait' ? ' pm-mine-banner--wait' : ''}`}
              onClick={() => onOpen(m.id)}
            >
              <span className="pm-mine-banner-text">
                <b>{m.title || `Indtast resultatet fra ${m.whenLabel}`}</b>
                <small>{m.meta}</small>
              </span>
              <ChevronRight size={20} aria-hidden />
            </button>
          ))}
        </div>
      ) : null}

      {loading ? (
        <KampeListSkeleton label="Henter dine kampe" />
      ) : failed && nothing ? (
        <ErrorState title="Kunne ikke hente dine kampe" onRetry={onRetry} />
      ) : !showPlayed ? (
        upcoming.length > 0 ? (
          <>
            {dated.length > 0 ? (
              <KampeDayList
                items={dated}
                getDate={(m) => m.date}
                showDistance
                renderItem={(m) => (m.kind === 'match'
                  ? renderMatch(m.match)
                  : <OtherCard key={m.key} item={m} onOpen={onOpen} />)}
              />
            ) : null}
            {league.length > 0 ? (
              <KampeSection title="Ligakampe" note="I aftaler selv tiden">
                {league.map((m) => <OtherCard key={m.key} item={m} onOpen={onOpen} />)}
              </KampeSection>
            ) : null}
          </>
        ) : (
          <EmptyState
            title="Du har ingen kommende kampe"
            copy="Meld dig til en åben kamp, eller opret en, så finder vi spillere på dit niveau."
            primary={{ label: 'Opret kamp', onClick: onCreate }}
            secondary={onFind ? { label: 'Se åbne kampe', onClick: onFind } : null}
          />
        )
      ) : played.length > 0 ? (
        <div className="pm-mine-played">
          {played.map((m) => (
            <button key={m.key || m.id} type="button" className="pm-mine-row" onClick={() => onOpen(m.id, m)}>
              <span className="pm-mine-res" data-res={m.result}>
                {PLAYED_LABEL[m.result] || 'Spillet'}
              </span>
              <span className="pm-mine-row-copy">
                <b>{m.score}</b>
                <small>{m.meta}</small>
              </span>
              {m.elo != null ? <span className="pm-mine-row-elo">{m.elo > 0 ? `+${m.elo}` : String(m.elo).replace('-', '−')}</span> : null}
            </button>
          ))}
        </div>
      ) : (
        <EmptyState
          title="Du har ikke spillet nogen kampe endnu"
          copy="Når du har spillet, står resultatet og din ELO-ændring her."
          secondary={onFind ? { label: 'Se åbne kampe', onClick: onFind } : null}
        />
      )}

      {failed === 'events' && !loading && !nothing ? (
        <ErrorState title="Turneringer og ligakampe mangler" copy="De kunne ikke hentes lige nu." onRetry={onRetry} />
      ) : null}
    </section>
  );
}
