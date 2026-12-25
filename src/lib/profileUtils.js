import { DEFAULT_REGION } from "./platformConstants.js"
import { canonicalAppRegion, isValidAppRegion } from "./appRegions.js"
import { toPersonNameCase } from "./personNameCase.js"
import { parseGeoCoords } from "./geoDistance.js"

export const canonicalRegionForForm = canonicalAppRegion
export const isValidProfileRegion = isValidAppRegion
export { toPersonNameCase }

/** Beregn præcis alder ud fra fødselsår, evt. måned og dag */
export function calcAge(birth_year, birth_month, birth_day) {
  if (!birth_year) return null;
  const today = new Date();
  let age = today.getFullYear() - Number(birth_year);
  if (birth_month && birth_day) {
    const hadBirthday =
      (today.getMonth() + 1) > Number(birth_month) ||
      ((today.getMonth() + 1) === Number(birth_month) && today.getDate() >= Number(birth_day));
    if (!hadBirthday) age--;
  }
  return age;
}

/**
 * Supabase/Postgres kan returnere text[] som:
 * - JSON array ["a","b"]
 * - JSON string "[\"a\",\"b\"]" (dobbelt-encoded)
 * - Postgres literal {a,b} eller {"a","b"}
 * React forventer array til .map() — ellers kastes der (ErrorBoundary).
 */

function parsePostgresArrayLiteral(s) {
  const t = String(s).trim()
  if (!t.startsWith("{") || !t.endsWith("}")) return null
  const inner = t.slice(1, -1).trim()
  if (inner === "") return []
  const out = []
  let cur = ""
  let inQuote = false
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i]
    if (c === '"') {
      inQuote = !inQuote
      continue
    }
    if (c === "," && !inQuote) {
      out.push(cur.trim())
      cur = ""
      continue
    }
    cur += c
  }
  out.push(cur.trim())
  return out.map((p) => {
    if (p.startsWith('"') && p.endsWith('"')) return p.slice(1, -1).replace(/\\"/g, '"')
    return p
  })
}

/** Gør værdi til string[] til visning og .map() */
export function normalizeStringArrayField(value) {
  if (value == null) return []
  if (Array.isArray(value)) {
    return value.map((x) => (x == null ? "" : String(x))).filter(Boolean)
  }
  if (typeof value === "string") {
    const t = value.trim()
    if (t === "") return []
    if (t.startsWith("{") && t.endsWith("}")) {
      const p = parsePostgresArrayLiteral(t)
      return Array.isArray(p) ? p.filter(Boolean) : []
    }
    if (t.startsWith("[")) {
      try {
        const j = JSON.parse(t)
        return Array.isArray(j) ? j.map((x) => String(x)).filter(Boolean) : []
      } catch {
        return []
      }
    }
    try {
      const j = JSON.parse(t)
      if (Array.isArray(j)) return j.map((x) => String(x)).filter(Boolean)
    } catch {
      /* ikke JSON */
    }
    return []
  }
  return []
}

/**
 * Én-gangs sync: ny bruger har onboarding-data i auth.user_metadata, men `profiles` kan være
 * oprettet af en DB-trigger uden de felter. Kør UPDATE med denne patch og sæt derefter
 * onboarding_applied_to_profile i metadata.
 *
 * @param {Record<string, unknown>} meta — user_metadata
 * @param {Record<string, unknown> | null} [existingProfile] — nuværende profiles-række (hvis nogen)
 */
export function buildOnboardingProfileRowPatch(meta, existingProfile = null) {
  if (meta == null || typeof meta !== "object") return null
  if (meta.onboarding_completed !== true || meta.onboarding_applied_to_profile === true) return null
  const displayName = toPersonNameCase(String(meta.full_name || meta.name || "").trim())
  if (!displayName) return null

  const metaAvail = normalizeStringArrayField(meta.availability)
  const birthNum = meta.birth_year != null && meta.birth_year !== "" ? Number(meta.birth_year) : null
  const metaArea =
    canonicalRegionForForm(meta.area || meta.region || "") || DEFAULT_REGION
  const metaCity = meta.city != null ? String(meta.city).trim() : ""
  const metaDays = normalizeStringArrayField(meta.available_days)
  const metaSpot = parseGeoCoords(meta.latitude, meta.longitude)

  if (existingProfile && typeof existingProfile === "object") {
    const p = existingProfile
    const profAvail = normalizeStringArrayField(p.availability)
    const profArea = canonicalRegionForForm(String(p.area || "").trim()) || ""
    const profBirth = p.birth_year != null && p.birth_year !== "" ? Number(p.birth_year) : null
    const availMatch =
      profAvail.length === metaAvail.length &&
      metaAvail.length > 0 &&
      metaAvail.every((x, i) => x === profAvail[i])
    const birthMatch =
      profBirth != null &&
      !Number.isNaN(profBirth) &&
      birthNum != null &&
      !Number.isNaN(birthNum) &&
      profBirth === birthNum
    const areaMatch = profArea === metaArea
    const nameOk =
      String(p.full_name || p.name || "")
        .trim()
        .toLowerCase() === displayName.toLowerCase()
    if (nameOk && availMatch && birthMatch && areaMatch) {
      // Resten er på plads. Mangler dagene eller byens placering, så læg kun dem ind.
      const missing = {}
      if (metaDays.length && !normalizeStringArrayField(p.available_days).length) missing.available_days = metaDays
      if (metaCity && metaSpot && !parseGeoCoords(p.latitude, p.longitude) && [metaCity, ""].includes(String(p.city || "").trim())) {
        Object.assign(missing, { city: metaCity, ...metaSpot })
      }
      return Object.keys(missing).length ? missing : null
    }
  }

  const levelNum = meta.level != null && meta.level !== "" ? Number(meta.level) : NaN
  const existingAvatar =
    existingProfile && typeof existingProfile.avatar === "string" ? existingProfile.avatar.trim() : ""
  const keepPhotoAvatar =
    existingAvatar.startsWith("http://") || existingAvatar.startsWith("https://")
  const patch = {
    full_name: displayName,
    name: displayName,
    level: !Number.isNaN(levelNum) ? levelNum : 3, // standard 3.0 – 5.0 er Elite på DPF-skalaen
    play_style: String(meta.play_style || "Ved ikke endnu").trim() || "Ved ikke endnu",
    area: metaArea,
    city: metaCity || null,
    // Dage og byens placering manglede her (gennemgang 25. dec. 2026): alle, der oprettede sig med
    // telefonnummer, mistede deres dage og blev spurgt om deres by igen lige efter SMS-koden.
    ...(metaCity && metaSpot ? metaSpot : {}),
    availability: metaAvail,
    available_days: metaDays,
    bio: String(meta.bio || "").trim(),
    birth_year: birthNum != null && !Number.isNaN(Number(birthNum)) ? Number(birthNum) : null,
    birth_month: meta.birth_month != null ? Number(meta.birth_month) : null,
    birth_day: meta.birth_day != null ? Number(meta.birth_day) : null,
    court_side: meta.court_side || null,
    intent_now: meta.intent_now || null,
  }
  if (keepPhotoAvatar) {
    patch.avatar = existingAvatar
  } else {
    patch.avatar = meta.avatar || "🎾"
  }
  return patch
}

