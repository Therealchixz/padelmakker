import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { afterSlide, createPageSlide, keepsBottomMenu, pageDepth, slideDirection } from '../../src/lib/pageSlide.js';

const at = (url, state = null) => {
  const [pathname, search = ''] = url.split('?');
  return { pathname: `/dashboard/${pathname}`, search: search ? `?${search}` : '', state };
};
const KAMP = 'kampe/2v2/3f0c1c1e-0000-4000-8000-000000000001';
const LIGA = 'kampe/liga/3f0c1c1e-0000-4000-8000-000000000002';
const HOLD = `${LIGA}/hold/3f0c1c1e-0000-4000-8000-000000000003`;
const PUSH = { action: 'PUSH', delta: 1 };
const REPLACE = { action: 'REPLACE', delta: 0 };
const BACK = { action: 'POP', delta: -1 };
const FORWARD = { action: 'POP', delta: 1 };

test('hvor langt man er inde: bundmenuens sider er 0, undersider mere', () => {
  for (const tab of ['hjem', 'kampe', 'makkere', 'mere', 'kampe?format=liga']) assert.equal(pageDepth(at(tab)), 0, tab);
  for (const sub of [KAMP, LIGA, 'baner', 'ranking', 'profil', 'beskeder', 'notifikationer']) assert.equal(pageDepth(at(sub)), 1, sub);
  assert.equal(pageDepth(at(HOLD)), 2);
  assert.equal(pageDepth(at('kampe', { skaerm: 'opret-padel' })), 1);
  assert.equal(pageDepth(at('profil', { edit: true })), 2);
  assert.equal(pageDepth({ pathname: '/login' }), -1);
});

test('undersider glider ind, og ud igen ved tilbage', () => {
  assert.equal(slideDirection(at('kampe'), at(KAMP), PUSH), 'ind');
  assert.equal(slideDirection(at(KAMP), at('kampe'), BACK), 'ud');
  assert.equal(slideDirection(at(LIGA), at(HOLD), PUSH), 'ind');
  assert.equal(slideDirection(at(HOLD), at(LIGA), BACK), 'ud');
  assert.equal(slideDirection(at('mere'), at('profil', { edit: true }), PUSH), 'ind');
  assert.equal(slideDirection(at('hjem'), at(KAMP), PUSH), 'ind');
  assert.equal(slideDirection(at('kampe'), at(KAMP), FORWARD), 'ind');
  // Hoppet kan være 0, når et vindues skridt er blevet til en side (noticeReplace i backStack.js).
  assert.equal(slideDirection(at(KAMP), at('hjem'), { action: 'POP', delta: 0 }), 'ud');
});

test('fanerne i bundmenuen skifter med det samme', () => {
  const tabs = ['hjem', 'kampe', 'makkere', 'mere'];
  for (const from of [...tabs, KAMP, 'ranking']) {
    for (const to of tabs) assert.equal(slideDirection(at(from), at(to), PUSH), '', `${from} → ${to}`);
  }
  assert.equal(slideDirection(at('makkere'), at('mere', { keepScroll: true }), REPLACE), '');
  assert.equal(slideDirection(at('mere'), at('hjem'), BACK), '');
  // Tilbage fra en fane til den underside, man trykkede på fanen fra.
  assert.equal(slideDirection(at('makkere'), at('ranking'), BACK), '');
});

test('tilbage-pilen på en side åbnet fra et link glider ud, men en omdirigering gør ikke', () => {
  assert.equal(slideDirection(at(KAMP), at('kampe', { keepScroll: true }), REPLACE), 'ud');
  assert.equal(slideDirection(at('liga'), at('kampe?format=liga'), REPLACE), '');
});

test('samme side med et andet filter eller en anden samtale glider ikke', () => {
  assert.equal(slideDirection(at('kampe'), at('kampe?format=liga'), REPLACE), '');
  assert.equal(slideDirection(at('beskeder'), at('beskeder', { pmThread: 'dm:1' }), PUSH), '');
  assert.equal(slideDirection(at('beskeder', { pmThread: 'dm:1' }), at('beskeder'), BACK), '');
});

test('opret glider ind én gang, selv om linket bliver til formularen bagefter', () => {
  const link = at('kampe?create=1&format=americano');
  const form = at('kampe?format=americano', { skaerm: 'opret-americano' });
  assert.equal(slideDirection(at('hjem'), link, REPLACE), 'ind');
  assert.equal(slideDirection(link, form, REPLACE), '');
  assert.equal(slideDirection(form, at('hjem'), BACK), 'ud');
});

test('login og de offentlige sider glider ikke', () => {
  assert.equal(slideDirection({ pathname: '/login' }, at(KAMP), PUSH), '');
  assert.equal(slideDirection(at('mere'), { pathname: '/faq' }, PUSH), '');
});

test('bundmenuen bliver kun stående, når den findes på begge sider', () => {
  assert.equal(keepsBottomMenu(at('mere'), at('ranking')), true);
  assert.equal(keepsBottomMenu(at('kampe'), at(KAMP)), false);
  assert.equal(keepsBottomMenu(at('hjem'), at('kampe?create=1')), false);
  assert.equal(keepsBottomMenu(at('hjem'), at('beskeder', { pmThread: 'dm:1' })), false);
  assert.equal(keepsBottomMenu(at('hjem'), at('beskeder?med=1')), false);
});

