/**
 * Baner uden login: /baner (alle byer) og /baner/:by (fx /baner/aalborg).
 * Bysiderne er dem, folk finder på Google ("padel aalborg"). scripts/prerender-baner.mjs
 * lægger overskrift, tekst og centre ind i HTML'en, så de kan læses uden JavaScript.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CourtFinder } from '../components/CourtFinder';
import { CourtsMap } from '../components/CourtsMap';
import { FreeCourtsList } from '../components/FreeCourtsList';
import { PublicSiteFooter } from '../components/PublicSiteFooter';
import { PublicSiteHeader } from '../components/PublicSiteHeader';
import { useAuth } from '../lib/AuthContext';
import { BANER_VENUES, copenhagenDateYmd } from '../lib/banerVenues';
import { BANER_REGION_ORDER } from '../lib/banerRegions';
import { addDaysYmd, dayPhrase, fetchedLabel, guessCity, readSavedCity, saveCity, todayYmd } from '../lib/freeCourts';
import { PADEL_CITIES, cityBySlug, cityPath, neighbourCities, venuesNearCity } from '../lib/padelCities';
import { cityIntro } from '../lib/courtsPageText';
import { venueBookingUrl, venueDisplayAddress, venueDisplayName, venueShowsTimes } from '../lib/venueSlots';
import { useFreeCourts } from '../lib/useFreeCourts';
import { NotFoundPage } from './NotFoundPage';
import '../styles/courts-page.css';

function kmLabel(km) {
  return km < 1 ? 'under 1 km' : `${Math.round(km)} km`;
}

function Shell({ children }) {
  return (
    <div className="pm-pub pm-brand pm-cc">
      <PublicSiteHeader />
      <main className="pm-pub-inner pm-cc-main">{children}</main>
      <PublicSiteFooter />
    </div>
  );
}

function SignupPanel() {
  const { session } = useAuth();
  return (
    <section className="pm-cc-panel" aria-labelledby="pm-cc-panel-title">
      <div>
        <h2 id="pm-cc-panel-title">Mangler I&nbsp;en fjerde?</h2>
        <p>Opret kampen, og del linket. Spillere i nærheden på jeres niveau får besked.</p>
      </div>
      <Link to={session ? '/dashboard/kampe?create=1' : '/opret'}>{session ? 'Opret kamp' : 'Opret gratis profil'}</Link>
    </section>
  );
}

export function CourtsIndexPage() {
  const navigate = useNavigate();
  const byRegion = useMemo(() => BANER_REGION_ORDER
    .map((region) => ({ region, cities: PADEL_CITIES.filter((c) => c.region === region) }))
    .filter((g) => g.cities.length > 0), []);
  const [date, setDate] = useState(() => todayYmd());
  const [city, setCity] = useState(() => readSavedCity());

  useEffect(() => {
    const ac = new AbortController();
    guessCity({ signal: ac.signal })
      .then((slug) => { if (!ac.signal.aborted) setCity((prev) => prev || slug); })
      .catch(() => { /* afbrudt */ });
    return () => ac.abort();
  }, []);

  const open = (slug) => {
    saveCity(slug);
    navigate(cityPath(slug) + (date === todayYmd() ? '' : `?dag=${date}`));
  };

  return (
    <Shell>
      <h1>Ledige padelbaner</h1>
      <p className="pm-cc-lead">
        Vælg din by, og se, hvornår der er en bane fri. {BANER_VENUES.length} centre i hele landet, gratis og uden login.
      </p>
      <CourtFinder city={city} onCityChange={setCity} date={date} onDateChange={setDate} idPrefix="pm-baner">
        <button type="button" className="pm-cc-cta" disabled={!city} onClick={() => open(city)}>Se ledige baner</button>
      </CourtFinder>
      <section aria-labelledby="pm-cc-cities">
        <h2 id="pm-cc-cities">Alle byer</h2>
        <div className="pm-cc-regions">
          {byRegion.map(({ region, cities }) => (
            <div key={region}>
              <h3>{region}</h3>
              <ul>
                {cities.map((c) => <li key={c.slug}><Link to={cityPath(c.slug)}>{c.name}</Link></li>)}
              </ul>
            </div>
          ))}
        </div>
      </section>
      <SignupPanel />
    </Shell>
  );
}

function CityCourts({ city }) {
  const navigate = useNavigate();
  const [date, setDate] = useState(() => {
    const wanted = new URLSearchParams(window.location.search).get('dag');
    const today = todayYmd();
    return /^\d{4}-\d{2}-\d{2}$/.test(wanted || '') && wanted >= today && wanted <= addDaysYmd(today, 14) ? wanted : today;
  });
  const courts = useFreeCourts(city.slug, date);
  const near = useMemo(() => venuesNearCity(city, BANER_VENUES), [city]);

  useEffect(() => { saveCity(city.slug); }, [city.slug]);

  return (
    <Shell>
      <h1>Ledige padelbaner i {city.name}</h1>
      <p className="pm-cc-lead">{cityIntro(city, near.length)}</p>
      <CourtFinder
        city={city.slug}
        onCityChange={(slug) => navigate(cityPath(slug) + (date === todayYmd() ? '' : `?dag=${date}`))}
        date={date}
        onDateChange={setDate}
        idPrefix="pm-by"
      />

      <section aria-labelledby="pm-cc-free">
        <div className="pm-cc-head">
          <h2 id="pm-cc-free">Ledigt {dayPhrase(date)}</h2>
          <p aria-live="polite">{courts.loading ? 'Henter ledige tider…' : courts.data ? fetchedLabel(courts.data.fetchedAt) : ''}</p>
        </div>
        <FreeCourtsList
          key={date}
          {...courts}
          onRetry={courts.retry}
          onTomorrow={date === todayYmd() ? () => setDate(addDaysYmd(todayYmd(), 1)) : null}
        />
      </section>

      <section aria-labelledby="pm-cc-all">
        <h2 id="pm-cc-all">Alle padelcentre nær {city.name}</h2>
        <CourtsMap city={city} venues={near} />
        <ul className="pm-cc-venues">
          {near.map(({ venue, km }) => (
            <li key={venue.id}>
              <div>
                <b>{venueDisplayName(venue)}</b>
                <span>{[venueDisplayAddress(venue), venue.indoor ? 'Inde' : 'Ude', kmLabel(km)].filter(Boolean).join(' · ')}</span>
              </div>
              <a
                href={venueBookingUrl(venue, copenhagenDateYmd())}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Åbn booking hos ${venueDisplayName(venue)}`}
              >
                {venueShowsTimes(venue) ? 'Book' : 'Se tider'}
              </a>
            </li>
          ))}
        </ul>
      </section>

      <SignupPanel />

      <nav className="pm-cc-near" aria-labelledby="pm-cc-near-title">
        <h2 id="pm-cc-near-title">Baner i byerne omkring</h2>
        <ul>
          {neighbourCities(city.slug).map((c) => <li key={c.slug}><Link to={cityPath(c.slug)}>{c.name}</Link></li>)}
          <li><Link to="/baner">Alle byer</Link></li>
        </ul>
      </nav>
    </Shell>
  );
}

export function CityCourtsPage() {
  const { by } = useParams();
  const city = cityBySlug(by);
  if (!city) return <NotFoundPage />;
  return <CityCourts key={city.slug} city={city} />;
}
