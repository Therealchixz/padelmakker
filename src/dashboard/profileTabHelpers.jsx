import { normalizeStringArrayField, canonicalRegionForForm, toPersonNameCase } from '../lib/profileUtils';
import { profilePlaytomicLevel } from '../lib/padelLevelUtils';
import { knownAboutTags } from '../lib/aboutTags';

export function splitDisplayNameToFirstLast(full) {
  const t = String(full || "").trim();
  const i = t.indexOf(" ");
  if (i === -1) return { first_name: t, last_name: "" };
  return { first_name: t.slice(0, i).trim(), last_name: t.slice(i + 1).trim() };
}

// birth_month/birth_day kan ikke læses fra profiles (kolonne-rettighed), så de
// hentes fra brugerens egen auth-metadata, som updateProfile holder i sync.
export function profileFormState(p, authMeta = {}) {
  const { first_name, last_name } = splitDisplayNameToFirstLast(p.full_name || p.name || "");
  return {
    first_name: toPersonNameCase(first_name),
    last_name: toPersonNameCase(last_name),
    full_name: toPersonNameCase(p.full_name || p.name || "") || p.full_name || p.name || "",
    area: canonicalRegionForForm(p.area || p.region || ''),
    city: p.city != null ? String(p.city).trim() : '',
    latitude: p.latitude != null ? Number(p.latitude) : null,
    longitude: p.longitude != null ? Number(p.longitude) : null,
    levelNumeric: profilePlaytomicLevel(p),
    play_style: p.play_style || "Ved ikke endnu",
    court_side: p.court_side || "",
    intent_now: p.intent_now || "",
    bio: p.bio || "",
    about_tags: knownAboutTags(p.about_tags),
    rankedin: p.rankedin_id || "",
    avatar: p.avatar || "🎾",
    availability: normalizeStringArrayField(p.availability),
    available_days: normalizeStringArrayField(p.available_days),
    birth_year: p.birth_year ? String(p.birth_year) : "",
    birth_month: (p.birth_month ?? authMeta?.birth_month) ? String(p.birth_month ?? authMeta.birth_month) : "",
    birth_day: (p.birth_day ?? authMeta?.birth_day) ? String(p.birth_day ?? authMeta.birth_day) : "",
  };
}

/** Fx "12. maj 1990", eller kun året, hvis dag og måned mangler på en ældre profil. */
export function birthDateLabel({ birth_year: year, birth_month: month, birth_day: day }) {
  if (!year || !month || !day) return year || '';
  return new Date(Number(year), Number(month) - 1, Number(day))
    .toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' });
}
