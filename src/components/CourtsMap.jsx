import { useEffect, useRef } from 'react';
import { venueBookingUrl, venueDisplayName } from '../lib/venueSlots';
import { copenhagenDateYmd } from '../lib/banerVenues';

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * Centrene omkring en by på et kort. Leaflet hentes først, når kortet er ved at komme
 * til syne, så siden er hurtig at åbne.
 */
export function CourtsMap({ city, venues }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !venues.length) return undefined;
    let cancelled = false;
    let map = null;

    const draw = async () => {
      const [{ default: L }] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
      if (cancelled || !ref.current) return;
      map = L.map(ref.current, { scrollWheelZoom: false });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);
      const today = copenhagenDateYmd();
      const points = venues.map(({ venue }) => {
        const name = escapeHtml(venueDisplayName(venue));
        L.circleMarker([venue.latitude, venue.longitude], {
          radius: 9,
          weight: 2.5,
          color: '#FFFFFF', // ui-hex-allow: Leaflet SVG-markør-option (ikke CSS, kan ikke være var())
          fillColor: '#1463F3', // ui-hex-allow: Leaflet SVG-markør-option (ikke CSS, kan ikke være var())
          fillOpacity: 1,
        })
          .bindPopup(
            `<b>${name}</b><br>${venue.indoor ? 'Inde' : 'Ude'}<br><a href="${escapeHtml(venueBookingUrl(venue, today))}" target="_blank" rel="noopener noreferrer">Åbn booking</a>`,
          )
          .addTo(map);
        return [venue.latitude, venue.longitude];
      });
      map.fitBounds(L.latLngBounds([...points, [city.lat, city.lng]]), { padding: [28, 28], maxZoom: 13 });
    };

    if (typeof IntersectionObserver === 'undefined') {
      void draw();
    } else {
      const io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          void draw();
        }
      }, { rootMargin: '300px' });
      io.observe(el);
      return () => { cancelled = true; io.disconnect(); map?.remove(); };
    }
    return () => { cancelled = true; map?.remove(); };
  }, [city, venues]);

  return <div ref={ref} className="pm-cc-map" role="group" aria-label={`Kort over padelcentre omkring ${city.name}`} />;
}
