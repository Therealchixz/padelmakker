import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createPendingMessage,
  markUnsent,
  mergeFetched,
  receiveMessage,
  removeMessage,
} from '../../src/lib/chatOutbox.js';
import { MESSAGE_CACHE_BY_THREAD, setMessageThreadCache } from '../../src/lib/chatCacheUtils.js';
import { inviteView, isPastSlot } from '../../src/lib/inviteMatchState.js';
import { isTextField, missingAppHeight } from '../../src/lib/iosAppViewport.js';
import { formatDateDivider, formatInboxTime, isSentTogether } from '../../src/lib/chatDisplayUtils.js';
import { buildMatchInvitePayload, messagePreview, timeAcceptText } from '../../src/lib/chatMessageUtils.js';
import { uniqueChannelName } from '../../src/lib/realtimeChannel.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const NOW = new Date('2026-12-22T12:00:00Z');
const real = (id, content, at, x = {}) => ({
  id, sender_id: 'mig', content, created_at: at, message_type: 'text', payload: null, ...x,
});

// ── Afsendelse ──────────────────────────────────────────────────────────────

test('en sendt besked skiftes ud med den rigtige uden at blinke (samme clientKey)', () => {
  const pending = createPendingMessage({ senderId: 'mig', content: 'Hej' });
  const list = receiveMessage([pending], real('1', 'Hej', '2026-12-22T12:00:01Z'), pending.id);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, '1');
  assert.equal(list[0].clientKey, pending.clientKey);
  assert.equal(list[0].sendState, undefined);
});

test('kommer beskeden live før svaret, står den kun én gang', () => {
  const pending = createPendingMessage({ senderId: 'mig', content: 'Hej' });
  const msg = real('1', 'Hej', '2026-12-22T12:00:01Z');
  const live = receiveMessage([pending], msg);
  assert.deepEqual(live.map((m) => m.id), ['1']);
  assert.deepEqual(receiveMessage(live, msg, pending.id).map((m) => m.id), ['1']);
});

test('to ens beskeder i træk bliver til to beskeder', () => {
  const a = createPendingMessage({ senderId: 'mig', content: 'Hej' });
  const b = createPendingMessage({ senderId: 'mig', content: 'Hej' });
  let list = receiveMessage([a, b], real('1', 'Hej', '2026-12-22T12:00:01Z'), a.id);
  list = receiveMessage(list, real('2', 'Hej', '2026-12-22T12:00:02Z'));
  assert.deepEqual(list.map((m) => m.id), ['1', '2']);
});

test('en besked, der ikke kom frem, bliver stående og kan sendes igen eller fjernes', () => {
  const pending = createPendingMessage({ senderId: 'mig', content: 'Hej' });
  const failed = markUnsent([pending], pending.id, 'failed');
  assert.equal(failed[0].sendState, 'failed');
  // En frisk hentning må ikke fjerne den.
  assert.equal(mergeFetched(failed, [real('1', 'Andet', '2026-12-22T11:00:00Z')]).at(-1).id, pending.id);
  assert.deepEqual(removeMessage(failed, pending.id), []);
});

test('mergeFetched beholder det, der kom ind, mens vi hentede, og dublerer ikke', () => {
  const pending = createPendingMessage({ senderId: 'mig', content: 'På vej' });
  const old = real('1', 'Gammel', '2026-12-22T11:00:00Z');
  const live = real('3', 'Lige kommet', '2026-12-22T11:30:00Z', { sender_id: 'dig' });
  assert.deepEqual(mergeFetched([old, live, pending], [old]).map((m) => m.id), ['1', '3', pending.id]);
  // Er den på vej nået frem, står kun den rigtige der.
  const arrived = real('4', 'På vej', '2026-12-22T11:40:00Z');
  assert.deepEqual(mergeFetched([old, pending], [old, arrived]).map((m) => m.id), ['1', '4']);
});

