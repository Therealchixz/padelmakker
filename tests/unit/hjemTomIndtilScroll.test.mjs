import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (rel) => readFile(new URL(`../../${rel}`, import.meta.url), 'utf8');

// Ejeren 16. dec. 2026: "Når jeg går ud og ind på hjem så ser den sådan her ud indtil jeg
// begynder at scrolle ned" (toppen af Hjem var tom på iPhone). Siden gled langsomt op
// (global scroll-behavior: smooth), mens den nye side blev bygget.
test('skift mellem sider springer straks til toppen, før skærmen tegnes', async () => {
  const s = await src('src/components/ScrollToTop.jsx');
  assert.match(s, /useLayoutEffect\(\n\s+\(\) => jumpToScroll\(scrollTopFor\(/);
  const memory = await src('src/lib/scrollMemory.js');
  assert.match(memory, /export function jumpToScroll\(y\) \{\n\s+window\.scrollTo\(0, y\);/);
  assert.doesNotMatch(s + memory, /behavior: 'smooth'/);
});

test('ingen global glidende rulning på hele siden', async () => {
  const css = await src('src/responsive.css');
  const html = /\nhtml \{([^}]*)\}/.exec(css);
  assert.ok(html, 'mangler html-reglen');
  assert.doesNotMatch(html[1].replace(/\/\*[\s\S]*?\*\//g, ''), /scroll-behavior:\s*smooth/);
});
