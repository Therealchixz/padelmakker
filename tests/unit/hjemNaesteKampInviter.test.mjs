import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { nameInitials } from '../../src/lib/nameInitials.js';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('forbogstaver: fornavn og efternavn, ét bogstav for ét navn', () => {
  assert.equal(nameInitials('Sofie Holm Jensen'), 'SJ');
  assert.equal(nameInitials('Mike'), 'M');
  assert.equal(nameInitials('åse ørum'), 'ÅØ');
  assert.equal(nameInitials('   '), '');
  assert.equal(nameInitials(null), '');
});

test('Din næste kamp: spillere som cirkler, "Mangler N" og Invitér (H-Hjem2)', async () => {
  const s = await src('src/dashboard/HomeTab.jsx');
  // Spillerne hentes kun til den første (næste) 2v2-kamp.
  assert.match(s, /if \(next\?\.kind === 'match' && next\.match\?\.id\) \{\s*next\.roster = await fetchHomeNextRoster\(next\.match\.id, userId\);/);
  assert.match(s, /\.from\('match_players'\)\s*\.select\(MATCH_PLAYERS_SAFE_SELECT\)\s*\.eq\('match_id', matchId\)/);
  // Kortet er ikke længere én stor knap, så Invitér kan være en knap for sig.
  assert.match(s, /<div key=\{it\.key\} className="pm-home-next">/);
  assert.match(s, /className="pm-home-next-open"/);
  assert.match(s, /`Mangler \$\{missing\} \$\{missing === 1 \? 'spiller' : 'spillere'\}`/);
  assert.match(s, /className="pm-home-next-invite"/);
  assert.match(s, /const result = await sharePadelMatch\(\{/);
  // Spillere uden billede vises med forbogstaver, ikke ketsjeren.
  assert.match(s, /: nameInitials\(p\.name\) \|\| '\?'\}/);
});

test('Hjem: aktiviteten viser tre ad gangen (før fem)', async () => {
  const s = await src('src/dashboard/HomeTab.jsx');
  assert.match(s, /const FEED_INITIAL_COUNT = 3;/);
});

test('Invitér ligger over kortets trykflade og har 44px', async () => {
  const css = await src('src/styles/home.css');
  assert.match(css, /\.pm-home-next-open::after \{\s*content: '';\s*position: absolute;\s*inset: 0;/);
  assert.match(css, /\.pm-home-next-invite \{\s*position: relative;\s*z-index: 1;\s*min-height: 44px;/);
});
