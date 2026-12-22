import { useState } from 'react';
import { dayPhrase, eveningHasStarted, firstShownHour, groupFreeCourts } from '../lib/freeCourts';
import '../styles/free-courts.css';

/** "Alt er optaget hos A, B og C": navnene er links til centrets booking. */
function VenueNames({ venues }) {
  return venues.map((v, i) => (
    <span key={v.id}>
      {i === 0 ? '' : i === venues.length - 1 ? ' og ' : ', '}
      <a href={v.url} target="_blank" rel="noopener noreferrer">{v.name}</a>
    </span>
  ));
}

function VenueRow({ venue, onShowAll }) {
  return (
    <li className="pm-fc-row">
      <div className="pm-fc-copy">
        <span className="pm-fc-name">{venue.name}</span>
        <span className="pm-fc-meta">
          {venue.indoor ? 'Inde' : 'Ude'}
          {venue.address ? <span className="pm-fc-address">, {venue.address}</span> : null}
        </span>
      </div>
      <div className="pm-fc-times">
        {venue.shown.map((t) => (
          <a
            key={t.time}
            className="pm-fc-time"
            href={t.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Book kl. ${t.time} hos ${venue.name}`}
          >
            {t.time}
          </a>
        ))}
        {venue.hidden > 0 ? (
          <button type="button" className="pm-fc-more" onClick={() => onShowAll(venue.id)} aria-label={`Vis ${venue.hidden} tider mere hos ${venue.name}`}>
            +{venue.hidden}
          </button>
        ) : null}
      </div>
    </li>
  );
}

/**
 * Ledige tider hos centrene omkring en by. Trykker man på en tid, åbner centrets
 * egen booking.
 */
export function FreeCourtsList({ data, loading, failed, onRetry, onTomorrow = null, limit = null, timesShown = undefined }) {
  const [openIds, setOpenIds] = useState(() => new Set());

  if (loading) {
    return (
      <ul className="pm-fc-list" aria-busy="true" aria-label="Henter ledige tider">
        {[0, 1, 2].map((i) => (
          <li key={i} className="pm-fc-row pm-fc-row--ghost" aria-hidden="true">
            <span className="pm-fc-ghost pm-fc-ghost--name" />
            <span className="pm-fc-times">
              {[0, 1, 2, 3].map((k) => <span key={k} className="pm-fc-ghost pm-fc-ghost--time" />)}
            </span>
          </li>
        ))}
      </ul>
    );
  }
  if (failed || !data) {
    return (
      <div className="pm-fc-empty">
        <p>Vi kunne ikke hente tiderne lige nu.</p>
        <button type="button" onClick={onRetry}>Prøv igen</button>
      </div>
    );
  }

  const groups = groupFreeCourts(data, { limit: timesShown });
  const all = groupFreeCourts(data, { all: true });
  const free = groups.free.map((v) => (openIds.has(v.id) ? all.free.find((x) => x.id === v.id) || v : v));
  const rows = limit ? free.slice(0, limit) : free;
  const when = dayPhrase(data.date);
  // Er aftenen i gang, er alt før kl. 17 alligevel gået, og så er linjen overflødig.
  const someHidden = !eveningHasStarted(data.date) && rows.some((v) => v.hidden > 0);

  return (
    <div className="pm-fc">
      {/* Uden linjen lignede det, at der først var ledigt fra kl. 17 (ejeren 22. dec. 2026). */}
      {someHidden ? (
        <p className="pm-fc-note">Vi viser tiderne fra kl. {firstShownHour(data.date)} først. Tryk på + for at se resten af dagen.</p>
      ) : null}
      {rows.length > 0 ? (
        <ul className="pm-fc-list">
          {rows.map((v) => (
            <VenueRow key={v.id} venue={v} onShowAll={(id) => setOpenIds((prev) => new Set(prev).add(id))} />
          ))}
        </ul>
      ) : (
        <div className="pm-fc-empty">
          <p>{data.venues.length ? `Vi fandt ingen ledige tider ${when}.` : 'Centrene her viser kun ledige tider på deres egne sider.'}</p>
          {onTomorrow && data.venues.length ? <button type="button" onClick={onTomorrow}>Se i morgen</button> : null}
        </div>
      )}
      {limit ? null : (
        <div className="pm-fc-rest">
          {groups.full.length && rows.length ? <p>Alt er optaget {when} hos <VenueNames venues={groups.full} />.</p> : null}
          {groups.closed.length ? <p>Ingen tider den dag hos <VenueNames venues={groups.closed} />.</p> : null}
          {groups.members.length ? <p>Kun for medlemmer: <VenueNames venues={groups.members} />.</p> : null}
          {groups.failed.length ? <p>Se tiderne på centrets egen side: <VenueNames venues={groups.failed} />.</p> : null}
        </div>
      )}
    </div>
  );
}
