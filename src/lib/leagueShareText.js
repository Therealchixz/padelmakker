/** Teksten, der sendes med, når en liga deles med venner. Ingen supabase- eller vite-imports. */
import { shareWhenLabel } from './matchShareText.js';

/**
 * @param {object} league
 * @param {{ teamCount?: number }} [opts]
 */
export function buildLeagueShareText(league, { teamCount = 0 } = {}) {
  const max = Number(league?.max_teams) || 0;
  const left = Math.max(0, max - teamCount);
  const start = shareWhenLabel({ date: league?.start_date });
  const deadline = shareWhenLabel({ date: league?.registration_deadline });
  return [
    `Spil med i padelligaen "${String(league?.name || 'Liga').trim()}" 🎾`,
    start ? `Starter ${start}` : '',
    max > 0 && left > 0 ? `Plads til ${left} hold mere` : '',
    `Find en makker, og tilmeld jer gratis på PadelMakker${deadline ? ` senest ${deadline}` : ''}.`,
  ].filter(Boolean).join('\n');
}
