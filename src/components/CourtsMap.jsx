import { useState } from 'react';
import { venueBookingUrl, venueDisplayName } from '../lib/venueSlots';
import { copenhagenDateYmd } from '../lib/banerVenues';
import { boundsOf } from '../lib/mapPins';
import { PmMap, addPin, setPinSpaces } from './PmMap';
import { VENUE_DOT_PX, venueDot } from './BanerVenueMap';

function venueCard(venue) {
  const card = document.createElement('div');
  const name = document.createElement('b');
  name.textContent = venueDisplayName(venue);
  const place = document.createElement('span');
  place.textContent = venue.indoor ? 'Inde' : 'Ude';
  const link = document.createElement('a');
  link.href = venueBookingUrl(venue, copenhagenDateYmd());
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'Åbn booking';
  card.append(name, place, link);
  return card;
}

/** Centrene omkring en by på et kort. */
export function CourtsMap({ city, venues }) {
  const [noMap, setNoMap] = useState(false);
  // Listen under kortet viser de samme centre.
  if (noMap || !venues.length) return null;
  return (
    <PmMap
      key={`${city.name}|${venues.length}`}
      className="pm-cc-map"
      lat={city.lat}
      lng={city.lng}
      zoom={11}
      lazy
      zoomButtons="altid"
      label={`Kort over padelcentre omkring ${city.name}`}
      onReady={(view) => {
        const { ml, map } = view;
        const card = new ml.Popup({ offset: 16, maxWidth: '260px', focusAfterOpen: false });
        const points = venues.map(({ venue }) => {
          const at = { lat: Number(venue.latitude), lng: Number(venue.longitude) };
          addPin(view, {
            ...at,
            el: venueDot(),
            onTap: () => card.setLngLat([at.lng, at.lat]).setDOMContent(venueCard(venue)).addTo(map),
          });
          return at;
        });
        setPinSpaces(view, points.map((at) => ({ ...at, width: VENUE_DOT_PX, height: VENUE_DOT_PX })));
        map.fitBounds(boundsOf([...points, city]), { padding: 36, maxZoom: 12, animate: false });
      }}
      onFail={() => setNoMap(true)}
    />
  );
}
