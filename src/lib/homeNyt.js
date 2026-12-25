import { countLabel } from './danishCount.js';
import { firstNameOrDeleted } from './deletedPlayer.js';
import { formatMatchLevelRangeLabel, formatPlaytomicLevel } from './padelLevelUtils.js';
import { canonicalAppRegion, regionDisplayLabel } from './appRegions.js';
import { isPastSlot } from './inviteMatchState.js';
import { copenhagenTodayYmd, dayAndTimeDa } from './matchDisplayUtils.js';

/**
 * "Nyt på PadelMakker" på Hjem (ejeren 25. dec. 2026, forslag "B"): kampe, resultater, turneringer og
 * ligaer i ét hvidt kort. Dem, der søger makker, står for sig selv ovenover (homeMakkere.js).
 * Der står altid mindst seks ting, så appen ser levende ud: "mindst de sidste 5-7 ting" (ejeren
 * samme dag). Er der for lidt fra banerne, fyldes der op med nye spillere og til sidst det ældre.
 * Ens egen region står først, og ingen hænges ud med et nederlag (ejeren samme dag).
 */
export const NYT_MIN = 6;

/** Ældre end det kommer kun med, når der ellers ville stå for lidt. */
export const NYT_MAX_DAYS = 30;
const DAY_MS = 86400000;

function daysSince(iso, now) {
  const at = new Date(iso || NaN);
  if (Number.isNaN(at.getTime())) return null;
  const day = (d) => Date.parse(`${copenhagenTodayYmd(d)}T00:00:00Z`);
  return Math.round((day(new Date(now)) - day(at)) / DAY_MS);
}

/** "i dag", "i går", "for 3 dage siden" eller "2. dec.". */
export function nytWhen(iso, now = Date.now()) {
  const days = daysSince(iso, now);
  if (days == null) return '';
  if (days <= 0) return 'i dag';
  if (days === 1) return 'i går';
  if (days < 7) return `for ${days} dage siden`;
  return new Date(iso).toLocaleDateString('da-DK', { day: 'numeric', month: 'short', timeZone: 'Europe/Copenhagen' });
}

/** Det, man selv er med i, står allerede øverst på Hjem, og en fuld kamp er der intet at gøre ved. */
function isRelevant(row, { userId, shownMatchIds = new Set(), shownPlayerIds = new Set() }) {
  const me = String(userId || '');
  // Står spilleren allerede på et kort ovenover ("Søger makker"), er én gang nok.
  if (row.type === 'new_player') return String(row.userId) !== me && !shownPlayerIds.has(String(row.userId));
  // Kendes vinderne ikke, ville der kun stå, hvem der tabte.
  if (row.type === 'match_group') return row.winner === 'draw' || row.players.some((p) => p.win);
  if (row.type === 'elo') return row.result === 'win';
  if (row.type !== 'open_match') return true;
  return String(row.creatorId) !== me
    && !isPastSlot(row.date, row.time)
    && (row.playerCount || 0) < 4
    && !(row.players || []).some((p) => String(p.userId) === me)
    && !shownMatchIds.has(String(row.matchId));
}

function isFresh(row, now) {
  // Kan man stadig melde sig til, er den aktuel, også når den er oprettet for længe siden.
  if (row.type === 'open_match' || row.type === 'americano_registration') return true;
  if (row.type === 'league_new' && row.status === 'registration') return true;
  const days = daysSince(row.created_at, now);
  return days != null && days <= NYT_MAX_DAYS;
}

const newestFirst = (a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0);

/** Alt nyt fra banerne, og fyldt op til seks med de nyeste spillere og derefter ældre ting. */
export function pickNyt(rows, { now = Date.now(), area, ...opts } = {}) {
  const mine = canonicalAppRegion(area);
  const isNear = (r) => Boolean(mine) && [r.area, ...(r.players || []).map((p) => p.area)].some((a) => canonicalAppRegion(a) === mine);
  // Det nye fra ens egen region, så det nye fra resten af landet og til sidst det ældre.
  const group = (r) => (!isFresh(r, now) ? 2 : isNear(r) ? 0 : 1);
  const inOrder = (a, b) => group(a) - group(b) || newestFirst(a, b);
  const all = rows.filter((r) => isRelevant(r, opts)).sort(inOrder);
  const fresh = all.filter((r) => isFresh(r, now));
  const court = fresh.filter((r) => r.type !== 'new_player');
  const fill = [...fresh.filter((r) => r.type === 'new_player'), ...all.filter((r) => !isFresh(r, now))];
  return [...court, ...fill.slice(0, Math.max(0, NYT_MIN - court.length))].sort(inOrder);
}

/** Linjen må kun knække efter prikkerne, så "Niveau 3,2–3,5" og "for 3 dage siden" bliver hele. */
const whole = (part) => (part.length <= 24 ? part.replace(/ /g, '\u00a0') : part);
const join = (...parts) => parts.filter(Boolean).map(whole).join('\u00a0· ');
const pair = (players) => players.map((p) => firstNameOrDeleted(p.name, 'Spiller')).join(' og ');
const formatName = (format) => (String(format || '').toLowerCase() === 'mexicano' ? 'Mexicano' : 'Americano');
const eloChange = (n) => (n == null || !Number.isFinite(Number(n)) || Number(n) === 0 ? '' : `${Number(n) > 0 ? '+' : ''}${Number(n)} ELO`);
/** "Mexicano", men kun når navnet ikke allerede siger det. */
const formatUnlessNamed = (format, name) => (String(name || '').toLowerCase().includes(formatName(format).toLowerCase()) ? '' : formatName(format));

