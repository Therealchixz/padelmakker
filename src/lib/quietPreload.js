/**
 * Holder styr på, om det kun er stille forhånds-hentning, der er i gang.
 *
 * Mangler en kodefil, genindlæser appen sig selv én gang (se main.jsx), for så er der lagt
 * en ny version ud. Det må ikke ske, fordi en side, brugeren slet ikke har åbnet, ikke
 * kunne hentes på et dårligt mobilnet. Så ville appen hoppe uden grund.
 */
let quiet = 0;
let visible = 0;

/** Kør en stille hentning. Fejl sluges; siden prøver selv igen, når den åbnes. */
export async function quietly(load) {
  quiet += 1;
  try {
    await load();
  } catch {
    /* ligegyldigt her */
  } finally {
    quiet -= 1;
  }
}

/** Kør en hentning, som brugeren står og venter på. */
export async function loadVisibly(load) {
  visible += 1;
  try {
    return await load();
  } finally {
    visible -= 1;
  }
}

export function isOnlyPreloadingQuietly() {
  return quiet > 0 && visible === 0;
}
