/**
 * Den nye forside og banesiderne uden login (ejeren 22. dec. 2026, punkt 13-17).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { landingEloScoreExample } from '../../src/lib/landingEloExplainer.js';
import { LEVEL_QUIZ } from '../../src/lib/levelQuiz.js';
import { BANER_VENUES } from '../../src/lib/banerVenues.js';
import {
  CITY_RADIUS_KM, DEFAULT_CITY_SLUG, PADEL_CITIES, cityBySlug, citySlug, nearestCity, neighbourCities, venuesNearCity,
} from '../../src/lib/padelCities.js';
import { dayPhrase, firstShownHour, groupFreeCourts, pickTimes } from '../../src/lib/freeCourts.js';
import { cityIntro, cityMeta } from '../../src/lib/courtsPageText.js';
import { anonymousUrl, startWebAnalytics } from '../../src/lib/webAnalytics.js';
import { cityBody, renderPage } from '../../scripts/prerender-baner.mjs';
import { handleNaermesteBy, toFreeCourtsRow } from '../../padelmakker-server/routes/ledigeBaner.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const T = (...times) => times.map((time) => ({ time, courts: 1, url: '#' }));

test('ELO-eksemplet på /elo regner rigtigt', () => {
  assert.equal(landingEloScoreExample.newElo - landingEloScoreExample.oldElo, landingEloScoreExample.delta);
});

test('forsiden: ledige baner øverst og ingen forkerte løfter', () => {
  const page = read('src/pages/LandingPage.jsx');
  assert.match(page, /Find din makker\. <span>Spil i aften\.<\/span>/);
  assert.match(page, /<CourtFinder/);
  assert.match(page, /<FreeCourtsList/);
  assert.match(page, /Eksempel/);
  // De tre løfter, der ikke passede.
  assert.doesNotMatch(page, /Fire spørgsmål|justerer niveauet|Når alle fire har bekræftet|Du ser kampe, der passer/);
  assert.match(page, /Når modstanderne har bekræftet/);
  assert.equal(LEVEL_QUIZ.length, 5);
  assert.match(page, /fem korte spørgsmål/);
});

test('køreplanen bor på /om og lover ingen datoer', () => {
  const om = read('src/pages/OmPage.jsx');
  assert.match(om, /ROADMAP_NEXT/);
  assert.doesNotMatch(om, /20\d{2}|Q[1-4]|kommer næste måned/i);
});

test('undersiderne bruger almindelige ord, og Baner er i menuen', () => {
  for (const f of ['InstallAppPage', 'HelpContactPage', 'OmPage', 'CookiesPage']) {
    assert.doesNotMatch(read(`src/pages/${f}.jsx`), /PWA|webapp|service worker|install-ikon/i, f);
  }
  const header = read('src/components/PublicSiteHeader.jsx');
  assert.match(header, /to="\/baner">Baner/);
  assert.doesNotMatch(header, /\/events/);
  assert.doesNotMatch(read('src/styles/public-site.css'), /pm-pub-signup \{ display: none/);
});

test('hver by har en side, mindst ét center og en plads i sitemap', () => {
  const sitemap = read('public/sitemap.xml');
  assert.equal(new Set(PADEL_CITIES.map((c) => c.slug)).size, PADEL_CITIES.length);
  for (const c of PADEL_CITIES) {
    assert.match(c.slug, /^[a-z0-9-]+$/);
    assert.ok(venuesNearCity(c, BANER_VENUES).length >= 1, `${c.name} har ingen centre`);
    assert.ok(sitemap.includes(`https://www.padelmakker.dk/baner/${c.slug}<`), `${c.slug} mangler i sitemap.xml`);
    assert.ok(cityMeta(c.slug).title.includes(c.name));
  }
  assert.equal(citySlug('Nykøbing Sjælland'), 'nykoebing-sjaelland');
  assert.ok(cityBySlug(DEFAULT_CITY_SLUG));
  assert.equal(cityBySlug('ukendt'), null);
  assert.equal(neighbourCities('aalborg').length, 6);
  assert.match(cityIntro(cityBySlug('soenderborg'), 1), /1 padelcenter i/);
});

test('centre med kun singlebaner er ikke med, og de nærmeste står først', () => {
  const near = venuesNearCity(cityBySlug('ballerup'), BANER_VENUES);
  assert.ok(near.every((x) => !/singleban/i.test(x.venue.title)));
  for (let i = 1; i < near.length; i += 1) assert.ok(near[i].km >= near[i - 1].km);
  assert.ok(near.every((x) => x.km <= CITY_RADIUS_KM));
});

test('gæt på by: kun i Danmark, og kun byens navn sendes tilbage', () => {
  assert.equal(nearestCity(57.05, 9.93).slug, 'aalborg');
  assert.equal(nearestCity(40, -74), null);
  assert.equal(nearestCity(undefined, undefined), null);
  const call = (headers) => {
    const out = { headers: {} };
    handleNaermesteBy({ headers }, {
      setHeader: (k, v) => { out.headers[k] = v; },
      status() { return this; },
      json: (d) => { out.body = d; },
    });
    return out;
  };
  const dk = call({ 'x-vercel-ip-country': 'DK', 'x-vercel-ip-latitude': '55.7', 'x-vercel-ip-longitude': '12.5' });
  assert.deepEqual(dk.body, { slug: 'koebenhavn' });
  assert.match(dk.headers['Cache-Control'], /no-store/);
  assert.deepEqual(call({ 'x-vercel-ip-country': 'US', 'x-vercel-ip-latitude': '55.7', 'x-vercel-ip-longitude': '12.5' }).body, { slug: null });
});

test('aftenens tider vises først; resten kan foldes ud', () => {
  const today = '2026-12-22';
  const list = T('10:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00', '22:00', '23:00');
  const a = pickTimes(list, today, { today });
  assert.equal(firstShownHour('2026-12-23', '2026-12-22'), 17);
  assert.equal(firstShownHour('2026-12-26', '2026-12-22'), 10);
  assert.deepEqual(a.shown.map((t) => t.time), ['17:00', '18:00', '19:00', '20:00', '21:00', '22:00']);
  assert.equal(a.hidden, 3);
  // Er aftenen fyldt, siger vi det, i stedet for at vise formiddagen som "i aften".
  assert.equal(pickTimes(T('10:00'), today, { today }).shown.length, 0);
  assert.deepEqual(pickTimes(T('10:00'), '2026-12-23', { today }).shown.map((t) => t.time), ['10:00']);
  // Lørdag er hele dagen interessant.
  assert.equal(pickTimes(T('09:00', '11:00'), '2026-12-26', { today }).shown[0].time, '11:00');
  assert.equal(dayPhrase(today, today), 'i aften');
  assert.equal(dayPhrase('2026-12-23', today), 'i morgen');
  assert.equal(dayPhrase('2026-12-24', today), 'torsdag 24. december');
});

test('listen står alene uden forklarende tekster, og knappen siger, hvor mange tider der er', () => {
  const list = read('src/components/FreeCourtsList.jsx');
  assert.doesNotMatch(list, /Vi viser tiderne|Tryk på \+|Alt er optaget/);
  for (const f of ['LandingPage', 'CourtsPage']) assert.doesNotMatch(read(`src/pages/${f}.jsx`), /fetchedLabel|Hentet /, f);
  // Uden tal lignede det, at der først var ledigt fra kl. 17 (ejeren 22. dec. 2026).
  assert.match(list, /Se alle \{venue\.shown\.length \+ venue\.hidden\}/);
  // Er der ingen tider, vises links til centrene stadig.
  assert.match(list, /limit \|\| rows\.length > 0 \? null/);
});

test('centre deles i ledige, optagne, lukkede og medlemsklubber', () => {
  const v = (id, state, times = []) => ({ id, state, times });
  const g = groupFreeCourts({ date: '2026-12-23', venues: [v('a', 'ok', T('18:00')), v('b', 'full'), v('c', 'no_slots'), v('d', 'members_only'), v('e', 'error')] });
  assert.deepEqual([g.free, g.full, g.closed, g.members, g.failed].map((x) => x.map((y) => y.id).join()), ['a', 'b', 'c', 'd', 'e']);
});

test('svaret pr. center: link til den rigtige bane og tid', () => {
  const venue = BANER_VENUES.find((x) => x.id === 'match_padel_aalborg');
  const row = toFreeCourtsRow({ venue, km: 6.04 }, { courts: [{ name: 'Bane 2', slots: [{ time: '18:00', status: 'free' }, { time: '18:30', status: 'booked' }] }] }, '2026-12-23', { today: '2026-12-22', nowMinutes: 0 });
  assert.equal(row.state, 'ok');
  assert.equal(row.km, 6);
  assert.deepEqual(row.times.map((t) => t.time), ['18:00']);
  assert.match(row.times[0].url, /venue=match_padel_aalborg&pm_bane=Bane\+2&pm_tid=18%3A00&date=2026-12-23/);
  assert.equal(toFreeCourtsRow({ venue, km: 6 }, { error: 'x' }, '2026-12-23').state, 'error');
});

test('bysiden kan læses uden JavaScript', () => {
  const html = renderPage('<html><head><title>x</title><meta name="description" content="y" /><meta property="og:title" content="z" /></head><body><div id="root"></div></body></html>', {
    path: '/baner/aalborg', ...cityMeta('aalborg'), body: cityBody(cityBySlug('aalborg')),
  });
  assert.match(html, /<title>Ledige padelbaner i Aalborg i aften \| PadelMakker<\/title>/);
  assert.match(html, /rel="canonical" href="https:\/\/www\.padelmakker\.dk\/baner\/aalborg"/);
  assert.match(html, /<h1>Ledige padelbaner i Aalborg<\/h1>/);
  assert.match(html, /Skansen Padel/);
  assert.match(read('package.json'), /vite build && node scripts\/prerender-baner\.mjs/);
});

test('besøgstal: intet id og ingen koder i adressen, og kun på den rigtige side', () => {
  assert.equal(anonymousUrl('https://www.padelmakker.dk/afmeld?t=hemmelig#x'), 'https://www.padelmakker.dk/afmeld');
  assert.equal(
    anonymousUrl('https://www.padelmakker.dk/dashboard/kampe/2v2/33333333-3333-4333-8333-000000000002?chat=1'),
    'https://www.padelmakker.dk/dashboard/kampe/2v2/[id]',
  );
  assert.equal(anonymousUrl('https://www.padelmakker.dk/baner/aalborg'), 'https://www.padelmakker.dk/baner/aalborg');
  const win = { location: { hostname: 'localhost' } };
  startWebAnalytics(win);
  assert.equal(win.va, undefined);
  assert.match(read('src/pages/PrivacyPage.jsx'), /Vercel Web Analytics/);
  assert.match(read('src/pages/CookiesPage.jsx'), /Vercel Web Analytics/);
});