test('en samtale, der ikke er hentet, huskes ikke som tom', () => {
  MESSAGE_CACHE_BY_THREAD.clear();
  setMessageThreadCache('mig:dig', [], { ok: false, at: 0 });
  assert.equal(MESSAGE_CACHE_BY_THREAD.get('mig:dig').ok, false);
  const store = read('src/lib/chatThreadStore.js');
  assert.match(store, /const isLoaded = loaded \|\| before\.loaded;/);
  MESSAGE_CACHE_BY_THREAD.clear();
});

test('skrivefeltet låses ikke, mens der sendes, så tastaturet bliver fremme', () => {
  const bar = read('src/components/chat/ChatInputBar.jsx');
  const field = bar.slice(bar.indexOf('<textarea'), bar.indexOf('/>', bar.indexOf('<textarea')));
  assert.match(field, /disabled=\{disabled\}/);
  assert.match(bar, /onMouseDown=\{keepKeyboard\}\s*onClick=\{\(\) => \{ if \(hasText\) void onSend\(\); \}\}/);
  assert.doesNotMatch(read('src/dashboard/BeskedTab.jsx'), /inputRef\.current\?\.blur\(\)/);
});

// ── Live-forbindelser ───────────────────────────────────────────────────────

test('"skriver…" sendes på den kanal, der allerede er åben', () => {
  const typing = read('src/lib/dmTypingUtils.js');
  const send = typing.slice(typing.indexOf('function broadcastTyping'), typing.indexOf('export function subscribeDmTyping'));
  assert.doesNotMatch(send, /supabase\.channel|\.subscribe\(/);
  assert.match(send, /entry\.channel\.send\(/);
});

test('live-forbindelser får et nyt navn hver gang, og indbakken lytter selv', () => {
  assert.notEqual(uniqueChannelName('chat'), uniqueChannelName('chat'));
  const besked = read('src/dashboard/BeskedTab.jsx');
  assert.match(besked, /uniqueChannelName\(`chat-inbox-\$\{user\.id\}`\)/);
  assert.match(besked, /addEventListener\('visibilitychange', refresh\)/);
});

// ── Gamle invitationer ──────────────────────────────────────────────────────

const invite = { match_id: 'k1', title: 'lørdag 12. jul. · 10:00', players: '1/4', status: 'open', match_type: 'open' };
const live = { date: '2026-12-24', time: '19:30:00', status: 'open', match_type: 'open', current_players: 2, max_players: 4 };

test('man kan ikke tilmelde sig en kamp, der er forbi, fuld, aflyst eller slettet', () => {
  const view = (x, joined) => inviteView({ invite, live: x, joined, now: NOW });
  assert.deepEqual([view(live).label, view(live).action], ['Åben · 2/4', 'join']);
  assert.deepEqual([view({ ...live, date: '2026-07-12' }).label, view({ ...live, date: '2026-07-12' }).action], ['Kampen er forbi', null]);
  assert.equal(view({ ...live, current_players: 4 }).action, null);
  assert.equal(view({ ...live, status: 'cancelled' }).label, 'Aflyst');
  assert.equal(view({ ...live, status: 'completed' }).action, null);
  assert.equal(view({ ...live, match_type: 'closed' }).action, 'request');
  assert.equal(view(live, true).action, null);
  assert.deepEqual([view(null).label, view(null).canOpen], ['Kampen findes ikke mere', false]);
  // Endnu ikke hentet, og invitationen er fra før, vi gemte datoen: ingen knap, før vi ved det.
  assert.equal(view(undefined).action, null);
});

test('klokken er dansk tid, og nye invitationer gemmer dato og tid', () => {
  assert.equal(isPastSlot('2026-12-22', '12:59', NOW), true); // 13:00 i København
  assert.equal(isPastSlot('2026-12-22', '13:01', NOW), false);
  assert.equal(isPastSlot('', '', NOW), false);
  const payload = buildMatchInvitePayload({ id: 'k1', date: '2026-12-24', time: '19:30:00', max_players: 4 }, 1);
  assert.deepEqual([payload.date, payload.time], ['2026-12-24', '19:30']);
});

test('et tidsforslag kan kun besvares én gang, og listen siger, hvad beskeden er', () => {
  assert.equal(timeAcceptText({ label: 'fredag 25. dec. · 18:00' }), 'fredag 25. dec. · 18:00 passer mig 👍');
  assert.equal(messagePreview({ message_type: 'time_suggestion', payload: { label: 'fredag' } }), 'Tidsforslag: fredag');
  assert.equal(messagePreview({ message_type: 'match_invite', payload: { title: 'fredag' } }), 'Kamp-invitation: fredag');
});

// ── Visning ─────────────────────────────────────────────────────────────────

test('datoen skrives ens i listen og i samtalen', () => {
  const y = new Date().getFullYear() - 2;
  assert.equal(formatDateDivider(`${y}-07-29T12:00:00`), `29. jul. ${y}`);
  assert.equal(formatInboxTime(`${y}-07-29T12:00:00`), `29. jul. ${y}`);
});

test('kun beskeder fra samme person lige efter hinanden samles', () => {
  const m = (senderId, createdAt) => ({ from: 'them', senderId, createdAt });
  assert.equal(isSentTogether(m('a', '2026-12-22T12:00:00Z'), m('a', '2026-12-22T12:03:00Z')), true);
  assert.equal(isSentTogether(m('a', '2026-12-22T12:00:00Z'), m('a', '2026-12-22T12:20:00Z')), false);
  // Hold-chat: to forskellige modspillere.
  assert.equal(isSentTogether(m('a', '2026-12-22T12:00:00Z'), m('b', '2026-12-22T12:01:00Z')), false);
});

test('skrivefeltet står under beskederne og kan ikke dække dem', () => {
  const css = read('src/responsive.css');
  const from = css.indexOf('.pm-mobile-chat-overlay {');
  const overlay = css.slice(from, css.indexOf('.pm-mobile-bottom-nav {', from));
  const footer = overlay.slice(overlay.indexOf('.pm-mobile-chat-header,\n  .pm-mobile-chat-footer {'));
  assert.doesNotMatch(footer.slice(0, footer.indexOf('}')), /position: fixed/);
  assert.match(overlay, /height: var\(--vvh, 100%\)/);
  assert.match(overlay, /top: var\(--vv-top, 0px\)/);
});

// ── iPhone: den tomme stribe nederst ────────────────────────────────────────

test('missingAppHeight kender fejlen på iPhone fra det, der er normalt', () => {
  const iphone = { screenWidth: 393, screenHeight: 852, innerWidth: 393, innerHeight: 793, topInset: 59 };
  assert.equal(missingAppHeight(iphone), 59);
  assert.equal(missingAppHeight({ ...iphone, innerHeight: 852 }), 0);
  assert.equal(missingAppHeight({ ...iphone, innerHeight: 500 }), 0); // tastaturet
  assert.equal(missingAppHeight({ ...iphone, topInset: 0 }), 0); // siden starter under statuslinjen
  assert.equal(missingAppHeight({ ...iphone, innerWidth: 852, innerHeight: 393 }), 0); // på langs
});

test('siden måles ikke om, mens man skriver', () => {
  assert.equal(isTextField({ tagName: 'TEXTAREA' }), true);
  assert.equal(isTextField({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(isTextField({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(isTextField({ tagName: 'BUTTON' }), false);
  assert.equal(isTextField(null), false);
});

test('siden er altid lidt højere end skærmen i iPhone-appen', () => {
  assert.match(read('src/styles/variables.css'), /html\.pm-ios-app \{ min-height: calc\(var\(--pm-screen-h, 100%\) \+ 1px\); \}/);
  assert.match(read('src/responsive.css'), /html:not\(\.pm-ios-app\) body\.pm-mobile-chat-overlay-open/);
  assert.match(read('src/main.jsx'), /startIosAppViewport\(\)/);
});
