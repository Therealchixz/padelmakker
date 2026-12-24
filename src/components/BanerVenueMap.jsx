import { PmMap, addPin, setPinSpaces } from './PmMap';

export const VENUE_DOT_PX = 22;

/** Prikken for et padelcenter. */
export function venueDot() {
  const el = document.createElement('span');
  el.className = 'pm-map-dot';
  return el;
}

/** Lille kort med ét center. */
export function BanerVenueMap({ latitude, longitude, title, onFail = undefined }) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return (
    <PmMap
      className="pm-baner-venue-map"
      lat={lat}
      lng={lng}
      zoom={14}
      zoomButtons="altid"
      label={title ? `Kort over ${title}` : 'Kort over centret'}
      onReady={(view) => {
        addPin(view, { lat, lng, el: venueDot() });
        setPinSpaces(view, [{ lat, lng, width: VENUE_DOT_PX, height: VENUE_DOT_PX }]);
      }}
      onFail={onFail}
    />
  );
}
