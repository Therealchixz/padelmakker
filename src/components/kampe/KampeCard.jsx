/**
 * Det ene kort, alle lister på Kampe bruger: 2v2, Americano/Mexicano, ligaer og Mine kampe
 * (ejeren 22. dec. 2026: "kampe siden virker lidt forvirrende"). Dagen står over kortene, så
 * kortet selv siger: hvornår · hvor · hvem er med · én knap.
 *
 * Hele kortet åbner kampen (den usynlige flade hører til den øverste knap). Knappen nederst
 * ligger ovenpå og gør det, den siger (fx "Tilmeld mig").
 */
import { AvatarCircle } from '../AvatarCircle';
import '../../styles/kampe-liste.css';

const MAX_FACES = 4;

/** "1 ledig", "3 ledige" eller "Fuld". */
export function seatsLabel(left) {
  const n = Number(left) || 0;
  if (n <= 0) return 'Fuld';
  return n === 1 ? '1 ledig' : `${n} ledige`;
}

/**
 * @param {{
 *   id?: string,
 *   lead?: string,
 *   leadNote?: string,
 *   title: import('react').ReactNode,
 *   meta?: string,
 *   tags?: { label: string, tone?: 'mine' | 'live' | 'neutral' }[],
 *   detail?: string,
 *   people?: { id?: string, name?: string, avatar?: string | null, guest?: boolean }[],
 *   emptySeats?: number,
 *   seats?: string,
 *   seatsTone?: 'open' | 'quiet',
 *   note?: import('react').ReactNode,
 *   noteDanger?: boolean,
 *   dull?: boolean,
 *   action?: { label: string, onClick?: () => void, disabled?: boolean, secondary?: boolean } | null,
 *   onOpen?: () => void,
 * }} props
 */
export function KampeCard({
  id,
  lead = '',
  leadNote = '',
  title,
  meta = '',
  tags = [],
  detail = '',
  people = [],
  emptySeats = 0,
  seats = '',
  seatsTone = 'open',
  note = null,
  noteDanger = false,
  dull = false,
  action = null,
  onOpen,
}) {
  const faces = people.slice(0, MAX_FACES);
  const more = Math.max(0, people.length - faces.length);
  const empties = Math.max(0, Math.min(MAX_FACES - faces.length, emptySeats));
  const shownTags = tags.filter((t) => t?.label);
  const hasFoot = faces.length + empties > 0 || seats || action;
  return (
    <article id={id} className={`pm-kc${dull ? ' pm-kc--dull' : ''}`}>
      <button type="button" className="pm-kc-open" onClick={onOpen}>
        {lead ? (
          <span className="pm-kc-lead">
            <b>{lead}</b>
            {leadNote ? <small>{leadNote}</small> : null}
          </span>
        ) : null}
        <span className="pm-kc-copy">
          <span className="pm-kc-title">{title}</span>
          {meta ? <span className="pm-kc-meta">{meta}</span> : null}
          {shownTags.length > 0 || detail ? (
            <span className="pm-kc-tags">
              {shownTags.map((t) => (
                <span key={t.label} className={`pm-kc-tag pm-kc-tag--${t.tone || 'neutral'}`}>{t.label}</span>
              ))}
              {detail ? <span className="pm-kc-meta">{detail}</span> : null}
            </span>
          ) : null}
        </span>
      </button>

      {note ? <p className={`pm-kc-note${noteDanger ? ' pm-kc-note--danger' : ''}`}>{note}</p> : null}

      {hasFoot ? (
        <div className="pm-kc-foot">
          {faces.length + empties > 0 ? (
            <span className="pm-kc-people" aria-hidden>
              {faces.map((p, i) => (
                <AvatarCircle key={p.id || `${p.name}-${i}`} avatar={p.avatar} name={p.name} size={32} emojiSize="15px" guest={p.guest} />
              ))}
              {more > 0 ? <span className="pm-kc-more">+{more}</span> : null}
              {Array.from({ length: empties }, (_, i) => <span key={`tom-${i}`} className="pm-kc-seat" />)}
            </span>
          ) : null}
          {seats ? <span className={`pm-kc-seats pm-kc-seats--${seatsTone}`}>{seats}</span> : null}
          {action ? (
            action.onClick ? (
              <button
                type="button"
                className={`pm-kc-cta${action.secondary ? ' pm-kc-cta--quiet' : ''}`}
                onClick={action.onClick}
                disabled={action.disabled}
              >
                {action.label}
              </button>
            ) : (
              // Uden egen handling er det en etiket: et tryk åbner kortet.
              <span className={`pm-kc-cta pm-kc-cta--label${action.secondary ? ' pm-kc-cta--quiet' : ''}`}>{action.label}</span>
            )
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
