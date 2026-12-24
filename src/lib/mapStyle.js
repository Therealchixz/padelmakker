/**
 * Kortets udseende (ejeren 24. dec. 2026, forslag "A"): roligt og skarpt som i Apples kort, men i
 * appens egne farver, lyst og mørkt. Kortdata er OpenStreetMap, hentet gratis fra OpenFreeMap.
 * Det bruges på Makkere, kampsiderne og Baner, så et kort ser ens ud overalt (`PmMap`).
 */
const HOST = 'https://tiles.openfreemap.org';

/** Kildens navn for spillernes og centrenes mærker, så bynavnene kan rykke sig for dem. */
export const PIN_SOURCE = 'maerker';

export const MAP_COLORS = {
  light: {
    land: '#EEF2F8', town: '#E6ECF5', wood: '#D3EAD2', park: '#CDE9CC', sand: '#F3EEDC', water: '#B4D6FB',
    edge: '#D3DCEA', mainEdge: '#C7D2E4', motorwayEdge: '#B4C3DB', road: '#FFFFFF', mainRoad: '#FFFFFF', motorway: '#FFFFFF',
    building: '#DDE4EF', rail: '#C3CCDB', halo: '#F6F8FC', roadHalo: '#FFFFFF',
    roadName: '#5F6D85', waterName: '#3D72B0', name: '#0B1B33', smallName: '#53627A',
  },
  dark: {
    land: '#14223B', town: '#182846', wood: '#17393A', park: '#184039', sand: '#262B33', water: '#0A1528',
    edge: '#0C1628', mainEdge: '#0C1628', motorwayEdge: '#0C1628', road: '#2D405E', mainRoad: '#3B5071', motorway: '#4A6288',
    building: '#1E3050', rail: '#2A3A54', halo: '#101C31', roadHalo: '#101C31',
    roadName: '#9AA8C0', waterName: '#6F96C9', name: '#F2F6FD', smallName: '#A9B6CC',
  },
};

const name = ['coalesce', ['get', 'name:da'], ['get', 'name']];
const isClass = (...classes) => ['in', ['get', 'class'], ['literal', classes]];
/** Vejene bliver bredere, jo tættere man er på. */
const width = (...stops) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];

const layer = (id, type, sourceLayer, rest) => ({ id, type, source: 'kort', 'source-layer': sourceLayer, ...rest });
const area = (id, sourceLayer, color, rest = {}) => {
  const { opacity, ...others } = rest;
  return layer(id, 'fill', sourceLayer, { ...others, paint: { 'fill-color': color, ...(opacity ? { 'fill-opacity': opacity } : {}) } });
};
const road = (id, classes, color, lineWidth, minzoom) => layer(id, 'line', 'transportation', {
  minzoom,
  filter: isClass(...classes),
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': color, 'line-width': lineWidth },
});
/** Byens navn: helst på sin plads, ellers et lille ryk, og ellers ved siden af. */
const NAME_SPOTS = [
  'center', [0, 0], 'center', [0, 0.6], 'center', [0, -0.6], 'center', [-0.7, 0], 'center', [0.7, 0],
  'top', [0, 1], 'bottom', [0, -1], 'right', [-1.2, 0], 'left', [1.2, 0],
  'top-right', [-0.9, 0.9], 'top-left', [0.9, 0.9], 'bottom-right', [-0.9, -0.9], 'bottom-left', [0.9, -0.9],
  'top', [0, 2], 'bottom', [0, -2], 'right', [-2.4, 0], 'left', [2.4, 0],
];
/** Står der et mærke oven i byens navn, rykker navnet ved siden af i stedet for at blive dækket. */
const place = (id, classes, size, color, halo, { bold = false, minzoom = 0 } = {}) => layer(id, 'symbol', 'place', {
  minzoom,
  filter: isClass(...classes),
  layout: {
    'text-field': name,
    'text-font': [bold ? 'Noto Sans Bold' : 'Noto Sans Regular'],
    'text-size': size,
    'text-max-width': 8,
    'text-padding': 1,
    'text-variable-anchor-offset': NAME_SPOTS,
    'text-justify': 'auto',
  },
  paint: { 'text-color': color, 'text-halo-color': halo, 'text-halo-width': 1.4 },
});

export const NO_PINS = { type: 'FeatureCollection', features: [] };

/**
 * @param {'light' | 'dark'} theme
 * @param {object} [pins] pladserne, der allerede er sat, når kortet skifter mellem lyst og mørkt
 */
