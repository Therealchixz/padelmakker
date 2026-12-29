/** Mindst én fælles kamp/runder for at vises under Relationer på profilen. */
export const MIN_RELATION_GAMES_TOGETHER = 1;

/** Andelen af kampe, man vandt. En uafgjort tæller som en halv (ejeren 25. dec. 2026). */
const winRate = (s) => (s.wins + (s.draws || 0) / 2) / s.games;
/** Andelen af kampe, man tabte, i procent. Uafgjort er ikke et nederlag. */
export const lossPercent = (s) => Math.round(((s.games - s.wins - (s.draws || 0)) / s.games) * 100);

function sortByPartnerWinRateDesc(a, b) {
  const rateA = winRate(a.asPartner);
  const rateB = winRate(b.asPartner);
  if (rateB !== rateA) return rateB - rateA;
  return b.asPartner.games - a.asPartner.games;
}

function sortByOpponentWinRateAsc(a, b) {
  const rateA = winRate(a.asOpponent);
  const rateB = winRate(b.asOpponent);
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
  const partnerRate = (p) => winRate(p.asPartner);
  const opponentRate = (p) => winRate(p.asOpponent);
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

/** Tæl en runde eller en ligakamp med for en makker ('partner') eller modstander ('opponent'). */
export function bumpRelation(statsMap, otherUserId, meta, role, outcome) {
  const key = String(otherUserId);
  if (!statsMap[key]) {
    statsMap[key] = {
      userId: otherUserId,
      name: meta?.name || 'Ukendt',
      emoji: meta?.emoji || '👤',
      asPartner: { games: 0, wins: 0, draws: 0 },
      asOpponent: { games: 0, wins: 0, draws: 0 },
    };
  }
  const side = role === 'partner' ? statsMap[key].asPartner : statsMap[key].asOpponent;
  side.games += 1;
  if (outcome === 'win') side.wins += 1;
  else if (outcome === 'tie') side.draws += 1;
}

/** Americano/Mexicano og Liga: samme fordeling som 2v2, så ingen står begge steder. */
export function relationListsFrom(statsMap) {
  const { partners, worstPartners, opponents, bestOpponents } = rankPartnerOpponentRelations(Object.values(statsMap));
  return {
    bestPartners: partners,
    toughestPartners: worstPartners,
    hardestOpponents: opponents,
    easiestOpponents: bestOpponents,
  };
}