export function normalizeProfileRow(p) {
  if (p == null || typeof p !== "object") return p
  const rawRegion =
    p.area != null && String(p.area).trim() !== ""
      ? p.area
      : p.region != null && String(p.region).trim() !== ""
        ? p.region
        : ""
  const region = rawRegion ? canonicalRegionForForm(rawRegion) : ""
  const displayName = toPersonNameCase(p.full_name || p.name || "")
  return {
    ...p,
    full_name:      displayName || (p.full_name != null ? String(p.full_name) : p.full_name),
    name:           displayName || (p.name != null ? String(p.name) : p.name),
    area:           region,
    city:           p.city != null ? String(p.city).trim() : null,
    availability:   normalizeStringArrayField(p.availability),
    available_days: normalizeStringArrayField(p.available_days),
    // Matchmaking-felter: sikr korrekte typer
    latitude:       p.latitude  != null ? Number(p.latitude)  : null,
    longitude:      p.longitude != null ? Number(p.longitude) : null,
    travel_willing: p.travel_willing === true,
    seeking_match:  p.seeking_match  === true,
    match_watch_enabled: p.match_watch_enabled === true,
    match_search_prefs:
      p.match_search_prefs != null && typeof p.match_search_prefs === 'object' && !Array.isArray(p.match_search_prefs)
        ? p.match_search_prefs
        : {},
    makker_watch_enabled: p.makker_watch_enabled === true,
    makker_search_prefs:
      p.makker_search_prefs != null && typeof p.makker_search_prefs === 'object' && !Array.isArray(p.makker_search_prefs)
        ? p.makker_search_prefs
        : {},
    intent_now:     p.intent_now     != null ? String(p.intent_now) : null,
    preferred_partner_level: p.preferred_partner_level != null ? String(p.preferred_partner_level) : null,
    last_active_at: p.last_active_at ?? null,
  }
}

/**
 * Har brugeren gennemført onboarding (profilfelter — ikke JWT metadata)?
 *
 * Skal kræve det samme som opret-siden, ikke mere. Før krævede den også en
 * spillestil forskellig fra "Ved ikke endnu" og mindst ét tidspunkt, men opret-
 * siden tilbyder "Ved ikke endnu" som valg og siger, at tidspunkter er valgfri.
 * Så blev 30 brugere, der havde gjort alt rigtigt, sendt tilbage til start
 * (gennemgang 3. nov. 2026). Fødselsdato kommer kun fra opret-siden, så den
 * skiller stadig en udfyldt profil fra en tom.
 */
export function isOnboardingComplete(user, profile) {
  if (!user || !profile) return false
  const birthOk = profile.birth_year != null && String(profile.birth_year).trim() !== ''
  const styleOk = String(profile.play_style || '').trim() !== ''
  return birthOk && styleOk
}

function isGenericProfileName(name) {
  const t = String(name || '').trim().toLowerCase()
  return !t || t === 'ny spiller' || t === 'ny' || t === 'spiller'
}

/** Profil med reelt indhold (fx nået til telefon-trinnet men ikke gemt onboarding_completed). */
export function hasSubstantialProfileProgress(profile) {
  if (!profile) return false
  const name = String(profile.full_name || profile.name || '').trim()
  if (!name || isGenericProfileName(name)) return false

  const availOk = normalizeStringArrayField(profile.availability).length > 0
  const areaOk = isValidProfileRegion(profile.area)
  const birthOk = profile.birth_year != null && String(profile.birth_year).trim() !== ''
  const styleOk = String(profile.play_style || '').trim() !== ''

  return (availOk && areaOk) || (birthOk && styleOk)
}

/**
 * Må brugeren bruge dashboard (ikke sendes til /opret)?
 * SMS-undtagelse fjerner kun telefonkrav — genbruger ikke onboarding hvis profilen allerede er udfyldt.
 */
export function canAccessDashboard(user, profile, options = {}) {
  if (!user || !profile) return false
  if (isOnboardingComplete(user, profile)) return true
  if (options.phoneExempt !== true) return false
  return hasSubstantialProfileProgress(profile)
}
