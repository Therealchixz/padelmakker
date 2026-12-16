import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// En farve- eller målevariabel, der bruges uden reserveværdi, skal være defineret et sted.
// Ellers forsvinder linjen eller farven stille og roligt (sådan forsvandt Liga-tabellernes
// linjer, og tomme holdpladser fik en tyk mørk stiplet kant, fordi --pm-border-soft manglede).

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(css|jsx?|tsx?)$/.test(name)) out.push(full);
  }
  return out;
}

test('alle --pm-variabler, der bruges uden reserveværdi, er defineret', () => {
  const files = walk('src');
  const defined = new Set();
  const usedWithoutFallback = new Map();
  for (const file of [...files, 'index.html', 'public/theme-init.js']) {
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const m of text.matchAll(/(--pm-[a-zA-Z0-9-]+)\s*:/g)) defined.add(m[1]);
    for (const m of text.matchAll(/['"](--pm-[a-zA-Z0-9-]+)['"]\s*[:\],]/g)) defined.add(m[1]);
    for (const m of text.matchAll(/var\((--pm-[a-zA-Z0-9-]+)\s*\)/g)) {
      if (!usedWithoutFallback.has(m[1])) usedWithoutFallback.set(m[1], file);
    }
  }
  const missing = [...usedWithoutFallback.entries()].filter(([name]) => !defined.has(name));
  assert.deepEqual(missing, [], `Udefinerede variabler: ${missing.map(([n, f]) => `${n} (${f})`).join(', ')}`);
});
