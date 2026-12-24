import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEGAL_LINKS } from '../../src/lib/legalInfo.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const site = read('src/components/PublicSiteFooter.jsx');
const login = read('src/components/PublicLegalFooter.jsx');

test('alle links i bunden fører til en side, der findes', () => {
  const routes = read('src/padelmakker-platform.jsx');
  const links = [
    ...[...site.matchAll(/\['(\/[a-z]+)',/g)].map((m) => m[1]),
    ...[...`${site}${login}`.matchAll(/to="(\/[a-z]+)"/g)].map((m) => m[1]),
    ...LEGAL_LINKS.map(([to]) => to),
  ];
  assert.ok(links.length >= 11);
  for (const to of links) assert.ok(routes.includes(`path="${to}"`), to);
});

test('jura, CVR og kontakt står i bunden, og årstallet følger med', () => {
  for (const s of [site, login]) {
    assert.match(s, /LEGAL_LINKS\.map/);
    assert.match(s, /CVR \{LEGAL_INFO\.cvr\}/);
    assert.match(s, /new Date\(\)\.getFullYear\(\)/);
  }
  assert.match(site, /mailto:\$\{LEGAL_INFO\.email\}/);
});

test('cookielinjen dækker ikke de nederste links', () => {
  assert.match(read('src/styles/public-site.css'), /\.pm-pub-footer \{[^}]*padding:[^;]*--pm-cookie-bar-h/);
});
