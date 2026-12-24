/**
 * Melder man sig til en kamp eller turnering langt fra sit eget niveau, bliver man spurgt først
 * (ejeren 24. dec. 2026). Man må stadig gerne være med.
 */
import { parseMatchLevelRange } from './matchLevelRange.js';
import { eloRangeToLevelRange, formatPlaytomicLevel, levelRangeText, parsePlaytomicLevelField } from './padelLevelUtils.js';

/** Så langt uden for niveauet skal man være, før vi spørger. Lige ved siden af er fint. */
export const FAR_FROM_LEVEL = 0.5;

/**
 * Spørgsmålet til `useConfirm`, eller null, når niveauet passer, eller vi ikke kender det.
 *
 * @param {{ min: unknown, max: unknown } | null | undefined} range det niveau, der er valgt til
 * @param {unknown} playerLevel spillerens eget niveau fra profilen
 * @param {{ what?: 'Kampen' | 'Turneringen', confirmLabel?: string }} [options]
 *   `confirmLabel` er det samme som på knappen, der blev trykket på
 */
export function levelWarning(range, playerLevel, { what = 'Kampen', confirmLabel = 'Tilmeld mig' } = {}) {
  const level = parsePlaytomicLevelField(playerLevel);
  const min = parsePlaytomicLevelField(range?.min);
  const max = parsePlaytomicLevelField(range?.max);
  if (level == null || min == null || max == null) return null;
  const tenths = (n) => Math.round(n * 10);
  const over = tenths(min) - tenths(level);
  const under = tenths(level) - tenths(max);
  if (Math.max(over, under) < tenths(FAR_FROM_LEVEL)) return null;
  return {
    title: over > 0 ? `${what} er over dit niveau` : `${what} er under dit niveau`,
    description: `Den er lavet til ${levelRangeText(min, max).toLowerCase()}, og du er niveau ${formatPlaytomicLevel(level)}. Vil du være med alligevel?`,
    confirmLabel,
    cancelLabel: 'Fortryd',
  };
}

/** En 2v2-kamps niveau står i `level_range` ("elo:913-980"). */
export function matchLevelWarning(match, playerLevel, confirmLabel) {
  const { min, max } = parseMatchLevelRange(match?.level_range);
  return levelWarning(eloRangeToLevelRange(min, max), playerLevel, { confirmLabel });
}
