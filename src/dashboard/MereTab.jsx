import { useEffect, useMemo, useState } from 'react';
import { useScreenState } from '../lib/screenCache';
import { KeepRoom } from '../components/KeepRoom';
import { Link } from 'react-router-dom';
import {
  ChevronRight, Moon, Compass,
  Bell, Bug, LifeBuoy, Info, Shield, BookOpen, Smartphone, CircleHelp,
  Gift, ShieldCheck, LogOut, UserPlus,
} from 'lucide-react';
import { ScreenHeader } from '../components/ScreenHeader';
import { AvatarCircle } from '../components/AvatarCircle';
import { knownAboutTags } from '../lib/aboutTags';
import { useAuth } from '../lib/AuthContext';
import { AboutWindow } from '../components/AboutWindow';
import { PlayerProfileModal } from './PlayerProfileModal';
import { formatPlaytomicLevel } from '../lib/padelLevelUtils';
import { EloGraph } from '../components/EloGraph';
import { supabase } from '../lib/supabase';
import { statsFromEloHistoryRows, useProfileEloBundle, winStreaksFromEloHistory, usePartnerOpponentStats } from '../lib/eloHistoryUtils';
import { fetchGrowthCampaignPublic } from '../lib/growthCampaign';
import { fetchMyRank } from '../lib/myRanking';
import { myRankRegion, rankLabel } from '../lib/rankingPages';
import { isInStandalone } from '../lib/iosInstallPrompt';
import { shareInviteFriendToApp, shareResultToastMessage } from '../lib/shareUtils';
import '../styles/mere.css';

/** En linje i en gruppe. `value` vises til hoejre (fx "Til"/"Fra"). */
function MereRow({ icon, label, value, onClick, to, pressed, danger = false }) {
  const content = (
    <>
      <span className="pm-mere-row-main">
        <span className="pm-mere-row-icon" aria-hidden>{icon}</span>
        {label}
      </span>
      <span className="pm-mere-row-end">
        {value ? <span className="pm-mere-row-value">{value}</span> : null}
        {pressed === undefined ? <ChevronRight size={16} aria-hidden /> : null}
      </span>
    </>
  );
  const cls = 'pm-mere-row' + (danger ? ' pm-mere-row--danger' : '');
  if (to) return <li><Link className={cls} to={to}>{content}</Link></li>;
  return (
    <li>
      <button type="button" className={cls} onClick={onClick} aria-pressed={pressed}>
        {content}
      </button>
    </li>
  );
}

/** En linje i det hvide kort under tallene: Rangliste, statistik og "Om dig". */
function MoreRow({ label, value = '', ...button }) {
  return (
    <li>
      <button type="button" {...button}>
        <span>{label}</span>
        {value ? <b>{value}</b> : null}
        <ChevronRight size={18} aria-hidden />
      </button>
    </li>
  );
}

function MereGroup({ title, children }) {
  const id = `pm-mere-${title.toLowerCase().replace(/[^a-zæøå]+/g, '-')}`;
  return (
    <section className="pm-mere-group" aria-labelledby={id}>
      <h2 id={id} className="pm-mere-group-title">{title}</h2>
      <ul className="pm-mere-list">{children}</ul>
    </section>
  );
}

/**
 * "Mere" (redesign v4): profil, genveje og indstillinger, der ikke har plads i bundmenuen.
 * Erstatter den gamle Mere-skuffe paa mobil og fanerne Baner, Rangliste og Beskeder paa computer.
 */
