/**
 * "Tilmeld dit hold" i H-stil (prototypen "H · Tilmeld dit hold", ejeren 17. nov. 2026).
 *
 * Fuld skærm: holdkort øverst, forslag til makker (dem du har spillet flest kampe
 * med), søgning efter en anden, holdnavn og en lime knap i bunden. Makkeren får en
 * besked og skal sige ja, før holdet er tilmeldt (samme flow som før).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search } from 'lucide-react';
import { AvatarCircle } from '../components/AvatarCircle';
import { BackButton } from '../components/BackButton';
import { SkeletonRows } from '../components/ScreenSkeleton';
import { useCloseOnBack } from '../lib/useCloseOnBack';
import { useDialogFocus } from '../lib/useDialogFocus';
import { useNearbyPlayers } from '../lib/useNearbyPlayers';
import { DateTime } from 'luxon';
import { supabase } from '../lib/supabase';
import { findPlayers } from '../lib/americanoPlayers.js';
import { fetchProfilesByIdMap } from '../lib/profileQueries';
import { leaguePartnerBusy, partnerLine } from '../lib/ligaTilmeld.js';
import { formatPlaytomicLevel } from '../lib/padelLevelUtils';
import '../styles/liga-h.css';

const fullName = (p) => String(p?.full_name || p?.name || 'Spiller').trim();
const firstName = (p) => String(p?.full_name || p?.name || '').trim().split(/\s+/)[0] || '';

function fmtStart(value) {
  if (!value) return '';
  const d = DateTime.fromISO(String(value).slice(0, 10), { locale: 'da' });
  return d.isValid ? d.toFormat('d. LLL') : '';
}

function levelNum(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Dem, man har spillet flest 2v2-kampe med. Uden dem kan man stadig søge. */
function useSuggested(userId) {
  const [state, setState] = useState({ loading: true, players: [] });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let players = [];
      try {
        const { data: mine } = await supabase.from('match_players').select('match_id').eq('user_id', userId);
        const matchIds = [...new Set((mine || []).map((r) => r.match_id).filter(Boolean))];
        const { data: co } = matchIds.length
          ? await supabase.from('match_players').select('user_id').in('match_id', matchIds).neq('user_id', userId)
          : { data: [] };
        const counts = {};
        (co || []).forEach((r) => { if (r.user_id) counts[r.user_id] = (counts[r.user_id] || 0) + 1; });
        const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => id);
        const byId = await fetchProfilesByIdMap(top);
        players = top.map((id) => ({ ...byId[id], id, gamesTogether: counts[id] })).filter((p) => (p.full_name || p.name) && !p.is_banned);
      } catch (e) {
        console.warn('Tilmeld hold, forslag:', e?.message || e);
      }
      if (!cancelled) setState({ loading: false, players });
    })();
    return () => { cancelled = true; };
  }, [userId]);
  return state;
}

function PartnerOption({ p, selected, busyText, onSelect }) {
  const name = fullName(p);
  return (
    <button type="button" role="radio" aria-checked={selected} disabled={Boolean(busyText)} className="pm-lt-opt" onClick={() => onSelect(p)}>
      <AvatarCircle avatar={p.avatar} name={name} size={40} emojiSize="18px" />
      <span className="pm-lt-opt-text">
        <b>{name}</b>
        <small>{busyText || partnerLine(p)}</small>
      </span>
      {busyText ? null : <span className="pm-lt-opt-radio" aria-hidden>{selected ? <Check size={15} strokeWidth={3} /> : null}</span>}
    </button>
  );
}

/**
 * @param {{
 *   league: any, user: any, teams?: any[],
 *   teamName: string, setTeamName: (v: string) => void,
 *   selectedPartner: any, setSelectedPartner: (p: any) => void,
 *   busy: boolean, onSubmit: () => void, onCancel: () => void,
 * }} props `teams`: holdene, der allerede er i ligaen, så man ikke vælger en, der er optaget.
 */