export function mapStyle(theme, pins = NO_PINS) {
  const c = MAP_COLORS[theme === 'dark' ? 'dark' : 'light'];
  const small = ['minor', 'service'];
  const middle = ['tertiary', 'secondary'];
  const main = ['primary', 'trunk'];
  return {
    version: 8,
    glyphs: `${HOST}/fonts/{fontstack}/{range}.pbf`,
    sources: {
      kort: { type: 'vector', url: `${HOST}/planet` },
      [PIN_SOURCE]: { type: 'geojson', data: pins },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      area('by', 'landuse', c.town, { filter: isClass('residential', 'suburb', 'neighbourhood', 'commercial', 'industrial', 'retail') }),
      area('skov', 'landcover', c.wood, { filter: isClass('wood', 'grass'), opacity: ['interpolate', ['linear'], ['zoom'], 8, 0.7, 13, 1] }),
      area('park', 'park', c.park, { opacity: 0.6 }),
      area('sand', 'landcover', c.sand, { filter: isClass('sand') }),
      area('vand', 'water', c.water),
      layer('aa', 'line', 'waterway', { minzoom: 11, paint: { 'line-color': c.water, 'line-width': width(11, 0.6, 16, 4) } }),
      layer('landingsbane', 'line', 'aeroway', { minzoom: 11, paint: { 'line-color': c.edge, 'line-width': width(11, 1.5, 15, 14) } }),
      area('hus', 'building', c.building, { minzoom: 13, opacity: ['interpolate', ['linear'], ['zoom'], 13, 0, 14, 1] }),
      layer('jernbane', 'line', 'transportation', { minzoom: 10, filter: isClass('rail'), paint: { 'line-color': c.rail, 'line-width': width(10, 0.6, 15, 1.8) } }),
      road('kant-lille', small, c.edge, width(12, 0.8, 14, 4.2, 18, 18), 12.2),
      road('kant-mellem', middle, c.edge, width(8, 0.8, 12, 3.6, 14, 7, 18, 26), 9),
      road('kant-stor', main, c.mainEdge, width(6, 0.8, 10, 2.6, 12, 5, 14, 9, 18, 30), 6),
      road('kant-motorvej', ['motorway'], c.motorwayEdge, width(5, 1, 10, 3.6, 12, 6, 14, 10, 18, 34), 5),
      road('vej-lille', small, c.road, width(11.5, 0.3, 14, 2.8, 18, 16), 11.5),
      road('vej-mellem', middle, c.road, width(8, 0.4, 12, 2.4, 14, 5.4, 18, 23), 9),
      road('vej-stor', main, c.mainRoad, width(6, 0.5, 10, 1.6, 12, 3.6, 14, 7.2, 18, 27), 6),
      road('vej-motorvej', ['motorway'], c.motorway, width(5, 0.5, 10, 2.2, 12, 4.2, 14, 8, 18, 30), 5),
      layer('vejnavn', 'symbol', 'transportation_name', {
        minzoom: 13.2,
        filter: isClass(...main, ...middle),
        layout: { 'symbol-placement': 'line', 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'symbol-spacing': 320 },
        paint: { 'text-color': c.roadName, 'text-halo-color': c.roadHalo, 'text-halo-width': 1.4 },
      }),
      layer('vandnavn', 'symbol', 'water_name', {
        filter: ['==', ['geometry-type'], 'Point'],
        layout: { 'text-field': name, 'text-font': ['Noto Sans Italic'], 'text-size': 12, 'text-max-width': 6 },
        paint: { 'text-color': c.waterName },
      }),
      place('kvarter', ['suburb', 'neighbourhood', 'quarter'], 11, c.smallName, c.halo, { minzoom: 11.5 }),
      place('landsby', ['village', 'hamlet'], 11.5, c.smallName, c.halo, { minzoom: 9 }),
      place('koebstad', ['town'], ['interpolate', ['linear'], ['zoom'], 7, 12, 13, 16], c.name, c.halo, { bold: true, minzoom: 7 }),
      place('storby', ['city'], ['interpolate', ['linear'], ['zoom'], 6, 13, 13, 18], c.name, c.halo, { bold: true }),
      // Usynlig: her står mærkerne, og den øverste får plads først, så navnene viger.
      {
        id: PIN_SOURCE,
        type: 'symbol',
        source: PIN_SOURCE,
        layout: { 'icon-image': ['get', 'space'], 'icon-allow-overlap': true, 'icon-anchor': ['get', 'anchor'] },
      },
    ],
  };
}
