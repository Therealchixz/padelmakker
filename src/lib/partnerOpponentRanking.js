/** Mindst én fælles kamp/runder for at vises under Relationer på profilen. */
export const MIN_RELATION_GAMES_TOGETHER = 1;

function sortByPartnerWinRateDesc(a, b) {
  const rateA = a.asPartner.wins / a.asPartner.games;
  const rateB = b.asPartner.wins / b.asPartner.games;
  if (rateB !== rateA) return rateB - rateA;
  return b.asPartner.games - a.asPartner.games;
}

function sortByOpponentWinRateAsc(a, b) {
  const rateA = a.asOpponent.wins / a.asOpponent.games;
  const rateB = b.asOpponent.wins / b.asOpponent.games;
  if (rateA !== rateB) return rateA - rateB;
  return b.asOpponent.games - a.asOpponent.games;
}

/**
 * Fordeler makkere og modstandere i "Vinder mest med/mod" og "Taber mest med/mod".
 * Man vinder mest med/mod dem, hvor man har vundet mindst halvdelen af kampene,
 * og taber mest med/mod resten. Så står ingen i begge lister, og ingen vises under
 * "Taber mest" med 0 % nederlag.
 */
export function rankPartnerOpponentRelations(all) {
  const list = Array.isArray(all) ? all : [];
  const partnerRate = (p) => p.asPartner.wins / p.asPartner.games;
  const opponentRate = (p) => p.asOpponent.wins / p.asOpponent.games;
  const qualifiedPartners = list.filter((p) => p.asPartner.games >= MIN_RELATION_GAMES_TOGETHER);
  const qualifiedOpponents = list.filter((p) => p.asOpponent.games >= MIN_RELATION_GAMES_TOGETHER);

  const partners = qualifiedPartners
    .filter((p) => p.asPartner.wins > 0 && partnerRate(p) >= 0.5)
    .sort(sortByPartnerWinRateDesc)
    .slice(0, 3);
  const worstPartners = qualifiedPartners
    .filter((p) => partnerRate(p) < 0.5)
    .sort((a, b) => -sortByPartnerWinRateDesc(a, b))
    .slice(0, 2);
  const bestOpponents = qualifiedOpponents
    .filter((p) => p.asOpponent.wins > 0 && opponentRate(p) >= 0.5)
    .sort((a, b) => -sortByOpponentWinRateAsc(a, b))
    .slice(0, 2);
  const opponents = qualifiedOpponents
    .filter((p) => opponentRate(p) < 0.5)
    .sort(sortByOpponentWinRateAsc)
    .slice(0, 3);
  return { partners, worstPartners, opponents, bestOpponents };
}