export function LigaTilmeldScreen({ league, user, teams = [], teamName, setTeamName, selectedPartner, setSelectedPartner, busy, onSubmit, onCancel }) {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const screenRef = useRef(null);
  const nameTouched = useRef(Boolean(teamName));
  const { players: known, loading: loadingKnown, failed } = useNearbyPlayers(user.id);
  const { players: suggested, loading: loadingSuggested } = useSuggested(user.id);
  const gamesById = useMemo(() => Object.fromEntries(suggested.map((s) => [s.id, s.gamesTogether])), [suggested]);

  const partnerFirst = firstName(selectedPartner);
  const autoName = selectedPartner ? `${firstName(user) || 'Mig'} & ${partnerFirst}` : '';

  // Holdnavnet foreslås ud fra navnene, indtil man selv skriver noget.
  useEffect(() => {
    if (!nameTouched.current) setTeamName(autoName);
  }, [autoName, setTeamName]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  const close = busy ? undefined : onCancel;
  useDialogFocus(true, screenRef, close);
  useCloseOnBack(true, close, 'page');

  const myLvl = levelNum(user.level);
  const pLvl = levelNum(selectedPartner?.level);
  const avg = myLvl && pLvl ? (myLvl + pLvl) / 2 : null;
  const teamInfo = selectedPartner
    ? (avg ? `Niveau ${formatPlaytomicLevel(Math.round(avg * 100) / 100)} i snit` : `Dig og ${partnerFirst}`)
    : 'Vælg din makker';

  const canSearch = searchOpen || (!loadingSuggested && suggested.length === 0);
  const searching = canSearch && query.trim().length >= 2;
  const found = searching ? findPlayers(known, query, new Set([String(user.id)]), 25) : [];
  const base = searching ? found : suggested;
  // Den valgte bliver stående øverst, også når man søger videre.
  const shown = selectedPartner && !base.some((p) => p.id === selectedPartner.id) ? [selectedPartner, ...base] : base;
  const waiting = searching ? loadingKnown : loadingSuggested;
  const start = fmtStart(league.start_date);
  const canSend = Boolean(selectedPartner) && teamName.trim().length > 0 && !busy;

  return createPortal(
    <div ref={screenRef} className="pm-lt" role="dialog" aria-modal="true" aria-labelledby="pm-lt-title">
      <header className="pm-lt-head">
        <BackButton onBack={onCancel} className="pm-lt-back" />
        <div>
          <h1 id="pm-lt-title">Tilmeld dit hold</h1>
          <span>{league.name}{start ? ` · starter ${start}` : ''}</span>
        </div>
      </header>

      <main className="pm-lt-body">
        <section className="pm-lt-team" aria-label="Jeres hold">
          <div className="pm-lt-team-avs" aria-hidden>
            <AvatarCircle avatar={user.avatar} name={fullName(user)} size={56} emojiSize="24px" />
            {selectedPartner
              ? <AvatarCircle avatar={selectedPartner.avatar} name={fullName(selectedPartner)} size={56} emojiSize="24px" />
              : <span className="is-empty">?</span>}
          </div>
          <div className="pm-lt-team-text">
            <span className="pm-lt-team-name">{teamName.trim() || 'Dit hold'}</span>
            <span className="pm-lt-team-info">{teamInfo}</span>
          </div>
        </section>

        <section className="pm-lt-section" aria-labelledby="pm-lt-partner-title">
          <div className="pm-lt-section-head">
            <h2 id="pm-lt-partner-title">Hvem er din makker?</h2>
            {canSearch || loadingSuggested ? null : (
              <button type="button" className="pm-lt-link" onClick={() => setSearchOpen(true)}>Søg efter en anden</button>
            )}
          </div>
          {canSearch ? (
            <label className="pm-lt-search">
              <Search size={18} aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Søg på navn"
                aria-label="Søg efter makker på navn"
                autoComplete="off"
                autoFocus={searchOpen}
                enterKeyHint="search"
              />
            </label>
          ) : null}
          {waiting ? <SkeletonRows label="Henter spillere" rows={3} low onCard /> : null}
          {!waiting && shown.length > 0 ? (
            <div role="radiogroup" aria-labelledby="pm-lt-partner-title" className="pm-lt-opts">
              {shown.map((p) => (
                <PartnerOption
                  key={p.id}
                  p={{ ...p, gamesTogether: p.gamesTogether ?? gamesById[p.id] }}
                  selected={selectedPartner?.id === p.id}
                  busyText={leaguePartnerBusy(teams, p.id)}
                  onSelect={setSelectedPartner}
                />
              ))}
            </div>
          ) : null}
          {!waiting && searching && found.length === 0 ? (
            <p className="pm-lt-hint" role="status">{failed ? 'Vi kunne ikke hente spillerne. Tjek din forbindelse, og prøv igen.' : 'Ingen hedder det. Prøv et andet navn.'}</p>
          ) : null}
        </section>

        <section className="pm-lt-section">
          <label htmlFor="pm-lt-name" className="pm-lt-label">Holdnavn</label>
          <input
            id="pm-lt-name"
            className="pm-lt-input"
            type="text"
            value={teamName}
            maxLength={40}
            onChange={(e) => { nameTouched.current = true; setTeamName(e.target.value); }}
            placeholder={autoName || 'Fx Mads & Sofie'}
            autoComplete="off"
            enterKeyHint="done"
          />
        </section>
      </main>

      <footer className="pm-lt-foot">
        <p>{partnerFirst || 'Din makker'} får en besked og skal sige ja, før holdet er tilmeldt.</p>
        <button type="button" className="pm-lt-cta" onClick={() => { if (canSend) onSubmit(); }} aria-disabled={!canSend}>
          {busy ? 'Sender…' : partnerFirst ? `Send til ${partnerFirst} og tilmeld` : 'Vælg en makker'}
        </button>
      </footer>
    </div>,
    document.body,
  );
}
