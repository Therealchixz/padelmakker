/**
 * "Mine kampe" for alle formater (ejeren 16. dec. 2026): ud over dine 2v2-kampe viser
 * Mine kampe også dine Americano/Mexicano-turneringer og dine ligakampe, ligesom
 * "Dine kommende" på Hjem. Her omsættes turneringerne og ligakampene til kort og rækker
 * (rene funktioner); hentningen står i mineKampeOtherFormats.js.
 */
import { DateTime } from 'luxon';
import { leagueScoreText } from './ligaStandings.js';

/** "YYYY-MM-DD" for i dag i lokal tid. */
export function localTodayYmd(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * "i dag", "i morgen", "fredag", "på fredag" (withPrep), "i fredags" eller "20. dec.".
 * Samme ord som 2v2-kortene i Mine kampe.
 */
export function mineDayWord(ymd, withPrep, todayYmd = localTodayYmd()) {
  const d = String(ymd || '').slice(0, 10);
  const dt = DateTime.fromISO(d);
  if (!d || !dt.isValid) return '';
  const diff = Math.round(dt.diff(DateTime.fromISO(todayYmd), 'days').days);
  if (diff === 0) return 'i dag';
  if (diff === 1) return 'i morgen';
  if (diff === -1) return 'i går';
  if (diff < 0 && diff > -7) return `i ${dt.setLocale('da').toFormat('cccc')}s`;
  if (diff > 1 && diff < 7) return withPrep ? `på ${dt.setLocale('da').toFormat('cccc')}` : dt.setLocale('da').toFormat('cccc');
  return dt.setLocale('da').toFormat('d. LLL');
}

/** "I dag", "I morgen", "Om 3 dage" eller "". */
export function mineInLabel(ymd, todayYmd = localTodayYmd()) {
  const dt = DateTime.fromISO(String(ymd || '').slice(0, 10));
  if (!dt.isValid) return '';
  const diff = Math.round(dt.diff(DateTime.fromISO(todayYmd), 'days').days);
  if (diff === 0) return 'I dag';
  if (diff === 1) return 'I morgen';
  if (diff > 1) return `Om ${diff} dage`;
  return '';
}

const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

function shortDate(ymd) {
  const dt = DateTime.fromISO(String(ymd || '').slice(0, 10));
  return dt.isValid ? dt.setLocale('da').toFormat('d. LLL') : '';
}

/**
 * Omsætter rå rækker til kort og rækker til Mine kampe. Ren funktion (ingen hentning),
 * så den kan testes.
 *
 * @param {{ tournaments?: any[], teams?: any[], leagueMatches?: any[], teamNames?: Record<string,string> }} raw
 * @returns {{ upcoming: any[], played: any[] }}
 */
export function buildMineOtherItems({ tournaments = [], teams = [], leagueMatches = [], teamNames = {} } = {}, todayYmd = localTodayYmd()) {
  const upcoming = [];
  const played = [];

  for (const t of tournaments) {
    if (!t?.id) continue;
    const tag = String(t.format || '').toLowerCase() === 'mexicano' ? 'Mexicano' : 'Americano';
    const date = String(t.tournament_date || '').slice(0, 10);
    const time = String(t.time_slot || '').slice(0, 5);
    if (t.status === 'completed') {
      played.push({
        key: `am-${t.id}`,
        kind: 'americano',
        id: t.id,
        result: 'none',
        score: t.name || tag,
        meta: [tag, shortDate(date)].filter(Boolean).join(' · '),
        sortKey: String(t.completed_at || date || ''),
      });
      continue;
    }
    // Kommende: under tilmelding og ikke forbi, eller i gang lige nu.
    if (t.status !== 'playing' && date && date < todayYmd) continue;
    upcoming.push({
      key: `am-${t.id}`,
      kind: 'americano',
      id: t.id,
      tag,
      date,
      time,
      inLabel: mineInLabel(date, todayYmd),
      whenLabel: [cap(mineDayWord(date, false, todayYmd)), time ? `kl. ${time}` : null].filter(Boolean).join(' '),
      title: t.name || tag,
      subtitle: '',
      status: t.status === 'playing' ? 'I gang' : t.asked ? 'Er du med?' : 'Tilmeldt',
      sortKey: `${date} ${time}`,
    });
  }

  const myTeamByLeague = new Map();
  for (const team of teams) {
    if (!team?.id || !team.leagues) continue;
    myTeamByLeague.set(String(team.league_id), team);
  }
  const myTeamIds = new Set([...myTeamByLeague.values()].map((t) => String(t.id)));
  const leaguesWithPending = new Set();

  for (const lm of leagueMatches) {
    const t1 = String(lm.team1_id || '');
    const t2 = String(lm.team2_id || '');
    const mine = myTeamIds.has(t1) ? t1 : myTeamIds.has(t2) ? t2 : null;
    // At sidde over er ikke en kamp.
    if (!mine || !lm.team2_id) continue;
    const team = myTeamByLeague.get(String(lm.league_id));
    const league = team?.leagues;
    const oppId = mine === t1 ? t2 : t1;
    const opp = oppId ? teamNames[oppId] : null;
    const leagueName = league?.name || 'Liga';
    const round = lm.round_number ?? '?';
    if (lm.status === 'pending') {
      // I "alle mod alle" ligger alle runder klar fra start. Kun den runde, I er i, kan spilles nu.
      if (league?.status === 'completed' || Number(lm.round_number) > (Number(league?.current_round) || Infinity)) continue;
      leaguesWithPending.add(String(lm.league_id));
      upcoming.push({
        key: `lm-${lm.id}`,
        kind: 'liga',
        id: lm.league_id,
        tag: 'Liga',
        inLabel: '',
        whenLabel: `Runde ${round}`,
        title: leagueName,
        subtitle: opp ? `Mod ${opp}` : '',
        // I ligaen aftaler holdene selv tid og bane.
        status: 'I aftaler tiden',
        // Uden dato står ligakampene efter kampene med dato.
        sortKey: `9999-${String(round).padStart(3, '0')}`,
      });
    } else if (lm.status === 'reported') {
      const result = lm.winner_id ? (String(lm.winner_id) === mine ? 'win' : 'loss') : 'none';
      played.push({
        key: `lm-${lm.id}`,
        kind: 'liga',
        id: lm.league_id,
        result,
        score: lm.score_text ? leagueScoreText(lm.score_text, result === 'win') : 'Ikke spillet',
        meta: ['Liga', leagueName, opp ? `mod ${opp}` : null].filter(Boolean).join(' · '),
        sortKey: String(lm.created_at || ''),
      });
    }
  }

  // Ligaer, hvor du har et hold, men ingen kamp venter endnu (fx under tilmelding).
  for (const team of myTeamByLeague.values()) {
    const league = team.leagues;
    if (!league || league.status === 'completed' || leaguesWithPending.has(String(team.league_id))) continue;
    upcoming.push({
      key: `lg-${team.league_id}`,
      kind: 'liga',
      id: team.league_id,
      tag: 'Liga',
      inLabel: '',
      whenLabel: league.status === 'registration' ? 'Tilmelding' : 'I gang',
      title: league.name || 'Liga',
      subtitle: team.name ? `Dit hold: ${team.name}` : '',
      status: 'Tilmeldt',
      sortKey: '9999-999',
    });
  }

  return { upcoming, played };
}
