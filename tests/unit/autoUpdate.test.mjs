/**
 * Appen henter selv den nyeste udgave, når man vender tilbage (ejeren 24. dec. 2026), men aldrig
 * midt i noget. Og den, man spiller med, hedder en makker, ikke en ven.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AWAY_MS, startAutoUpdate, versionOf } from '../../src/lib/autoUpdate.js';
import { carryScroll, clearScrollMemory, pickUpScroll, scrollTopFor } from '../../src/lib/scrollMemory.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const page = (n) => `<script type="module" src="/assets/index-${n}.js"></script><link rel="stylesheet" href="/assets/index-${n}.css">`;
/** Flere korte ventetider i stedet for én på 5 ms: på en travl maskine kunne den ene nå at gå først. */
const settle = async () => {
  for (let i = 0; i < 6; i += 1) await new Promise((r) => { setTimeout(r, 1); });
};

/** En lille efterligning af telefonen: appen lægges væk, og man vender tilbage. */
function phone({ live = page('ny'), path = '/dashboard/hjem', fields = [], dialog = null, clear = true, answerMs = 0, store = new Map() } = {}) {
  const on = {};
  const listen = (name, fn) => { (on[name] ||= []).push(fn); };
  const fire = (name, event = {}) => (on[name] || []).forEach((fn) => fn(event));
  const p = { time: 1_000_000, reloads: 0, asked: 0, fire, clear, message: null };
  const doc = {
    visibilityState: 'visible',
    activeElement: null,
    documentElement: { outerHTML: page('gammel') },
    querySelector: () => dialog,
    querySelectorAll: () => fields,
    addEventListener: listen,
    removeEventListener() {},
  };
  const win = {
    document: doc,
    location: { pathname: path, reload: () => { p.reloads += 1; } },
    navigator: { serviceWorker: { addEventListener: (_n, fn) => { p.message = fn; }, removeEventListener() {} } },
    sessionStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    addEventListener: listen,
    removeEventListener() {},
    setTimeout: (fn) => setTimeout(fn, 0),
    fetch: async () => {
      p.asked += 1;
      p.time += answerMs;
      p.during?.();
      if (live === null) throw new TypeError('offline');
      return { ok: true, text: async () => live };
    },
  };
  startAutoUpdate({ win, isClear: () => p.clear, now: () => p.time });
  p.comeBack = async (away = AWAY_MS) => {
    doc.visibilityState = 'hidden';
    fire('visibilitychange');
    p.time += away;
    doc.visibilityState = 'visible';
    fire('visibilitychange');
    await settle();
    return p.reloads;
  };
  return p;
}

test('er der lagt noget nyt ud, starter appen på den nye udgave, når man vender tilbage', async () => {
  assert.equal(await phone().comeBack(), 1);
});

test('er der intet nyt, eller er nettet væk, sker der ingenting', async () => {
  assert.equal(await phone({ live: page('gammel') }).comeBack(), 0);
  assert.equal(await phone({ live: null }).comeBack(), 0);
  assert.equal(await phone({ live: '<h1>Et øjeblik</h1>' }).comeBack(), 0);
});

test('et hurtigt smut ud og ind spørger slet ikke', async () => {
  const p = phone();
  assert.equal(await p.comeBack(5_000), 0);
  assert.equal(p.asked, 0);
});

test('den starter aldrig forfra midt i noget', async () => {
  assert.equal(await phone({ clear: false }).comeBack(), 0, 'et åbent vindue eller en udfyldt formular');
  assert.equal(await phone({ dialog: {} }).comeBack(), 0, 'et vindue, man skal svare på');
  assert.equal(await phone({ fields: [{ type: 'textarea', value: 'Skal vi spille?' }] }).comeBack(), 0, 'en besked, der ikke er sendt');
  assert.equal(await phone({ answerMs: 5_000 }).comeBack(), 0, 'man er begyndt at læse');
  for (const path of ['/login', '/opret', '/opret/bekraeft-telefon', '/profil/fuldfoer']) {
    assert.equal(await phone({ path }).comeBack(), 0, path);
  }
  assert.equal(await phone({ fields: [{ type: 'text', value: '' }, { type: 'checkbox', value: 'on' }] }).comeBack(), 1, 'tomme felter tæller ikke');
});

test('er man begyndt at trykke, venter den til næste gang', async () => {
  const p = phone();
  p.during = () => p.fire('pointerdown');
  assert.equal(await p.comeBack(), 0);
  p.during = undefined;
  assert.equal(await p.comeBack(), 1);
});

test('et billede fra telefonen og et tryk på en notifikation bliver ikke afbrudt', async () => {
  const photo = phone();
  photo.fire('click', { target: { type: 'file' } });
  assert.equal(await photo.comeBack(), 0);
  assert.equal(await photo.comeBack(), 1);

  const push = phone();
  push.during = () => push.message({ data: { type: 'pm-skifter-side' } });
  assert.equal(await push.comeBack(), 0);
  assert.match(read('public/sw.js'), /postMessage\(\{ type: 'pm-skifter-side' \}\);\s*client\.navigate\(url\);/);
});

test('den prøver kun én gang pr. ny udgave, så den ikke kan køre i ring', async () => {
  const store = new Map();
  assert.equal(await phone({ store }).comeBack(), 1);
  assert.equal(await phone({ store }).comeBack(), 0);
});

test('nye filnavne er en ny udgave, og rækkefølgen betyder ikke noget', () => {
  assert.equal(versionOf('/assets/b-1.css /assets/a-1.js /assets/a-1.js'), versionOf('/assets/a-1.js "/assets/b-1.css"'));
  assert.notEqual(versionOf(page('1')), versionOf(page('2')));
  assert.equal(versionOf('<script src="/src/main.jsx"></script>'), '');
});

test('man lander der, hvor man var rullet ned til', () => {
  const kept = new Map();
  const win = {
    history: { state: { key: 'abc' } },
    scrollY: 640.4,
    sessionStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) },
  };
  carryScroll(win);
  clearScrollMemory();
  pickUpScroll(win);
  assert.equal(scrollTopFor({ navigationType: 'POP', key: 'abc', pathname: '/dashboard/kampe' }), 640);
  assert.equal(kept.size, 0);
  clearScrollMemory();
});

test('der står "makker", hvor der før stod "ven"', () => {
  const files = [
    'src/components/opret/OpretKvittering.jsx', 'src/components/kampe/AddGuestModal.jsx', 'src/components/kampe/MatchCourtView.jsx',
    'src/lib/matchLifecycle.js', 'src/dashboard/HomeTab.jsx', 'src/dashboard/MakkereTab.jsx', 'src/dashboard/MereTab.jsx',
    'src/pages/LandingPage.jsx', 'src/pages/FaqPage.jsx', 'src/pages/PrivacyPage.jsx', 'supabase/functions/send-reminders/index.ts',
  ];
  for (const file of files) assert.doesNotMatch(read(file), /\b(en|dine|til|Invitér) ven(ner)?\b/, file);
});
