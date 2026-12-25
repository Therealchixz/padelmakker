/**
 * Scroll et felt (eller dets container) ind i view og fokusér input hvis muligt.
 * Returnerer cleanup til setTimeout.
 */
export function scrollFormFieldIntoView(containerEl, { focusEl, block = 'center', delayMs = 50 } = {}) {
  if (!containerEl || typeof containerEl.scrollIntoView !== 'function') return undefined;
  const id = window.setTimeout(() => {
    containerEl.scrollIntoView({ behavior: 'smooth', block });
    const focusTarget = focusEl
      ?? (containerEl.matches?.('input, select, textarea, button') ? containerEl : null)
      ?? containerEl.querySelector?.(
        'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea, [tabindex]:not([tabindex="-1"])',
      );
    focusTarget?.focus?.({ preventScroll: true });
  }, delayMs);
  return () => window.clearTimeout(id);
}

/** Scroll til element via id — typisk input#login-email osv. */
export function scrollToFieldById(fieldId, options) {
  if (!fieldId || typeof document === 'undefined') return undefined;
  const el = document.getElementById(fieldId);
  if (!el) return undefined;
  const container = el.closest('[data-pm-field]') ?? el.closest('.pm-field') ?? el.parentElement ?? el;
  return scrollFormFieldIntoView(container, { focusEl: el, ...options });
}

/** Første onboarding-felt ud fra missingStepRequirements-labels. */
export const ONBOARDING_MISSING_FIELD_IDS = {
  'fornavn og efternavn': 'onb-first-name',
  'gyldig e-mail': 'onb-email',
  'adgangskode på mindst 8 tegn': 'onb-password',
  'gyldigt telefonnummer': 'onb-phone',
  'gyldig fødselsdato': 'onb-birth-day',
  niveau: 'onb-level-section',
  spillestil: 'onb-style',
  'side på banen': 'onb-court-side',
  region: 'onb-region',
  by: 'onb-city',
  'accept af vilkår og privatlivspolitik': 'onb-terms',
};

export function resolveOnboardingFieldIdFromMissing(missingLabels) {
  if (!Array.isArray(missingLabels) || missingLabels.length === 0) return null;
  return ONBOARDING_MISSING_FIELD_IDS[missingLabels[0]] ?? null;
}

/** Ekstra input-styling når et felt har valideringsfejl (rød kant). */
export function fieldValidationErrorStyle(hasError) {
  if (!hasError) return {};
  return {
    borderColor: 'var(--pm-red)',
    boxShadow: '0 0 0 1px color-mix(in srgb, var(--pm-red) 27%, transparent)',
  };
}
