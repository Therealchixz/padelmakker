/** Titler og tekster på de offentlige banesider. Bruges af siden, DocumentHead og prerender-scriptet. */
import { cityBySlug } from './padelCities.js';

export const COURTS_INDEX_META = {
  title: 'Ledige padelbaner i hele Danmark | PadelMakker',
  description: 'Se ledige padelbaner i din by i aften og de næste to uger. Over 250 centre, gratis og uden login.',
};

export function cityIntro(city, centreCount) {
  const n = centreCount === 1 ? '1 padelcenter' : `${centreCount} padelcentre`;
  return `Se ledige tider hos ${n} i og omkring ${city.name}. Du vælger en tid her og booker hos centret. Gratis og uden login.`;
}

export function cityMeta(slug) {
  const city = cityBySlug(slug);
  if (!city) return null;
  return {
    title: `Ledige padelbaner i ${city.name} i aften | PadelMakker`,
    description: `Se, hvilke padelbaner der er ledige i ${city.name} i aften og de næste to uger. Priser og booking hos centret. Gratis og uden login.`,
  };
}
