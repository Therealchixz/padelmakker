/**
 * Kører efter `vite build`: laver en færdig HTML-side til /baner og hver by
 * (dist/baner/aalborg/index.html), så Google og linkvisninger kan læse titel,
 * overskrift og centre uden JavaScript. React overtager siden, når den er hentet.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BANER_VENUES } from '../src/lib/banerVenues.js';
import { COURTS_INDEX_META, cityIntro, cityMeta } from '../src/lib/courtsPageText.js';
import { PADEL_CITIES, cityPath, neighbourCities, venuesNearCity } from '../src/lib/padelCities.js';
import { venueDisplayAddress, venueDisplayName } from '../src/lib/venueSlots.js';

const ORIGIN = 'https://www.padelmakker.dk';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Sæt titel, beskrivelse, canonical og indhold ind i den byggede index.html. */
export function renderPage(template, { path, title, description, body }) {
  const url = `${ORIGIN}${path}`;
  const setMeta = (html, attr, name, value) => {
    const re = new RegExp(`(<meta ${attr}="${name}" content=")[^"]*(")`);
    return re.test(html)
      ? html.replace(re, (_, a, b) => `${a}${esc(value)}${b}`)
      : html.replace('</head>', `    <meta ${attr}="${name}" content="${esc(value)}" />\n  </head>`);
  };
  let html = template.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`);
  html = setMeta(html, 'name', 'description', description);
  html = setMeta(html, 'property', 'og:title', title);
  html = setMeta(html, 'property', 'og:description', description);
  html = setMeta(html, 'property', 'og:url', url);
  html = html.replace('</head>', () => `    <link rel="canonical" href="${url}" />\n  </head>`);
  const root = '<div id="root"></div>';
  if (!html.includes(root)) throw new Error('prerender-baner: fandt ikke #root i index.html');
  return html.replace(root, () => `<div id="root"><main style="max-width:1080px;margin:0 auto;padding:28px 20px;font-family:var(--pm-font);color:var(--pm-text)">${body}</main></div>`);
}

function links(cities) {
  return `<ul>${cities.map((c) => `<li><a href="${cityPath(c.slug)}">${esc(c.name)}</a></li>`).join('')}</ul>`;
}

export function cityBody(city) {
  const near = venuesNearCity(city, BANER_VENUES);
  const rows = near.map(({ venue }) => {
    const info = [venueDisplayAddress(venue), venue.indoor ? 'Inde' : 'Ude'].filter(Boolean).join(' · ');
    return `<li><b>${esc(venueDisplayName(venue))}</b><br>${esc(info)}</li>`;
  });
  return `<h1>Ledige padelbaner i ${esc(city.name)}</h1><p>${esc(cityIntro(city, near.length))}</p>`
    + `<h2>Alle padelcentre nær ${esc(city.name)}</h2><ul>${rows.join('')}</ul>`
    + `<h2>Baner i byerne omkring</h2>${links(neighbourCities(city.slug))}<p><a href="/baner">Alle byer</a></p>`;
}

function indexBody() {
  return `<h1>Ledige padelbaner</h1><p>Vælg din by, og se, hvornår der er en bane fri. ${BANER_VENUES.length} centre i hele landet, gratis og uden login.</p>`
    + `<h2>Alle byer</h2>${links(PADEL_CITIES)}`;
}

function main() {
  const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
  const template = readFileSync(join(dist, 'index.html'), 'utf8');
  const write = (path, page) => {
    const dir = join(dist, path);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), renderPage(template, { path, ...page }));
  };
  write('/baner', { ...COURTS_INDEX_META, body: indexBody() });
  for (const city of PADEL_CITIES) write(cityPath(city.slug), { ...cityMeta(city.slug), body: cityBody(city) });
  console.log(`prerender-baner: ${PADEL_CITIES.length + 1} sider`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
