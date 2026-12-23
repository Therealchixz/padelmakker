/**
 * Opret 2v2-kamp i tre trin: Hvornår → Hvor og med hvem → Se og opret (forslag B, ejeren 23. dec. 2026).
 *
 * Før var der to veje: et hurtigt vindue ("Hvornår vil du spille?") og en lang formular bag linjen
 * "Har du allerede en bane?". Nu er der én, og alt er udfyldt på forhånd.
 */
import { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { AppModal } from '../AppModal';
import { Forhaandsvisning, Hvor, Kort, Niveau, Pris, RetListe, Segment, SkiftRaekke, TekstFelt, tidTekst, Tidspunkt, VARIGHEDER } from '../opret/OpretDele';
import { OpretTrin, useOpretTrin } from '../opret/OpretTrin';
import { KampeCard, seatsLabel } from './KampeCard';
import { fmtClock } from '../../lib/matchDisplayUtils';
import { findOverlappingOpenMatches } from '../../lib/matchCreate';
import { buildMatchRow, chosenVenue, myLevelRange, newMatchForm, timeError, venueError } from '../../lib/matchCreateRow';
import { priceText, priceWithPayment } from '../../lib/opretPris';
import { dayText } from '../../lib/opretTid';
import { levelRangeText } from '../../lib/padelLevelUtils';

const WHEN = 1;
const WHERE = 2;
const OPEN_FOR = [
  { value: 'open', label: 'Alle kan melde sig' },
  { value: 'closed', label: 'Jeg godkender' },
];
/** Så længe venter "Næste" højst på svaret om andre åbne kampe. */
const CHECK_MAX_MS = 1500;
const CHECK_PAUSE_MS = 400;

const slotKey = ({ date, time, duration }) => `${date} ${time} ${duration}`;

/**
 * @param {{
 *   user: any,
 *   displayName: string,
 *   venues: { id: string, label: string, courtId: string | null }[],
 *   creating: boolean,
 *   filledIn?: object,
 *   intro?: { dates: string[], title: string, sub: string },
 *   onCreate: (row: object) => void,
 *   onOpenMatch: (matchId: string) => void,
 * }} props
 *   filledIn: det, der allerede er valgt, når man vil have revanche eller kommer fra Velkommen.
 *   intro: overskriften på første trin, når man lige har valgt en af de dage på Velkommen.
 */
export function CreateMatchForm({ user, displayName, venues, creating, filledIn = undefined, intro = undefined, onCreate, onOpenMatch }) {
  const trin = useOpretTrin(3);
  const [form, setForm] = useState(() => ({ ...newMatchForm(user), ...filledIn }));
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [found, setFound] = useState(null);
  /** Svarene om andre åbne kampe pr. tidspunkt, så "Næste" ikke skal vente på dem. */
  const checks = useRef(new Map());
  const wantsOwn = useRef(new Set());

  const change = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setError('');
  };

  const { date, time, duration } = form;
  const checkSlot = (slot) => {
    const key = slotKey(slot);
    if (!checks.current.has(key)) {
      checks.current.set(key, findOverlappingOpenMatches({ user, ...slot }).catch(() => []));
    }
    return checks.current.get(key);
  };
  const checkSlotRef = useRef(checkSlot);
  useEffect(() => {
    checkSlotRef.current = checkSlot;
  });
  useEffect(() => {
    const timer = window.setTimeout(() => void checkSlotRef.current({ date, time, duration }), CHECK_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [date, time, duration]);

  // Er der allerede en åben kamp på det tidspunkt, vises den først: det er bedre at fylde én kamp
  // end at have to halvtomme.
  const leaveWhen = async () => {
    const slot = { date, time, duration };
    if (wantsOwn.current.has(slotKey(slot))) return trin.next();
    setChecking(true);
    const others = await Promise.race([
      checkSlot(slot),
      new Promise((resolve) => { window.setTimeout(() => resolve([]), CHECK_MAX_MS); }),
    ]);
    setChecking(false);
    if (others.length > 0) return setFound(others);
    return trin.next();
  };

  const goOn = () => {
    const late = timeError(form);
    const noVenue = venueError(form.where);
    if (trin.step === WHEN) {
      if (late) return setError(late);
      return void leaveWhen();
    }
    if (trin.step === WHERE) return noVenue ? setError(noVenue) : trin.next();
    if (late || noVenue) {
      trin.edit(late ? WHEN : WHERE);
      return setError(late || noVenue);
    }
    return onCreate(buildMatchRow({ user, form, venues }));
  };

  const venue = chosenVenue(form.where, venues);
  const level = levelRangeText(form.level.min, form.level.max);
  const booked = form.where.has && !form.where.booked ? ' (ikke booket endnu)' : '';
  const closed = form.matchType === 'closed';
  const when = tidTekst(form);
  const welcome = trin.step === WHEN && intro?.dates?.includes(date) ? intro : null;
  const title = welcome?.title || ['Hvornår vil du spille?', 'Hvor og med hvem?', 'Sådan ser de andre din kamp'][trin.step - 1];

  return (
    <OpretTrin
      name="Opret kamp"
      trin={trin}
      title={title}
      sub={welcome?.sub || (trin.step === 3 ? 'Passer det, så opret den' : when)}
      finish="Opret kamp"
      onNext={goOn}
      busy={creating ? 'Opretter…' : checking ? 'Et øjeblik…' : ''}
      error={error}
    >
      {trin.step === WHEN ? <Tidspunkt value={form} onChange={change} /> : null}

      {trin.step === WHERE ? (
        <>
          <Hvor
            value={form.where}
            onChange={(patch) => change({ where: { ...form.where, ...patch } })}
            venues={venues}
            later={{ title: 'Vi aftaler banen bagefter', text: 'I skriver sammen i kampens chat' }}
            have="Jeg har en bane"
          >
            <SkiftRaekke
              title="Banen er booket"
              text="Slå fra, hvis tiden ikke er booket endnu"
              on={form.where.booked}
              onChange={(on) => change({ where: { ...form.where, booked: on } })}
            />
          </Hvor>
          <Niveau value={form.level} mine={myLevelRange(user)} onChange={(v) => change({ level: v })} />
          <Kort title="Hvem kan være med?">
            <Segment label="Hvem kan være med?" options={OPEN_FOR} value={form.matchType} onChange={(v) => change({ matchType: v })} />
          </Kort>
          <Pris price={form.price} payment={form.payment} onChange={change} />
        </>
      ) : null}

      {trin.step === 3 ? (
        <>
          <Forhaandsvisning>
            <KampeCard
              lead={form.time}
              leadNote={dayText(form.date).toLowerCase()}
              title={venue.name || 'Bane ikke valgt endnu'}
              meta={[VARIGHEDER.find((v) => v.value === form.duration)?.label, level, priceText(form.price)].join(' · ')}
              tags={closed ? [{ label: 'Lukket kamp' }] : []}
              people={[{ id: user.id, name: displayName, avatar: user.avatar }]}
              emptySeats={3}
              seats="3 ledige"
              action={{ label: closed ? 'Bed om plads' : 'Tilmeld mig' }}
            />
          </Forhaandsvisning>
          <p className="pm-trin-tell">
            <Bell size={20} aria-hidden />
            <span>
              {closed
                ? 'Alle kan se kampen, men de skal spørge om en plads, og du siger ja eller nej.'
                : 'Spillere på dit niveau i nærheden får besked med det samme.'}
            </span>
          </p>
          <RetListe
            rows={[
              { label: 'Hvornår', value: when, onEdit: () => trin.edit(WHEN) },
              { label: 'Hvor', value: `${venue.name || 'Aftales bagefter'}${booked}`, onEdit: () => trin.edit(WHERE) },
              { label: 'Hvem', value: `${level}${closed ? ', når du godkender' : ''}`, onEdit: () => trin.edit(WHERE) },
              { label: 'Pris', value: priceWithPayment(form.price, form.payment), onEdit: () => trin.edit(WHERE) },
            ]}
          />
          <Kort>
            <TekstFelt
              label="Vil du skrive noget til de andre?"
              value={form.description}
              onChange={(description) => change({ description })}
              placeholder="Fx: Vi mangler en i venstre side"
            />
          </Kort>
        </>
      ) : null}

      <AppModal open={Boolean(found)} onClose={() => setFound(null)} ariaLabel="Der er allerede en åben kamp" maxWidthPreset="sm" showClose>
        <div className="pm-trin-found">
          <h2>{found?.length === 1 ? 'Der er allerede en åben kamp' : `Der er allerede ${found?.length} åbne kampe`}</h2>
          <p>{dayText(date)} i dit tidsrum. Meld dig til den i stedet, så bliver I hurtigere fire.</p>
          {(found || []).map((m) => {
            return (
              <button key={m.id} type="button" onClick={() => onOpenMatch(m.id)}>
                <span>
                  <b>{fmtClock(m.time)}{m.time_end ? `–${fmtClock(m.time_end)}` : ''}</b>
                  <small>{m.court_name || 'Bane ikke valgt endnu'} · {seatsLabel(m.left)}</small>
                </span>
                <i>Se kampen</i>
              </button>
            );
          })}
          <button
            type="button"
            className="pm-trin-own"
            onClick={() => {
              wantsOwn.current.add(slotKey(form));
              setFound(null);
              trin.next();
            }}
          >
            Lav min egen kamp
          </button>
        </div>
      </AppModal>
    </OpretTrin>
  );
}
