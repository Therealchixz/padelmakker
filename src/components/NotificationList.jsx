import { useMemo } from 'react';
import {
  AlarmClock, Bell, CalendarCheck, CalendarClock, CalendarPlus, CalendarSearch, CalendarX, ClipboardCheck,
  MessageCircle, Play, ShieldAlert, TrendingUp, Trophy, UserPlus, UserRound,
} from 'lucide-react';
import { SwipeToDelete } from './SwipeToDelete';
import { resolveNotificationClickTarget } from '../lib/notificationClickTarget';
import { isExpiredActionNotification } from '../lib/notificationAge';
import { formatMatchDateHeadlineDa, matchTimeLabel } from '../lib/matchDisplayUtils';
import { groupNotifications, notificationAnswer, notificationKind, notificationSections, notificationTime, notificationTitle } from '../lib/notificationLook';
import '../styles/svar-liste.css';
import '../styles/notifikationer.css';

const ICONS = {
  invite: CalendarPlus,
  join: UserPlus,
  full: CalendarCheck,
  chat: MessageCircle,
  cancelled: CalendarX,
  changed: CalendarClock,
  time: AlarmClock,
  result: ClipboardCheck,
  play: Play,
  trophy: Trophy,
  find: CalendarSearch,
  player: UserRound,
  elo: TrendingUp,
  admin: ShieldAlert,
  other: Bell,
};

/** "Skansen Padel · lørdag 27. dec. kl. 10:00". Samme datoform som resten af appen. */
function matchLabel(match) {
  if (!match) return 'Din kamp';
  const court = String(match.court_name || '').trim() || 'Ukendt bane';
  const date = match.date ? formatMatchDateHeadlineDa(match.date).replace(/^./, (c) => c.toLowerCase()) : '';
  // Tidsrummet holdes på én linje.
  const time = matchTimeLabel(match).replace(/–/g, '–\u2060');
  if (!date) return court;
  return time && time !== '—' ? `${court} · ${date} kl. ${time}` : `${court} · ${date}`;
}

function chatText(row, match) {
  const count = row.unreadCount;
  return {
    title: count > 1 ? `${count} nye beskeder i kamp-chat` : count ? 'Ny besked i kamp-chat' : 'Beskeder i kamp-chat',
    body: matchLabel(match),
  };
}

/** Serverens tekster er skrevet, så de kan stå midt i en mail ("lørdag 27. dec."). Her står de først. */
const startUpper = (text) => String(text || '').trim().replace(/^\p{Ll}/u, (c) => c.toUpperCase());

/**
 * Notifikationerne, delt op efter dag. Bruges både i klokken og på siden Notifikationer.
 * Et ikon siger, hvad det handler om, og kun det, der venter på et svar, har en knap
 * (ejeren 25. dec. 2026). Man sletter ved at trække linjen mod venstre.
 *
 * @param {{ notifs: any[], unread: number, matchMeta: Record<string, any>, seenNow: Set<string>, isAdmin?: boolean,
 *   onOpen: (n: any, target: { path: string }) => void, onRead: (n: any) => void,
 *   onDelete: (n: any) => void, onReadAll: () => void, onClear: () => void }} props
 */
export function NotificationList({ notifs, unread, matchMeta, seenNow, isAdmin = false, onOpen, onRead, onReadAll, onDelete, onClear }) {
  const sections = useMemo(() => notificationSections(groupNotifications(notifs)), [notifs]);
  return (
    <>
      {sections.map((section, i) => (
        <section key={section.title} className="pm-notif-dag" aria-label={section.title}>
          <header>
            <h3>{section.title}</h3>
            {i === 0 && unread > 0 ? (
              <button type="button" className="pm-hit-44" onClick={onReadAll} aria-label="Markér alle notifikationer som læst">Læs alle</button>
            ) : null}
          </header>
          <div className="pm-notif-kort">
            {section.rows.map((n) => {
              const { title, body } = n.isChat ? chatText(n, matchMeta[n.match_id]) : n;
              const name = notificationTitle(title);
              const target = resolveNotificationClickTarget(n, { isAdmin });
              const isNew = !n.read || seenNow.has(n.id);
              const kind = notificationKind(n.type);
              const Icon = ICONS[kind];
              const answer = target ? notificationAnswer(n) : '';
              const content = (
                <>
                  <span className="pm-notif-ikon" aria-hidden><Icon size={18} /></span>
                  <span className="pm-notif-tekst">
                    <b>{isNew ? <span className="pm-sr-only">Ny: </span> : null}{name}</b>
                    {body ? <span>{startUpper(body)}</span> : null}
                    {answer ? <em>{answer}</em> : null}
                    {isExpiredActionNotification(n) ? <i>Udløbet</i> : null}
                  </span>
                  <time dateTime={n.created_at}>{notificationTime(n.created_at)}</time>
                </>
              );
              const className = `pm-notif-linje pm-notif-linje--${kind}${isNew ? ' is-ny' : ''}`;
              return (
                <SwipeToDelete key={n.id} onDelete={() => onDelete(n)} label={`Slet notifikation: ${name}`}>
                  {target ? (
                    <button type="button" className={className} onClick={() => onOpen(n, target)}>{content}</button>
                  ) : !n.read ? (
                    // Der er intet at åbne, så et tryk markerer den som læst.
                    <button type="button" className={className} onClick={() => onRead(n)} aria-label={`${name}. Markér som læst`}>{content}</button>
                  ) : (
                    <div className={className}>{content}</div>
                  )}
                </SwipeToDelete>
              );
            })}
          </div>
        </section>
      ))}
      <button type="button" className="pm-svar-nulstil" onClick={onClear}>Ryd alle</button>
    </>
  );
}
