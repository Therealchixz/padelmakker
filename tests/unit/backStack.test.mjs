import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackStack, parentPath, seedBackStack } from '../../src/lib/backStack.js';

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Et lille vindue med en historik, der opfører sig som browserens: go() svarer lidt senere. */
function fakeWindow(url = '/dashboard/hjem', state = { usr: null, key: 'a', idx: 0 }) {
  const entries = [{ state, url }];
  let at = 0;
  const listeners = new Set();
  const win = {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    addEventListener: (type, fn) => { if (type === 'popstate') listeners.add(fn); },
    removeEventListener: (_type, fn) => listeners.delete(fn),
    get location() {
      const { pathname, search, hash } = new URL(entries[at].url, 'https://eksempel.dk');
      return { pathname, search, hash, href: entries[at].url };
    },
    history: {
      get state() { return entries[at].state; },
      get length() { return entries.length; },
      pushState(s, _t, u) { entries.splice(at + 1); entries.push({ state: s, url: u }); at += 1; },
      replaceState(s, _t, u) { entries[at] = { state: s, url: u ?? entries[at].url }; },
      go(delta) {
        setTimeout(() => {
          const to = Math.max(0, Math.min(entries.length - 1, at + delta));
          if (to === at) return;
          at = to;
          listeners.forEach((fn) => fn());
        }, 5);
      },
    },
  };
  /** Et tilbage, der var på vej i forvejen, lander i samme øjeblik. */
  const landNow = (delta) => {
    at += delta;
    listeners.forEach((fn) => fn());
  };
  /** Det, routeren gør, når appen skifter side. */
  const router = {
    push(path) {
      win.history.pushState({ usr: null, key: path, idx: (win.history.state.idx || 0) + 1 }, '', path);
    },
    replace(path) {
      win.history.replaceState({ usr: null, key: path, idx: win.history.state.idx }, '', path);
    },
  };
  return { win, router, entries, landNow, at: () => at, url: () => entries[at].url };
}

/** Åbner et lag, der lukker sig selv, når det bliver bedt om det (som et vindue i appen). */
function open(stack, kind, log, name = kind) {
  const release = stack.add({ kind, close: () => { log.push(name); release(); } });
  return release;
}

test('telefonens tilbage lukker det øverste vindue og bliver på siden', async () => {
  const w = fakeWindow();
  const stack = createBackStack(w.win);
  stack.noteLocation('/dashboard/hjem', 'POP');
  const log = [];
  open(stack, 'window', log, 'vindue');
  open(stack, 'window', log, 'bekræft');
  await wait(10);
  assert.equal(w.at(), 2);
  assert.equal(stack.hasWindow(), true);
  w.win.history.go(-1);
  await wait(150);
  assert.deepEqual(log, ['bekræft']);
  w.win.history.go(-1);
  await wait(150);
  assert.deepEqual(log, ['bekræft', 'vindue']);
  assert.equal(w.at(), 0);
  assert.equal(w.url(), '/dashboard/hjem');
  stack.destroy();
});

test('lukkes vinduet med en knap, ligger der ikke et tomt skridt tilbage', async () => {
  const w = fakeWindow();
  const stack = createBackStack(w.win);
  const release = open(stack, 'window', []);
  await wait(10);
  assert.equal(w.at(), 1);
  release();
  await wait(30);
  assert.equal(w.at(), 0);
  stack.destroy();
});

test('et vindue, der er ved at gemme, bliver stående ved tilbage', async () => {
  const w = fakeWindow();
  const stack = createBackStack(w.win);
  stack.add({ kind: 'window', close: () => {} });
  await wait(10);
  w.win.history.go(-1);
  await wait(200);
  assert.equal(w.at(), 1);
  assert.equal(stack.hasWindow(), true);
  stack.destroy();
});

