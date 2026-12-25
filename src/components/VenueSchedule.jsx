import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DateTime } from 'luxon';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { DateInputField } from './DateInputField';
import { btn, inputStyle } from '../lib/platformTheme';
import { copenhagenAddDaysYmd, copenhagenDateYmd } from '../lib/banerVenues';
import {
  VENUE_NOTICE_TEXT,
  fetchVenueSlots,
  venueBookingUrl,
  venueDisplayName,
  venueShowsTimes,
  venueTimeSummary,
} from '../lib/venueSlots';
import { mapUserFacingError } from '../lib/userFacingErrors';

const DATE_FIELD_STYLE = { ...inputStyle, fontSize: '14px', marginBottom: 0 };

function dayLabel(ymd, index) {
  if (index === 0) return 'I dag';
  if (index === 1) return 'I morgen';
  return DateTime.fromISO(ymd).setLocale('da').toFormat('ccc d.').replace(/\.(?=\s)/, '');
}

/** De næste dage som knapper, og et datofelt til resten. */
export function VenueDayPicker({ date, onChange, days = 3 }) {
  const today = copenhagenDateYmd();
  const options = Array.from({ length: days }, (_, i) => copenhagenAddDaysYmd(today, i));
  return (
    <div className="pm-venue-days">
      <div className="pm-venue-days-row" role="group" aria-label="Vælg dag">
        {options.map((d, i) => (
          <button key={d} type="button" className="pm-venue-day" aria-pressed={d === date} onClick={() => onChange(d)}>
            {dayLabel(d, i)}
          </button>
        ))}
      </div>
      <DateInputField
        value={date}
        min={today}
        onChange={(e) => { if (e.target.value) onChange(e.target.value); }}
        inputStyle={DATE_FIELD_STYLE}
        aria-label="Vælg en anden dato"
        className="pm-venue-days-field"
      />
    </div>
  );
}

/**
 * Ledige tider hos ét center. Samme visning for alle bookingsystemer: dag, baner
 * og de tider, man kan starte på. Selve bookingen sker altid hos centret.
 */
export function VenueSchedule({ venue, initialDate = null, showBookingLink = true }) {
  const [date, setDate] = useState(() => initialDate || copenhagenDateYmd());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [perCourt, setPerCourt] = useState(false);
  const abortRef = useRef(null);
  const showsTimes = venueShowsTimes(venue);

  const load = useCallback(async (dateYmd, opts = {}) => {
    if (!venueShowsTimes(venue)) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setLoading(true);
    setError('');
    try {
      const next = await fetchVenueSlots(venue, dateYmd, { signal: ac.signal, force: Boolean(opts.force) });
      if (!ac.signal.aborted) setData(next);
    } catch (e) {
      if (ac.signal.aborted || e?.name === 'AbortError') return;
      setData(null);
      setError(mapUserFacingError(e));
    } finally {
      if (abortRef.current === ac) setLoading(false);
    }
  }, [venue]);

  useEffect(() => {
    void load(date);
    return () => abortRef.current?.abort();
  }, [load, date]);

  const courtsWithTimes = useMemo(() => (data?.courts || []).filter((c) => c.times.length > 0), [data]);
  const summary = useMemo(() => venueTimeSummary(data?.courts), [data]);
  // Er der kun singlebaner tilbage, vises banerne med det samme.
  const showCourts = perCourt || summary.length === 0;
  const name = venueDisplayName(venue);
  const bookingUrl = venueBookingUrl(venue, date);

  return (
    <div className="pm-venue-schedule">
      <VenueDayPicker date={date} onChange={setDate} />

      {!showsTimes ? (
        <p className="pm-venue-message">{venue.note || 'Centret viser kun ledige tider på sin egen bookingside.'}</p>
      ) : (
        <div aria-live="polite" aria-busy={loading}>
          {loading && !data ? <p className="pm-venue-message">Henter tider…</p> : null}
          {error ? (
            <div className="pm-venue-message">
              {error}
              <button type="button" className="pm-venue-retry" onClick={() => void load(date, { force: true })}>Prøv igen</button>
            </div>
          ) : null}
          {data && !error ? (
            courtsWithTimes.length > 0 ? (
              <div className={`pm-venue-courts${loading ? ' pm-venue-courts--loading' : ''}`}>
                {!showCourts ? (
                  <div className="pm-venue-times">
                    {summary.map((row) => (
                      <a
                        key={row.time}
                        className="pm-venue-time"
                        href={venueBookingUrl(venue, data.date, row)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Book kl. ${row.time} hos ${name}, ${row.courts === 1 ? '1 ledig bane' : `${row.courts} ledige baner`}`}
                      >
                        {row.time}
                        <small>{row.courts === 1 ? '1 bane' : `${row.courts} baner`}</small>
                      </a>
                    ))}
                  </div>
                ) : courtsWithTimes.map((c) => (
                  <div key={c.key} className="pm-venue-court">
                    <div className="pm-venue-court-name">{c.label}</div>
                    <div className="pm-venue-times">
                      {c.times.map((t) => (
                        <a
                          key={t}
                          className="pm-venue-time"
                          href={venueBookingUrl(venue, data.date, { court: c.name, time: t })}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Book ${c.name} kl. ${t} hos ${name}`}
                        >
                          {t}
                        </a>
                      ))}
                    </div>
                  </div>
                ))}
                {summary.length > 0 && data.courts.length > 1 ? (
                  <button type="button" className="pm-venue-toggle" onClick={() => setPerCourt((v) => !v)}>
                    {perCourt ? 'Vis kun tiderne' : 'Vis hver bane for sig'}
                  </button>
                ) : null}
              </div>
            ) : (
              <p className="pm-venue-message">
                {VENUE_NOTICE_TEXT[data.notice] || 'Alt er optaget den dag. Prøv en anden dag.'}
              </p>
            )
          ) : null}
        </div>
      )}

      <div className="pm-venue-actions">
        {showBookingLink ? (
          <a href={bookingUrl} target="_blank" rel="noopener noreferrer" style={{ ...btn(true), textDecoration: 'none' }}>
            <ExternalLink size={16} aria-hidden /> Åbn booking
          </a>
        ) : null}
        {showsTimes ? (
          <button type="button" onClick={() => void load(date, { force: true })} disabled={loading} style={btn(false)}>
            <RefreshCw size={15} aria-hidden className={loading ? 'pm-baner-refresh-spin' : undefined} />
            Opdater tider
          </button>
        ) : null}
        {venue.infoUrl ? (
          <a href={venue.infoUrl} target="_blank" rel="noopener noreferrer" style={{ ...btn(false), textDecoration: 'none' }}>
            Om centret
          </a>
        ) : null}
      </div>
      {data && !error && courtsWithTimes.length > 0 ? (
        <p className="pm-venue-foot">
          Hentet kl. {DateTime.fromISO(data.fetchedAt).setZone('Europe/Copenhagen').toFormat('HH:mm')}. Du booker hos centret.
        </p>
      ) : null}
    </div>
  );
}