export function MereTab({
  user,
  displayName,
  email,
  isAdmin = false,
  adminAttentionCount = 0,
  dark,
  onToggleDark,
  setTab,
  onStartTour,
  onOpenFeedback,
  onOpenAdmin,
  onLogout,
  showToast,
}) {
  const hasLevel = user?.level != null && user.level !== '';

  // Samme tal som paa "Min statistik": hentes fra ELO-historikken, saa graf og tal passer sammen.
  const eloSyncKey = `${user?.elo_rating}|${user?.games_played}|${user?.games_won}`;
  const { bundleLoading, profileFresh, ratedRows } = useProfileEloBundle(user?.id, eloSyncKey);
  const pStats = profileFresh || user || {};
  const histStats = useMemo(() => statsFromEloHistoryRows(ratedRows, profileFresh), [ratedRows, profileFresh]);
  const elo = histStats?.elo ?? Math.round(Number(pStats.elo_rating) || 1000);
  const games = histStats?.games ?? (Number(pStats.games_played) || 0);
  const wins = histStats?.wins ?? (Number(pStats.games_won) || 0);
  const winPct = games > 0 ? Math.round((wins / games) * 100) : null;
  const showElo = games > 0 || !hasLevel;
  const { currentStreak } = useMemo(() => winStreaksFromEloHistory(ratedRows), [ratedRows]);
  // ELO-aendring i denne kalendermaaned (kun rigtige kampe fra historikken).
  const monthDelta = useMemo(() => {
    const now = new Date();
    const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    let sum = 0;
    let any = false;
    for (const r of ratedRows || []) {
      if (!String(r.date || '').startsWith(key)) continue;
      const ch = r.change != null && Number.isFinite(Number(r.change))
        ? Number(r.change)
        : Math.round(Number(r.new_rating || 0) - Number(r.old_rating || 0));
      sum += ch;
      any = true;
    }
    return any ? Math.round(sum) : null;
  }, [ratedRows]);

  // Pladsen på ranglisten. Den fra sidst bliver stående, til den nye er talt.
  const rankRegion = myRankRegion(user?.area);
  const [myRank, setMyRank] = useScreenState(`mere-plads:${user?.id || ''}:${rankRegion}`, 0);
  useEffect(() => {
    if (!user?.id || bundleLoading) return undefined;
    if (games === 0) {
      setMyRank(0);
      return undefined;
    }
    let cancelled = false;
    fetchMyRank({ score: elo, region: rankRegion })
      .then((rank) => { if (!cancelled) setMyRank(rank); })
      .catch((e) => console.warn('profil: plads på ranglisten', e?.message || e));
    return () => { cancelled = true; };
  }, [user?.id, bundleLoading, games, elo, rankRegion, setMyRank]);

  // "Dine baner": hvor de spillede kampe laa (banens navn paa kampen).
  const matchIdsKey = useMemo(
    () => [...new Set((ratedRows || []).map((r) => r.match_id).filter(Boolean))].sort().join(','),
    [ratedRows],
  );
  const [venues, setVenueCounts] = useScreenState(`mere-baner:${user?.id || ''}`, null);
  const venueCounts = venues || [];
  useEffect(() => {
    if (bundleLoading) return undefined;
    if (!matchIdsKey) {
      setVenueCounts([]);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from('matches')
          .select('id, court_name')
          .in('id', matchIdsKey.split(',').slice(0, 300));
        if (cancelled) return;
        if (error) throw error;
        const counts = new Map();
        for (const m of data || []) {
          const name = String(m.court_name || '').trim();
          if (!name || /ikke valgt/i.test(name)) continue;
          counts.set(name, (counts.get(name) || 0) + 1);
        }
        setVenueCounts([...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, count]) => ({ name, count })));
      } catch {
        /* Baner er pynt paa profilen; uden dem vises resten stadig. */
        if (!cancelled) setVenueCounts((prev) => prev || []);
      }
    })();
    return () => { cancelled = true; };
  }, [matchIdsKey, bundleLoading, setVenueCounts]);
  const maxVenue = venueCounts[0]?.count || 1;

  // "Første 200: regler" vises kun, mens kampagnen kører (indtil lodtrækningen er sket).
  const [campaignRunning, setCampaignRunning] = useState(false);
  const { updateProfile } = useAuth();
  const [aboutOpen, setAboutOpen] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void fetchGrowthCampaignPublic().then((c) => {
      if (!cancelled) setCampaignRunning(Boolean(c?.found && !c.draw_completed && c.status !== 'drawn'));
    });
    return () => { cancelled = true; };
  }, []);
  // "Installér appen" giver kun mening i browseren, ikke når appen allerede er installeret.
  const appInstalled = useMemo(() => isInStandalone(), []);

  const { partnerOpponentStats } = usePartnerOpponentStats(user?.id, ratedRows);
  const bestPartner = partnerOpponentStats?.partners?.[0] || null;
  const [partnerOpen, setPartnerOpen] = useState(null);
  // Banerne og makkeren kommer på én gang og på en plads, der er holdt fri. Før skubbede de resten
  // af siden ned, mens man var ved at trykke (fejljagten 25. dec. 2026).
  const hasPlayed = (Number(user?.games_played) || 0) > 0;
  const cardsReady = !bundleLoading && venues != null && (!matchIdsKey || partnerOpponentStats != null);
  const whereLine = [user?.city || user?.area || null, user?.court_side ? `spiller ${String(user.court_side).toLowerCase()}` : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="pm-mere">
      <ScreenHeader title="Profil" />

      {/* Computer: to kolonner — dig og dine tal til venstre, genveje og indstillinger til
          højre. På telefonen står det hele i én kolonne som før (ejeren 16. dec. 2026). */}
      <div className="pm-mere-cols">
      <div className="pm-mere-col pm-mere-col--main">
      {/* H-designet: hvem du er, dit ELO med graf, fire tal, dine baner og din bedste makker. */}
      <div className="pm-prof-head">
        <AvatarCircle avatar={user?.avatar} name={user?.full_name || user?.name} size={56} emojiSize="24px" style={{ background: 'var(--pm-accent-bg)', flexShrink: 0 }} />
        <div className="pm-prof-head-text">
          <h2 className="pm-prof-name">{displayName}</h2>
          {whereLine ? <span className="pm-prof-where">{whereLine}</span> : (email ? <span className="pm-prof-where">{email}</span> : null)}
        </div>
        <button type="button" className="pm-prof-edit" onClick={() => setTab('profil', { state: { edit: true } })}>Rediger</button>
      </div>

      {/* Niveau først; ELO, når den første kamp er spillet. Alle starter på 1000, så tallet
          sagde intet om en ny spiller (ejeren 22. dec. 2026). */}
      <section className="pm-prof-elo" aria-label={showElo ? 'Din ELO' : 'Dit niveau'}>
        <div className="pm-prof-elo-top">
          <span className="pm-prof-elo-label">{showElo ? 'ELO' : 'Niveau'}</span>
          <span className="pm-prof-elo-num">{showElo ? elo : formatPlaytomicLevel(user.level)}</span>
        </div>
        <KeepRoom name="graf" ready={!bundleLoading} guess={hasPlayed ? 170 : 74}>
          {ratedRows.length >= 2 ? (
            <EloGraph data={ratedRows} valueLabel="2v2-ELO" emptyText="" dark />
          ) : games < 2 ? (
            <p className="pm-prof-elo-empty">
              {games === 0
                ? 'Når din første kamp er spillet og godkendt, får du også en ELO, som går op og ned med dine resultater.'
                : 'Spil én kamp mere, så kan du følge din ELO på en graf.'}
            </p>
          ) : null}
        </KeepRoom>
        {(hasLevel && showElo) || monthDelta != null ? <div className="pm-prof-elo-facts">
          {hasLevel && showElo ? <span><b>Niveau {formatPlaytomicLevel(user.level)}</b><small>af 7</small></span> : null}
          {monthDelta != null ? (
            <span><b className="pm-prof-lime">{monthDelta > 0 ? `+${monthDelta}` : monthDelta}</b><small>denne måned</small></span>
          ) : null}
        </div> : null}
      </section>

      <div className="pm-prof-tiles">
        <div><b>{games}</b><span>Kampe</span></div>
        <div><b>{wins}</b><span>Sejre</span></div>
        <div><b>{winPct != null ? `${winPct}%` : '–'}</b><span>Vundet</span></div>
        <div><b>{currentStreak || 0}</b><span>I træk nu</span></div>
      </div>
      <ul className="pm-prof-more">
        {/* Listen åbner i den region, pladsen er talt i, så de to siger det samme. */}
        <MoreRow label="Rangliste" value={rankLabel(myRank, rankRegion)} onClick={() => setTab('ranking', rankRegion ? { search: `region=${encodeURIComponent(rankRegion)}` } : {})} />
        <MoreRow label="Al statistik og mærker" onClick={() => setTab('profil')} />
        {/* Kun til dem, der ikke har fortalt noget endnu. De andre retter det under "Rediger". */}
        {!user?.bio && !knownAboutTags(user?.about_tags).length ? (
          <MoreRow label="Fortæl om dig som spiller" onClick={() => setAboutOpen(true)} aria-haspopup="dialog" />
        ) : null}
      </ul>
      {aboutOpen ? (
        <AboutWindow
          tags={user?.about_tags}
          bio={user?.bio}
          save={async (answer) => { await updateProfile(answer); showToast?.('Gemt', 'success'); }}
          onClose={() => setAboutOpen(false)}
        />
      ) : null}

      <KeepRoom name="baner" ready={cardsReady} guess={hasPlayed ? 210 : 0} className="pm-prof-wait">
      {venueCounts.length > 0 ? (
        <section className="pm-prof-card" aria-labelledby="pm-prof-baner">
          <h3 id="pm-prof-baner">Dine baner</h3>
          {venueCounts.map((v) => (
            <div key={v.name} className="pm-prof-bar">
              <span className="pm-prof-bar-name">{v.name}</span>
              <span className="pm-prof-bar-track" aria-hidden><span style={{ width: `${Math.max(8, Math.round((v.count / maxVenue) * 100))}%` }} /></span>
              <span className="pm-prof-bar-count">{v.count} {v.count === 1 ? 'kamp' : 'kampe'}</span>
            </div>
          ))}
        </section>
      ) : null}

      {bestPartner ? (
        <button type="button" className="pm-prof-partner" onClick={() => setPartnerOpen({ id: bestPartner.userId, name: bestPartner.name, avatar: bestPartner.emoji })}>
          <span className="pm-prof-partner-text">
            <small>Din bedste makker</small>
            <b>{bestPartner.name} · {bestPartner.asPartner.wins} {bestPartner.asPartner.wins === 1 ? 'sejr' : 'sejre'} sammen</b>
          </span>
          <ChevronRight size={18} aria-hidden />
        </button>
      ) : null}
      </KeepRoom>

      </div>

      <div className="pm-mere-col pm-mere-col--side">
      {/* Ingen genveje her længere (ejeren 16. dec. 2026): Rangliste står over "Al statistik og
          mærker", Baner ligger på Kampe, og Events var den offentlige side, som Americano under Kampe
          allerede dækker. */}
      <MereGroup title="App">
        <MereRow icon={<Moon size={18} />} label="Mørk tilstand" value={dark ? 'Til' : 'Fra'} pressed={dark} onClick={onToggleDark} />
        <MereRow icon={<Compass size={18} />} label="Start guide" onClick={onStartTour} />
      </MereGroup>

      {/* "Rediger profil" er knappen "Rediger" øverst. Notifikationerne selv er klokken i
          toplinjen; her åbner indstillingerne direkte. */}
      <MereGroup title="Konto">
        <MereRow icon={<Bell size={18} />} label="Indstillinger for notifikationer" onClick={() => setTab('notifikationer/indstillinger')} />
      </MereGroup>

      <MereGroup title="PadelMakker">
        {/* Del et link til appen (beskeder, Messenger, sms …), så makkere kan oprette en profil. */}
        <MereRow
          icon={<UserPlus size={18} />}
          label="Invitér makkere"
          onClick={async () => {
            const msg = shareResultToastMessage(await shareInviteFriendToApp());
            if (msg) showToast?.(msg);
          }}
        />
        <MereRow icon={<BookOpen size={18} />} label="Sådan virker ELO" to="/elo" />
        {campaignRunning ? <MereRow icon={<Gift size={18} />} label="Første 200: regler" to="/kampagne/forste-200" /> : null}
        {appInstalled ? null : <MereRow icon={<Smartphone size={18} />} label="Installér appen" to="/app" />}
        <MereRow icon={<CircleHelp size={18} />} label="FAQ" to="/faq" />
      </MereGroup>

      <MereGroup title="Hjælp">
        <MereRow icon={<LifeBuoy size={18} />} label="Hjælp og kontakt" to="/hjaelp" />
        <MereRow icon={<Bug size={18} />} label="Rapportér fejl" onClick={onOpenFeedback} />
        <MereRow icon={<Info size={18} />} label="Om PadelMakker" to="/om" />
        <MereRow icon={<Shield size={18} />} label="Privatliv, vilkår og cookies" to="/privatlivspolitik" />
      </MereGroup>

      {isAdmin ? (
        <MereGroup title="Admin">
          <MereRow
            icon={<ShieldCheck size={18} />}
            label="Admin"
            value={adminAttentionCount > 0 ? `${adminAttentionCount} opgave${adminAttentionCount === 1 ? '' : 'r'}` : null}
            onClick={onOpenAdmin}
          />
        </MereGroup>
      ) : null}

      <button type="button" className="pm-mere-logout" onClick={onLogout}>
        <LogOut size={18} aria-hidden />
        Log ud
      </button>
      </div>
      </div>
      {partnerOpen ? <PlayerProfileModal player={partnerOpen} onClose={() => setPartnerOpen(null)} showToast={showToast} /> : null}
    </div>
  );
}