test('et vindue afløser et andet uden et ekstra skridt', async () => {
  const w = fakeWindow();
  const stack = createBackStack(w.win);
  const log = [];
  const first = open(stack, 'window', log, 'spil');
  await wait(10);
  first();
  open(stack, 'window', log, 'hvornår');
  await wait(30);
  assert.equal(w.at(), 1);
  w.win.history.go(-1);
  await wait(150);
  assert.deepEqual(log, ['hvornår']);
  assert.equal(w.at(), 0);
  stack.destroy();
});

test('et nyt trin har sit skridt i historikken, før skærmen tegnes', async () => {
  const w = fakeWindow();
  const stack = createBackStack(w.win);
  open(stack, 'page', [], 'trin 2');
  await null;
  assert.equal(w.at(), 1);
  stack.destroy();
});

test('tilbage i samme øjeblik, som et nyt trin kommer frem, går kun ét trin tilbage', async () => {
  const w = fakeWindow();
  const stack = createBackStack(w.win);
  const log = [];
  open(stack, 'guard', log, 'er du sikker');
  open(stack, 'page', log, 'trin 2');
  await wait(10);
  assert.equal(w.at(), 2);
  // Browseren lander på skridtet før, da trin 3 lige er åbnet og ikke har fået sit skridt endnu.
  open(stack, 'page', log, 'trin 3');
  w.landNow(-1);
  await wait(150);
  assert.deepEqual(log, ['trin 3']);
  // Resten ligger rigtigt bagefter: ét skridt for hvert lag, der stadig er åbent.
  assert.equal(w.at(), 2);
  w.win.history.go(-1);
  await wait(150);
  assert.deepEqual(log, ['trin 3', 'trin 2']);
  stack.destroy();
});

test('"er du sikker" ligger under formularens trin, så trinnene kommer først', async () => {
  const w = fakeWindow();
  const stack = createBackStack(w.win);
  const log = [];
  open(stack, 'page', log, 'trin 2');
  open(stack, 'guard', log, 'er du sikker');
  await wait(10);
  w.win.history.go(-1);
  await wait(150);
  w.win.history.go(-1);
  await wait(150);
  assert.deepEqual(log, ['trin 2', 'er du sikker']);
  stack.destroy();
});

test('fører et vindue til en ny side, går pilen og telefonens tilbage samme sted hen', async () => {
  const w = fakeWindow();
  const stack = createBackStack(w.win);
  stack.noteLocation('/dashboard/hjem', 'POP');
  const release = open(stack, 'window', []);
  await wait(10);
  // Spil → Americano: vinduets skridt bliver til den nye side.
  w.router.replace('/dashboard/kampe');
  release();
  await wait(10); // routeren kan være en gengivelse senere end vinduet
  stack.noteLocation('/dashboard/kampe', 'REPLACE');
  assert.equal(stack.previousPath(), '/dashboard/hjem');
  assert.equal(stack.stepsToPreviousPage(), 1);
  assert.equal(w.at(), 1);
  w.win.history.go(-1);
  await wait(150);
  assert.equal(w.url(), '/dashboard/hjem');
  stack.destroy();
});

test('retter siden sin egen adresse bag et åbent vindue, lukker tilbage stadig vinduet', async () => {
  const w = fakeWindow('/dashboard/kampe');
  const stack = createBackStack(w.win);
  const log = [];
  open(stack, 'window', log);
  await wait(10);
  w.router.replace('/dashboard/kampe?format=liga');
  stack.noteLocation('/dashboard/kampe', 'REPLACE');
  assert.equal(stack.isOnLayerEntry(), true);
  w.win.history.go(-1);
  await wait(150);
  assert.deepEqual(log, ['window']);
  assert.equal(w.at(), 0);
  stack.destroy();
});

test('når en formular er sendt, går siden først videre, når trinnene er ude af historikken', async () => {
  const w = fakeWindow();
  const stack = createBackStack(w.win);
  stack.noteLocation('/dashboard/hjem', 'POP');
  w.router.push('/dashboard/kampe');
  stack.noteLocation('/dashboard/kampe', 'PUSH');
  open(stack, 'page', []);
  open(stack, 'page', []);
  await wait(10);
  assert.equal(w.at(), 3);
  let when = null;
  stack.dropPages();
  stack.whenSettled(() => { when = w.at(); });
  await wait(60);
  assert.equal(when, 1);
  stack.destroy();
});

