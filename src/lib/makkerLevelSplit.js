/**
 * "Makkere på dit niveau" skal være på dit niveau. Nye spillere har alle ELO 1000,
 * så forslagene skelner ikke selv: en begynder på 1,0 kunne se en på 5,0 under
 * den overskrift (målt 22. dec. 2026).
 */
export const SAME_LEVEL_MAX_DIFF = 1;

export function isSameLevel(myLevel, otherLevel) {
  const a = Number(myLevel);
  const b = Number(otherLevel);
  if (myLevel == null || myLevel === '' || !Number.isFinite(a)) return true;
  if (otherLevel == null || otherLevel === '' || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= SAME_LEVEL_MAX_DIFF + 1e-9;
}

/** Forslag på samme niveau først (rækkefølgen indbyrdes bevares), og hvor mange de er. */
export function sameLevelFirst(suggestions, myLevel) {
  const same = [];
  const other = [];
  for (const s of suggestions || []) {
    (isSameLevel(myLevel, s?.profile?.level) ? same : other).push(s);
  }
  return { ordered: [...same, ...other], sameCount: same.length };
}

export function makkerSheetTitle(sameCount) {
  if (sameCount === 0) return 'Makkere i nærheden';
  return sameCount === 1 ? '1 makker på dit niveau' : `${sameCount} makkere på dit niveau`;
}
