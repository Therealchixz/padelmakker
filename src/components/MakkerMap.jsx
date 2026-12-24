/**
 * Kort over foreslåede makkere (Find makker, forslag "A" fra ejeren 24. dec. 2026).
 *
 * Privatliv: appen gemmer kun en placering på by/postnummer-niveau (ikke en adresse), og det er
 * den samme by og afstand, der allerede står på makker-kortene. Mærkerne spredes om byens midte,
 * så et mærke viser "cirka her i byen", aldrig hvor nogen bor.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { PmMap, addPin, setPinSpaces } from './PmMap';
import { boundsOf, framePins, groupPins, initials, spreadPins } from '../lib/mapPins';
import '../styles/makker-map.css';

/** Arket ligger ind over kortets nederste kant, og kilden står lige over det. */
const EDGE = { top: 30, left: 34, right: 34, bottom: 84 };
const TOWN_ZOOM = 12;

const SIZE = { best: 50, forslag: 40, andre: 30 };
const MY_SIZE = 20;
/** Hvem der ligger øverst, hvis to mærker rører hinanden. */
const LEVEL = { andre: 1, forslag: 2, mig: 3, flere: 4, best: 5 };

function pinElement(kind, text, level, label) {
  const el = document.createElement('button');
  el.type = 'button';
  // De samme spillere står i listen under kortet, så tastaturet skal ikke igennem dem to gange.
  el.tabIndex = -1;
  el.className = `pm-map-pin pm-map-pin--${kind}`;
  el.setAttribute('aria-label', label);
  el.textContent = text;
  if (level) {
    const chip = document.createElement('span');
    chip.className = 'pm-map-pin-lvl';
    chip.textContent = level;
    el.append(chip);
  }
  return el;
}

/**
 * `players`: de foreslåede makkere (med niveau).
 * `others`: øvrige spillere i nærheden (små mærker), så kortet viser alle og ikke kun forslagene.
 */
export default function MakkerMap({ me, players, others = [], selectedId = null, onSelect, onFail }) {
  const [view, setView] = useState(null);
  const select = useRef(onSelect);
  useEffect(() => { select.current = onSelect; });
  const lat = me?.latitude == null ? null : Number(me.latitude);
  const lng = me?.longitude == null ? null : Number(me.longitude);

  // Listerne er nye, hver gang siden tegnes. Kortet skal kun røres, når spillerne er andre.
  const key = JSON.stringify([
    (players || []).map((p) => [p.id, p.name, p.level, p.latitude, p.longitude, String(p.id) === String(selectedId) ? 'best' : 'forslag']),
    (others || []).map((p) => [p.id, p.name, null, p.latitude, p.longitude, 'andre']),
  ]);
  const pins = useMemo(() => {
    const all = JSON.parse(key).flat().map(([id, name, level, latitude, longitude, kind]) => ({ id, name, level, latitude, longitude, kind }));
    return spreadPins(all, lat == null || lng == null ? null : { lat, lng });
  }, [key, lat, lng]);

  useEffect(() => {
    if (!view || lat == null || lng == null) return undefined;
    const { map } = view;
    const mine = { lat, lng };
    const frame = framePins(mine, pins);
    let moved = false;
    const fit = () => {
      if (moved) return;
      if (frame.length === 0) map.jumpTo({ center: [lng, lat], zoom: TOWN_ZOOM - 1 });
      else map.fitBounds(boundsOf([mine, ...frame]), { padding: EDGE, maxZoom: TOWN_ZOOM, animate: false });
    };
    const byHand = (e) => { if (e.originalEvent) moved = true; };
    fit();
    map.on('resize', fit);
    map.on('movestart', byHand);
    return () => {
      map.off('resize', fit);
      map.off('movestart', byHand);
    };
  }, [view, pins, lat, lng]);

  useEffect(() => {
    if (!view) return undefined;
    const { map } = view;
    const shown = new Map();
    let first = true;

    const openGroup = (group) => {
      map.fitBounds(boundsOf(group.pins), { padding: { top: 56, left: 56, right: 56, bottom: 88 }, maxZoom: 14, duration: 450 });
    };
    const draw = () => {
      const groups = groupPins(pins, map.getZoom());
      const wanted = new Map(groups.map((g) => [g.pins.map((p) => p.id).join('|'), g]));
      let changed = first;
      for (const [id, remove] of shown) {
        if (wanted.has(id)) continue;
        remove();
        shown.delete(id);
        changed = true;
      }
      for (const [id, g] of wanted) {
        if (shown.has(id)) continue;
        const [p] = g.pins;
        const many = g.pins.length > 1;
        const el = many
          ? pinElement(p.kind === 'best' ? 'flere-best' : 'flere', String(g.pins.length), null, `${g.pins.length} spillere${p.kind === 'best' ? ', også dit bedste match' : ''}. Zoom ind`)
          : pinElement(p.kind, initials(p.name), p.level, p.level ? `${p.name}, niveau ${p.level}` : p.name);
        if (!first) el.classList.add('is-new');
        shown.set(id, addPin(view, {
          lat: g.lat,
          lng: g.lng,
          el,
          level: many ? LEVEL.flere : LEVEL[p.kind],
          onTap: () => (many ? openGroup(g) : select.current?.(p.id)),
        }));
        changed = true;
      }
      if (changed) {
        const spaces = groups.map((g) => {
          const size = SIZE[g.pins.length > 1 ? 'forslag' : g.pins[0].kind];
          // Mærket er rundt, så navnet må gerne gå lidt ind i hjørnerne.
          return { lat: g.lat, lng: g.lng, width: size - 6, height: size + 6 };
        });
        setPinSpaces(view, [{ lat, lng, width: MY_SIZE, height: MY_SIZE }, ...spaces]);
      }
      first = false;
    };
    draw();
    map.on('zoom', draw);
    return () => {
      map.off('zoom', draw);
      shown.forEach((remove) => remove());
    };
  }, [view, pins, lat, lng]);

  if (lat == null || lng == null) return null;
  return (
    <PmMap
      className="pm-makker-map"
      lat={lat}
      lng={lng}
      zoom={TOWN_ZOOM - 1}
      zoomButtons="mus"
      label="Kort over spillere nær dig. Mærkerne viser cirka hvor i byen."
      onReady={(ready) => {
        const dot = document.createElement('span');
        dot.className = 'pm-map-me';
        addPin(ready, { lat, lng, el: dot, level: LEVEL.mig });
        setView(ready);
        return () => setView(null);
      }}
      onFail={onFail}
    />
  );
}