test('pilen går ikke tilbage til login eller ud af appen', () => {
  const w = fakeWindow('/login');
  const stack = createBackStack(w.win);
  stack.noteLocation('/login', 'POP');
  assert.equal(stack.stepsToPreviousPage(), 0);
  w.router.push('/dashboard/hjem');
  stack.noteLocation('/dashboard/hjem', 'PUSH');
  assert.equal(stack.stepsToPreviousPage(), 0);
  w.router.push('/dashboard/ranking');
  stack.noteLocation('/dashboard/ranking', 'PUSH');
  assert.equal(stack.stepsToPreviousPage(), 1);
  stack.destroy();
});

test('hver underside har en side, man forventer at lande på', () => {
  assert.equal(parentPath('/dashboard/kampe/liga/1/hold/2'), '/dashboard/kampe/liga/1');
  assert.equal(parentPath('/dashboard/kampe/liga/1/schedule'), '/dashboard/kampe/liga/1');
  assert.equal(parentPath('/dashboard/kampe/2v2/1'), '/dashboard/kampe');
  assert.equal(parentPath('/dashboard/ranking'), '/dashboard/mere');
  assert.equal(parentPath('/dashboard/beskeder'), '/dashboard/hjem');
  assert.equal(parentPath('/dashboard/hjem'), null);
  assert.equal(parentPath('/events'), null);
});

test('åbnet direkte fra en notifikation: listen og Hjem ligger bag siden', () => {
  const w = fakeWindow('/dashboard/kampe/2v2/1?fane=chat', null);
  assert.equal(seedBackStack(w.win), true);
  assert.deepEqual(w.entries.map((e) => e.url), ['/dashboard/hjem', '/dashboard/kampe', '/dashboard/kampe/2v2/1?fane=chat']);
  assert.deepEqual(w.entries.map((e) => e.state.idx), [0, 1, 2]);
  // Er der allerede en historik, røres den ikke.
  assert.equal(seedBackStack(w.win), false);
  const hjem = fakeWindow('/dashboard/hjem', null);
  assert.equal(seedBackStack(hjem.win), false);
});

test('menuen spørger formularen, før den skifter side, men kun når der er noget at miste', async () => {
  const w = fakeWindow();
  const stack = createBackStack(w.win);
  const go = () => {};
  assert.equal(stack.askBeforeLeaving(go), false);
  let asked = null;
  const release = stack.add({ kind: 'guard', close: () => {}, leaveTo: (fn) => { asked = fn; } });
  open(stack, 'window', []);
  assert.equal(stack.askBeforeLeaving(go), true);
  assert.equal(asked, go);
  release();
  assert.equal(stack.askBeforeLeaving(go), false);
  await wait(10);
  stack.destroy();
});

test('fra appen til FAQ og videre til ELO går pilen ét skridt tilbage ad gangen', () => {
  const w = fakeWindow('/dashboard/mere');
  const stack = createBackStack(w.win);
  stack.noteLocation('/dashboard/mere', 'POP');
  assert.equal(stack.cameFromApp(), false);
  w.router.push('/faq');
  stack.noteLocation('/faq', 'PUSH');
  assert.equal(stack.cameFromApp(), true);
  w.router.push('/elo');
  stack.noteLocation('/elo', 'PUSH');
  assert.equal(stack.stepsToPreviousPage({ outside: true }), 1);
  // Inde i appen gælder den gamle regel stadig: aldrig tilbage til en side udenfor.
  assert.equal(stack.stepsToPreviousPage(), 0);
  stack.destroy();
});

test('åbner man FAQ fra et link, er der ingen app at gå tilbage til', () => {
  const w = fakeWindow('/faq');
  const stack = createBackStack(w.win);
  stack.noteLocation('/faq', 'POP');
  w.router.push('/elo');
  stack.noteLocation('/elo', 'PUSH');
  assert.equal(stack.cameFromApp(), false);
  stack.destroy();
});