/**
 * Én linje i "Nyt på PadelMakker": navnet med fed, resten af sætningen og en linje under.
 * @returns {{ who: string, text: string, sub: string, faces: { name: string, avatar?: string | null }[],
 *   icon: 'pokal' | 'kalender' | null, target: { kind: 'match' | 'americano' | 'liga' | 'player', id: string } | null }}
 */
export function nytLine(row, now = Date.now()) {
  const when = nytWhen(row.created_at, now);
  const line = { who: '', text: '', sub: when, faces: [], icon: null, target: null };
  const player = (id) => (id ? { kind: 'player', id: String(id) } : null);

  switch (row.type) {
    case 'open_match':
      return {
        ...line,
        who: row.creatorName,
        text: `mangler ${countLabel(Math.max(1, 4 - (row.playerCount || 0)), 'spiller', 'spillere')}`,
        sub: join(dayAndTimeDa(row.date, row.time), row.place, formatMatchLevelRangeLabel(row.eloMin, row.eloMax)),
        faces: [{ name: row.creatorName, avatar: row.creatorAvatar }],
        target: { kind: 'match', id: String(row.matchId) },
      };
    case 'match_group': {
      if (row.winner === 'draw') {
        const [one, two] = [1, 2].map((team) => row.players.filter((p) => p.team === team));
        return {
          ...line,
          who: pair(one.length ? one : two),
          text: one.length && two.length ? `spillede uafgjort mod ${pair(two)}` : 'spillede uafgjort',
          sub: join(row.score !== '—' && row.score, row.court !== 'Bane' && row.court, when),
          faces: (one.length ? one : two).slice(0, 2),
          target: { kind: 'match', id: String(row.match_id) },
        };
      }
      const winners = row.players.filter((p) => p.win);
      const losers = row.players.filter((p) => !p.win);
      return {
        ...line,
        who: pair(winners),
        text: losers.length ? `slog ${pair(losers)}` : 'vandt',
        sub: join(row.score !== '—' && row.score, row.court !== 'Bane' && row.court, when),
        faces: winners.slice(0, 2),
        target: { kind: 'match', id: String(row.match_id) },
      };
    }
    case 'americano_winner':
      return {
        ...line,
        who: row.name,
        text: `${row.shared ? 'delte sejren i' : 'vandt'} ${row.tournamentName || `en ${formatName(row.format)}`}`,
        sub: join(formatUnlessNamed(row.format, row.tournamentName || formatName(row.format)), eloChange(row.winnerEloChange), when),
        icon: 'pokal',
        target: { kind: 'americano', id: String(row.tournamentId) },
      };
    case 'americano_registration':
      return {
        ...line,
        who: row.name || formatName(row.format),
        text: 'er åben for tilmelding',
        sub: join(
          formatUnlessNamed(row.format, row.name || formatName(row.format)),
          dayAndTimeDa(row.date, row.time),
          row.location,
          Number(row.slots) > 0 && `${row.participants} af ${row.slots} er med`,
        ),
        icon: 'kalender',
        target: { kind: 'americano', id: String(row.tournamentId) },
      };
    case 'liga_completed': {
      const c = row.champion;
      return {
        ...line,
        who: c.name,
        text: `vandt ${row.leagueName || 'ligaen'}`,
        sub: join('Liga', when),
        faces: [{ name: c.player1_name, avatar: c.player1_avatar }, { name: c.player2_name, avatar: c.player2_avatar }].filter((p) => p.name),
        icon: 'pokal',
        target: { kind: 'liga', id: String(row.leagueId) },
      };
    }
    case 'league_new':
      return {
        ...line,
        who: row.leagueName,
        text: row.status === 'registration' ? 'er åben for tilmelding' : 'er i gang',
        sub: join('Liga', row.teamCount > 0 && `${row.teamCount} hold`),
        icon: row.status === 'registration' ? 'kalender' : 'pokal',
        target: { kind: 'liga', id: String(row.leagueId) },
      };
    case 'new_player':
      return {
        ...line,
        who: row.name,
        text: 'er ny spiller',
        sub: join(row.level != null && row.level !== '' && `Niveau ${formatPlaytomicLevel(row.level)}`, row.city || (row.area && regionDisplayLabel(row.area)), when),
        faces: [{ name: row.name, avatar: row.avatar }],
        target: player(row.userId),
      };
    case 'elo_milestone':
      return {
        ...line,
        who: row.name,
        text: `nåede ${row.milestone} ELO`,
        faces: [{ name: row.name, avatar: row.avatar }],
        target: player(row.userId),
      };
    default: {
      const name = row.profiles?.full_name || row.profiles?.name || 'En spiller';
      return {
        ...line,
        who: name,
        text: 'vandt en kamp',
        sub: join(eloChange(row.change), when),
        faces: [{ name, avatar: row.profiles?.avatar }],
        target: player(row.user_id),
      };
    }
  }
}
