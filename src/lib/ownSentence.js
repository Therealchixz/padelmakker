/**
 * Er fejlteksten en af vores egne sætninger på dansk, så en spiller kan bruge den til noget?
 * Koder ("match_full") og engelske sætninger kommer fra databasen, biblioteker og servere.
 */
const TECHNICAL_RE =
  /^(PGRST|JWT|JSON|TypeError|NetworkError|AbortError)|postgres|violates|permission denied|row-level|\brls\b|\brpc\b|supabase|stack|at Object\.|unexpected token|[a-z]_[a-z]/i;

const ENGLISH_RE =
  /\b(the|this|must|cannot|could|not|be|was|were|failed|error|invalid|request|gateway|cancell?ed|aborted|unexpected|missing|unknown|unavailable|unauthorized|forbidden|required|without|please|try again)\b/i;

export function isOwnSentence(text) {
  const raw = String(text || '').trim();
  return raw.length > 0 && raw.length <= 180 && !TECHNICAL_RE.test(raw) && !ENGLISH_RE.test(raw);
}
