import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CourtFinder } from '../components/CourtFinder';
import { FreeCourtsList } from '../components/FreeCourtsList';
import { PublicSiteFooter } from '../components/PublicSiteFooter';
import { useAuth } from '../lib/AuthContext';
import { fetchGrowthCampaignPublic } from '../lib/growthCampaign';
import { addDaysYmd, dayPhrase, fetchedLabel, guessCity, saveCity, todayYmd } from '../lib/freeCourts';
import { cityBySlug, cityPath } from '../lib/padelCities';
import { useFreeCourts } from '../lib/useFreeCourts';
import { setThemeColor, syncThemeColorWithTheme, THEME_COLOR_INK } from '../lib/themeColor';
import '../styles/landing.css';

/** Præmien kommer fra databasen: uden forbeholdet i parentes (det står i reglerne) og med punktum. */
function prizeSentence(text) {
  const t = String(text || '').replace(/\s*\([^)]*\)/g, '').trim().replace(/[.!]$/, '');
  return t ? ` Præmie: ${t}.` : '';
}

const STEPS = [
  ['Vælg dit niveau', 'Er du i tvivl, svarer du på fem korte spørgsmål.'],
  ['Meld dig på en kamp', 'Er der ingen kamp, der passer, opretter du din egen, og spillere på dit niveau får besked.'],
  ['Spil, og tast resultatet', 'Når modstanderne har bekræftet, flytter kampen jer på ranglisten.'],
];

const QUESTIONS = [
  ['Koster det noget?', 'Nej. Du betaler kun for banen hos centret.'],
  ['Booker jeg banen her?', 'Du vælger tiden her og bliver sendt videre til centrets egen booking.'],
  ['Skal alle fire have appen?', 'Nej. Du kan sætte en ven på som gæst.'],
];

/** Eksempel på en kamp, der mangler én. Ingen rigtige navne, og det står der. */
function ExampleMatch() {
  return (
    <div className="pm-fp-example">
      <div className="pm-fp-example-head">
        <p className="pm-fp-example-when">Torsdag kl. 19:00</p>
        <span className="pm-fp-example-tag">Eksempel</span>
        <p className="pm-fp-example-where">Skansen Padel, niveau 2,5–3,5</p>
      </div>
      <div className="pm-fp-example-players">
        {['A', 'B', 'C'].map((x) => <span key={x} aria-hidden="true">{x}</span>)}
        <span className="is-free" aria-hidden="true" />
        <b>1 ledig</b>
      </div>
    </div>
  );
}