function fakeWindow({ phone = true, lessMotion = false, supported = true, hidden = false } = {}) {
  const classes = new Set();
  const listeners = [];
  const slides = [];
  const document = {
    visibilityState: hidden ? 'hidden' : 'visible',
    documentElement: { classList: { add: (c) => classes.add(c), remove: (...c) => c.forEach((x) => classes.delete(x)) } },
    querySelectorAll: () => [],
  };
  if (supported) {
    document.startViewTransition = (update) => {
      let finish;
      const slide = {
        update,
        skipped: false,
        ready: Promise.resolve(),
        updateCallbackDone: Promise.resolve(),
        finished: new Promise((resolve) => { finish = resolve; }),
        skipTransition() { slide.skipped = true; finish(); },
        finish: () => finish(),
      };
      slides.push(slide);
      return slide;
    };
  }
  return {
    document,
    classes,
    slides,
    setTimeout,
    clearTimeout,
    matchMedia: (q) => ({ matches: q.includes('max-width') ? phone : lessMotion }),
    addEventListener: (name, fn) => listeners.push(fn),
    removeEventListener: (name, fn) => listeners.splice(listeners.indexOf(fn), 1),
    pop: (hasUAVisualTransition) => listeners.forEach((fn) => fn({ hasUAVisualTransition })),
    listeners,
  };
}
const ind = (slide) => slide.direction(at('kampe'), at(KAMP), PUSH);
const ud = (slide) => slide.direction(at(KAMP), at('kampe'), BACK);

test('ingen bevægelse på computer, ved "reducer bevægelse", i baggrunden eller i en ældre browser', () => {
  assert.equal(ind(createPageSlide(fakeWindow())), 'ind');
  assert.equal(ind(createPageSlide(fakeWindow({ phone: false }))), '');
  assert.equal(ind(createPageSlide(fakeWindow({ lessMotion: true }))), '');
  assert.equal(ind(createPageSlide(fakeWindow({ hidden: true }))), '');
  assert.equal(ind(createPageSlide(fakeWindow({ supported: false }))), '');
});

test('har telefonen selv vist bevægelsen, vises den ikke igen', () => {
  const win = fakeWindow();
  const slide = createPageSlide(win);
  const stop = slide.listen();
  win.pop(true);
  assert.equal(ud(slide), '');
  win.pop(false);
  assert.equal(ud(slide), 'ud', 'kun det ene skift springes over');
  stop();
  assert.equal(win.listeners.length, 0);
});

test('iPhone: kun appens egen tilbage glider, ikke et træk fra kanten', () => {
  const slide = createPageSlide(fakeWindow(), { ios: true });
  assert.equal(ud(slide), '');
  slide.noteOwnBack();
  assert.equal(ud(slide), 'ud');
  assert.equal(ud(slide), '', 'gælder kun ét skift');
  assert.equal(ind(slide), 'ind');
});

test('klasserne sidder der kun, mens der glides, og siden vises præcis én gang', async () => {
  const win = fakeWindow();
  const slide = createPageSlide(win);
  let shown = 0;
  slide.run('ind', () => { shown += 1; }, { menu: true });
  assert.deepEqual([...win.classes], ['pm-skift-ind', 'pm-skift-menu']);
  win.slides[0].update();
  win.slides[0].update();
  assert.equal(shown, 1);
  win.slides[0].finish();
  await new Promise((resolve) => { setTimeout(resolve, 0); });
  assert.equal(win.classes.size, 0);
});

test('et nyt skift afslutter det gamle, uden at det gamle rydder op efter det nye', async () => {
  const win = fakeWindow();
  const slide = createPageSlide(win);
  slide.run('ind', () => {});
  slide.run('ud', () => {});
  await new Promise((resolve) => { setTimeout(resolve, 0); });
  assert.equal(win.slides[0].skipped, true);
  assert.deepEqual([...win.classes], ['pm-skift-ud']);
  slide.stop();
  assert.equal(win.classes.size, 0);
});

test('kommer browseren aldrig i gang, vises siden alligevel', async () => {
  const win = fakeWindow();
  let shown = 0;
  createPageSlide(win).run('ind', () => { shown += 1; });
  await new Promise((resolve) => { setTimeout(resolve, 650); });
  assert.equal(shown, 1);
  assert.equal(win.slides[0].skipped, true);
});

test('appen bruger routeren med bevægelse, og bevægelsen er kort', async () => {
  const main = await readFile('src/main.jsx', 'utf8');
  assert.match(main, /<AppRouter>/);
  assert.doesNotMatch(main, /<BrowserRouter>/);
  const css = await readFile('src/styles/sideskift.css', 'utf8');
  const times = [...css.matchAll(/--pm-skift-tid: (\d+)ms/g)].map((m) => Number(m[1]));
  assert.deepEqual(times, [250, 200]);
});

test('et vindue, der åbner af sig selv, venter, til siden er gledet på plads', async () => {
  const win = fakeWindow();
  const slide = createPageSlide(win);
  slide.run('ind', () => {});
  let ready = null;
  const waiting = afterSlide().then((inPlace) => { ready = inPlace; });
  win.slides[0].update();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(ready, null);
  win.slides[0].finish();
  await waiting;
  assert.equal(ready, true);
  // Uden et nyt sideskift er der intet at vente på.
  assert.equal(await afterSlide(), true);

  // Går man tilbage, mens siden glider, må vinduet ikke åbne på den side, man kom fra.
  slide.run('ind', () => {});
  const interrupted = afterSlide();
  slide.run('ud', () => {});
  assert.equal(await interrupted, false);
  win.slides[2].finish();
  assert.equal(await afterSlide(), true);
});
