import test from 'node:test';
import assert from 'node:assert/strict';
import { BANER_VENUES } from '../../src/lib/banerVenues.js';
import { normalizeVenueName, venueCoordsByName, venueDistanceLabel } from '../../src/lib/venueCoords.js';

const venue = BANER_VENUES.find((v) => v.latitude && v.longitude && v.title && !v.coordsApprox);
const byOnly = BANER_VENUES.find((v) => v.latitude && v.longitude && v.title && v.coordsApprox);

test('banens navn findes uanset store bogstaver, accenter og ekstra mellemrum', () => {
  assert.equal(normalizeVenueName('  Padél   Nord '), 'padel nord');
  assert.equal(normalizeVenueName(null), '');
  assert.ok(venueCoordsByName(venue.title));
  assert.deepEqual(venueCoordsByName(`  ${venue.title.toUpperCase()} `), venueCoordsByName(venue.title));
  assert.equal(venueCoordsByName('Bane ikke valgt endnu'), null);
  assert.equal(venueCoordsByName(''), null);
});

test('afstanden på kortet står kun, når vi kender både bane og spiller', () => {
  const coords = venueCoordsByName(venue.title);
  const near = { latitude: coords.latitude + 0.03, longitude: coords.longitude };
  assert.equal(venueDistanceLabel(venue.title, near), '3 km');
  // Kun byens midte kendes: så skriver vi "ca.".
  const city = venueCoordsByName(byOnly.title);
  assert.equal(venueDistanceLabel(byOnly.title, { latitude: city.latitude + 0.03, longitude: city.longitude }), 'ca. 3 km');
  assert.equal(venueDistanceLabel(venue.title, null), '');
  assert.equal(venueDistanceLabel(venue.title, { latitude: null, longitude: null }), '');
  assert.equal(venueDistanceLabel('Ukendt hal', near), '');
});