export function LandingPage() {
  const { session } = useAuth();
  const signedIn = Boolean(session);
  const [city, setCity] = useState(null);
  const [date, setDate] = useState(() => todayYmd());
  const [campaign, setCampaign] = useState(null);
  const courts = useFreeCourts(city, date);

  // Statusbjælken på telefonen skal være mørk som fotoet, og skifte tilbage når man går videre.
  useEffect(() => {
    setThemeColor(THEME_COLOR_INK);
    return () => syncThemeColorWithTheme();
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    guessCity({ signal: ac.signal })
      .then((slug) => { if (!ac.signal.aborted) setCity((prev) => prev || slug); })
      .catch(() => { /* afbrudt */ });
    void fetchGrowthCampaignPublic().then((c) => { if (!ac.signal.aborted) setCampaign(c); });
    return () => ac.abort();
  }, []);

  const chooseCity = (slug) => {
    setCity(slug);
    saveCity(slug);
  };

  const cityName = cityBySlug(city)?.name || '';
  const when = dayPhrase(date);
  const campaignOpen = Boolean(campaign?.found && campaign.is_open) && !signedIn;
  const spotsTaken = Number(campaign?.spots_taken ?? 0);
  const spotsTotal = Number(campaign?.spots_total ?? 200) || 200;
  const primary = signedIn ? { to: '/dashboard/hjem', label: 'Gå til appen' } : { to: '/opret', label: 'Opret gratis profil' };

  return (
    <div className="pm-fp">
      <header className="pm-fp-hero">
        <picture>
          <source media="(max-width: 540px)" srcSet="/hero-bg-mobile.avif" type="image/avif" />
          <source media="(max-width: 540px)" srcSet="/hero-bg-mobile.webp" type="image/webp" />
          <source srcSet="/hero-bg.avif" type="image/avif" />
          <source srcSet="/hero-bg.webp" type="image/webp" />
          <img className="pm-fp-hero-photo" src="/hero-bg.jpg" alt="" decoding="async" {...{ fetchpriority: 'high' }} />
        </picture>
        <div className="pm-fp-hero-shade" aria-hidden="true" />

        <div className="pm-fp-inner pm-fp-top">
          <Link to="/" className="pm-fp-logo" aria-label="PadelMakker forsiden">
            <picture>
              <source srcSet="/logo-brand-dark-nav.webp" type="image/webp" />
              <img src="/logo-brand-dark.png" width={320} height={120} alt="PadelMakker logo" />
            </picture>
          </Link>
          <nav className="pm-fp-nav" aria-label="Hovedmenu">
            <Link className="pm-fp-nav-text" to="/baner">Baner</Link>
            <a className="pm-fp-nav-text" href="#saadan">Sådan virker det</a>
            <Link className="pm-fp-nav-text" to="/hjaelp">Hjælp</Link>
            {signedIn ? (
              <Link className="pm-fp-pill" to="/dashboard/hjem">Gå til appen</Link>
            ) : (
              <>
                <Link className="pm-fp-pill" to="/login">Log ind</Link>
                <Link className="pm-fp-pill pm-fp-pill--solid pm-fp-nav-text" to="/opret">Opret gratis profil</Link>
              </>
            )}
          </nav>
        </div>

        <div className="pm-fp-inner pm-fp-hero-copy">
          <h1>Find din makker. <span>Spil i aften.</span></h1>
          <p>Se ledige baner, og find dem, I mangler.</p>
        </div>
      </header>

      <main>
        <div className="pm-fp-inner pm-fp-finder">
          <CourtFinder city={city} onCityChange={chooseCity} date={date} onDateChange={setDate} idPrefix="pm-forside">
            <a className="pm-fp-cta" href="#baner">Se ledige baner</a>
          </CourtFinder>
          <p className="pm-fp-free">Gratis og uden login</p>
        </div>

        <section id="baner" className="pm-fp-inner pm-fp-section" aria-labelledby="pm-fp-baner-title">
          <div className="pm-fp-section-head">
            <h2 id="pm-fp-baner-title">
              <span>Ledigt {when}</span> {cityName ? <span>i {cityName}</span> : null}
            </h2>
            <p className="pm-fp-fetched" aria-live="polite">
              {courts.loading ? 'Henter ledige tider…' : courts.data ? fetchedLabel(courts.data.fetchedAt) : ''}
            </p>
          </div>
          <FreeCourtsList
            key={`${city}-${date}`}
            {...courts}
            onRetry={courts.retry}
            onTomorrow={date === todayYmd() ? () => setDate(addDaysYmd(todayYmd(), 1)) : null}
          />
          {city ? <Link className="pm-fp-link" to={cityPath(city)}>Se alle centre på kortet</Link> : null}
        </section>

        <section className="pm-fp-inner pm-fp-fourth" aria-labelledby="pm-fp-fourth-title">
          <div className="pm-fp-panel pm-fp-panel--ink">
            <div className="pm-fp-panel-copy">
              <h2 id="pm-fp-fourth-title">Mangler I&nbsp;en fjerde?</h2>
              <p>Opret kampen, og del linket i jeres gruppe. Spillere i nærheden på jeres niveau får besked.</p>
              <Link className="pm-fp-btn" to={primary.to}>{primary.label}</Link>
            </div>
            <ExampleMatch />
          </div>
        </section>

        <div id="saadan" className="pm-fp-inner pm-fp-columns">
          <section aria-labelledby="pm-fp-steps-title">
            <h2 id="pm-fp-steps-title">Fra profil til kamp</h2>
            <ol className="pm-fp-steps">
              {STEPS.map(([title, text]) => (
                <li key={title}>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ol>
          </section>
          <section aria-labelledby="pm-fp-faq-title">
            <h2 id="pm-fp-faq-title">Det spørger folk om</h2>
            <div className="pm-fp-faq">
              {QUESTIONS.map(([q, a]) => (
                <div key={q}>
                  <h3>{q}</h3>
                  <p>{a}</p>
                </div>
              ))}
            </div>
            <Link className="pm-fp-link" to="/faq">Se alle spørgsmål</Link>
          </section>
        </div>

        <section className="pm-fp-inner pm-fp-close" aria-labelledby="pm-fp-close-title">
          <div className="pm-fp-panel pm-fp-panel--blue">
            {campaignOpen ? (
              <>
                <div className="pm-fp-panel-copy">
                  <h2 id="pm-fp-close-title">Vær med fra start</h2>
                  <p>
                    {spotsTaken} af {spotsTotal} pladser er taget. De første {spotsTotal} med fuld profil er med i lodtrækningen.
                    {prizeSentence(campaign.prize_description)}
                  </p>
                </div>
                <div className="pm-fp-panel-actions">
                  <Link className="pm-fp-btn pm-fp-btn--ink" to="/opret">Opret gratis profil</Link>
                  <Link className="pm-fp-panel-link" to="/kampagne/forste-200">Læs reglerne</Link>
                </div>
              </>
            ) : (
              <>
                <div className="pm-fp-panel-copy">
                  <h2 id="pm-fp-close-title">{signedIn ? 'Klar til næste kamp?' : 'Klar til at spille?'}</h2>
                  <p>
                    {signedIn
                      ? 'Tryk Spil i appen, og sig, hvornår du kan.'
                      : 'Opret en gratis profil, og se, hvem der spiller på dit niveau i nærheden.'}
                  </p>
                </div>
                <div className="pm-fp-panel-actions">
                  <Link className="pm-fp-btn pm-fp-btn--ink" to={primary.to}>{primary.label}</Link>
                </div>
              </>
            )}
          </div>
        </section>
      </main>

      <PublicSiteFooter />
    </div>
  );
}
