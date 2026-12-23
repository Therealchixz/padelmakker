import { useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { AvatarCircle } from './AvatarCircle';
import { KampeCard, seatsLabel } from './kampe/KampeCard';
import { KampeDayList } from './kampe/KampeListParts';
import { Kalender } from './opret/OpretDele';
import { addDays } from '../lib/opretTid';
import {
  dayChoices, defaultChoice, foundTitle, nothingFoundIntro, pickedDay, playersOnMyLevel, startFor,
} from '../lib/foersteKamp';
import { dayHeading } from '../lib/kampeDayGroups';
import { findMatchesForMe } from '../lib/matchCreate';
import { fmtClock } from '../lib/matchDisplayUtils';
import { playerFirstName } from '../lib/matchPlayerCourtSide';
import { priceText } from '../lib/opretPris';
import { eloRangeToLevelRange, levelRangeText } from '../lib/padelLevelUtils';
import { parseMatchLevelRange } from '../lib/matchLevelRange';
import { useCloseOnBack } from '../lib/useCloseOnBack';
import { useNearbyPlayers } from '../lib/useNearbyPlayers';
import { venueDistanceLabel } from '../lib/venueCoords';
import '../styles/opret-kvittering.css';
import '../styles/opret-trin.css';

/**
 * Velkommen, første gang man er inde (forslag A, ejeren 23. dec. 2026): ét spørgsmål, "Hvornår vil
 * du spille din første kamp?", i stedet for tre lige store valg. Er der en kamp, der passer, vises
 * den. Ellers åbner "Opret kamp" med dagen valgt.
 *
 * @param {{
 *   user: object,
 *   name: string,
 *   onOpenMatch: (matchId: string) => void,
 *   onCreateMatch: (state: { filledIn: object, intro?: object }) => void,
 *   onGoToApp: () => void,
 * }} props
 */
export function WelcomeScreen({ user, name, onOpenMatch, onCreateMatch, onGoToApp }) {
  const [choices] = useState(() => dayChoices());
  const [chosenId, setChosenId] = useState(() => defaultChoice(choices).id);
  // Kalenderen starter på den første dag efter dem, der står på listen.
  const [otherDay, setOtherDay] = useState(() => addDays(choices[choices.length - 1].dates.at(-1), 1));
  const [state, setState] = useState(/** @type {'ready' | 'searching' | 'failed'} */ ('ready'));
  const [found, setFound] = useState(null);
  const { players } = useNearbyPlayers(user.id);
  const near = useMemo(() => playersOnMyLevel(user, players), [user, players]);
  const calendar = useRef(null);
  const heading = useRef(null);

  const other = pickedDay(otherDay);
  const choice = choices.find((c) => c.id === chosenId) || other;
  const firstName = String(name || '').trim().split(/\s+/)[0] || 'spiller';

  const choose = (id) => {
    setChosenId(id);
    setState('ready');
  };

  useEffect(() => {
    if (chosenId === 'other') calendar.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [chosenId]);

  // Overskriften er ny: vis den fra toppen, og lad skærmlæseren sige den.
  useEffect(() => {
    heading.current?.closest('.pm-velkommen')?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [found]);

  useCloseOnBack(Boolean(found), () => setFound(null), 'page');

  const search = async () => {
    if (state === 'searching') return;
    setState('searching');
    try {
      const result = await findMatchesForMe(user, choice.dates);
      setState('ready');
      if (result.matches.length > 0) setFound({ ...result, choice });
      else onCreateMatch({ filledIn: startFor(choice.dates), intro: nothingFoundIntro(choice, near !== null) });
    } catch (e) {
      console.warn('første kamp:', e?.message || e);
      setState('failed');
    }
  };

  if (found) {
    const { matches, profiles } = found;
    const only = matches.length === 1 ? matches[0] : null;
    return (
      <div className="pm-velkommen pm-kvit" role="dialog" aria-modal="true" aria-label="Kampe til dig">
        <header className="pm-kvit-top">
          <p className="pm-velkommen-hej">{only ? dayHeading(only.date) : found.choice.label}</p>
          <h1 ref={heading} tabIndex={-1}>{foundTitle(matches, found.choice.when)}</h1>
          <p>{only ? 'Niveauet passer til dig.' : 'De passer alle til dit niveau.'}</p>
        </header>
        <div className="pm-kvit-body">
          {only ? <FirstMatch match={only} user={user} profiles={profiles} /> : (
            <div className="pm-velkommen-list">
              <KampeDayList
                items={matches}
                getDate={(m) => m.date}
                renderItem={(m) => (
                  <KampeCard
                    key={m.id}
                    lead={fmtClock(m.time)}
                    title={courtName(m)}
                    meta={matchFacts(m, user)}
                    people={m.players.map((p) => personOf(p, profiles))}
                    emptySeats={m.left}
                    seats={seatsLabel(m.left)}
                    action={{ label: 'Tilmeld mig', onClick: () => onOpenMatch(m.id) }}
                    onOpen={() => onOpenMatch(m.id)}
                  />
                )}
              />
            </div>
          )}
          <button type="button" className="pm-velkommen-own" onClick={() => onCreateMatch({ filledIn: startFor(found.choice.dates) })}>
            Passer det ikke? Opret din egen kamp
          </button>
        </div>
        <footer className="pm-kvit-foot">
          {only ? <button type="button" className="pm-kvit-share" onClick={() => onOpenMatch(only.id)}>Tilmeld mig</button> : null}
          <button type="button" className="pm-kvit-done" onClick={() => setFound(null)}>Se andre dage</button>
        </footer>
      </div>
    );
  }

  return (
    <div className="pm-velkommen pm-kvit" role="dialog" aria-modal="true" aria-label="Velkommen">
      <header className="pm-kvit-top">
        <p className="pm-velkommen-hej">Velkommen, {firstName}!</p>
        <h1 ref={heading} tabIndex={-1}>Hvornår vil du spille din første kamp?</h1>
        <p>Så finder vi en, eller hjælper dig med at samle fire.</p>
      </header>

      <div className="pm-kvit-body">
        <fieldset className="pm-velkommen-card">
          <legend className="pm-velkommen-skjult">Vælg en dag</legend>
          {[...choices, { ...other, sub: chosenId === 'other' ? other.sub : 'Vælg i kalenderen' }].map((c) => (
            <label key={c.id}>
              <span><b>{c.label}</b><small>{c.sub}</small></span>
              <input type="radio" name="foerste-kamp" checked={c.id === chosenId} onChange={() => choose(c.id)} />
              <i aria-hidden><Check size={16} strokeWidth={3.5} /></i>
            </label>
          ))}
          {chosenId === 'other' ? (
            <div className="pm-velkommen-cal" ref={calendar}>
              <Kalender value={otherDay} min={choices[0].dates[0]} onPick={(ymd) => { setOtherDay(ymd); choose('other'); }} />
            </div>
          ) : null}
        </fieldset>
        {near ? (
          <p className="pm-velkommen-near">
            <span aria-hidden>
              {near.faces.map((p) => <AvatarCircle key={p.id} avatar={p.avatar} name={p.full_name || p.name} size={34} emojiSize="16px" />)}
            </span>
            {near.text}
          </p>
        ) : null}
      </div>

      <footer className="pm-kvit-foot">
        {state === 'failed' ? <p className="pm-velkommen-fejl" role="alert">Vi kunne ikke hente kampene. Tjek din forbindelse, og prøv igen.</p> : null}
        <button type="button" className="pm-kvit-share" onClick={search} aria-disabled={state === 'searching'}>
          {state === 'searching' ? 'Leder efter kampe…' : state === 'failed' ? 'Prøv igen' : 'Find en kamp'}
        </button>
        <button type="button" className="pm-kvit-done" onClick={onGoToApp}>Jeg kigger mig lige omkring</button>
      </footer>
    </div>
  );
}

const courtName = (m) => String(m.court_name || '').trim() || 'Bane ikke valgt endnu';

/** "Niveau 2.5–3.5 · 60 kr. pr. person". Afstanden står først i listen, hvor der kun er én linje. */
function levelAndPrice(m) {
  const { min, max } = parseMatchLevelRange(m.level_range);
  const level = eloRangeToLevelRange(min, max);
  const price = Number(m.price_per_person) > 0 ? `${priceText(m.price_per_person)} pr. person` : '';
  return [level ? levelRangeText(level.min, level.max) : '', price].filter(Boolean).join(' · ');
}
const matchFacts = (m, user) => [venueDistanceLabel(m.court_name, user), levelAndPrice(m)].filter(Boolean).join(' · ');

function personOf(player, profiles) {
  const profile = profiles[String(player.user_id)];
  return {
    id: player.id,
    name: profile?.full_name || player.user_name || 'Spiller',
    avatar: profile?.avatar || player.user_emoji || null,
  };
}

/** Den ene kamp, der passer: hvornår, hvor og hvem man skal spille med. */
function FirstMatch({ match, user, profiles }) {
  return (
    <section className="pm-velkommen-match">
      <h2>Kl. {fmtClock(match.time)}</h2>
      <p>{[courtName(match), venueDistanceLabel(match.court_name, user)].filter(Boolean).join(' · ')}</p>
      <p>{levelAndPrice(match)}</p>
      <ul>
        {match.players.map((p) => {
          const person = personOf(p, profiles);
          return (
            <li key={p.id}>
              <AvatarCircle avatar={person.avatar} name={person.name} size={40} emojiSize="18px" />
              <span>{playerFirstName({ user_name: person.name })}</span>
            </li>
          );
        })}
        {Array.from({ length: match.left }, (_, i) => (
          <li key={`ledig-${i}`} data-free>{i === 0 ? 'Dig?' : 'Ledig'}</li>
        ))}
      </ul>
    </section>
  );
}
