import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const files = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? files(p) : [p];
});

test('faner i en rund kasse brydes aldrig over flere linjer (ejeren 24. dec. 2026)', () => {
  const src = new URL('../../src', import.meta.url).pathname;
  const hits = files(src).filter((p) => /\.(jsx|tsx|css)$/.test(p) && readFileSync(p, 'utf8').includes('pm-pill-tabs--wrap'));
  assert.deepEqual(hits, []);
});

test('"Besked om …" er den samme liste med svar som Rediger profil (ejeren 24. dec. 2026)', () => {
  for (const p of ['ProfileEditPage', 'MakkerSearchFilterPage', 'MatchSearchFilterPage']) {
    const page = read(`src/dashboard/${p}.jsx`);
    assert.match(page, /from '\.\.\/components\/AnswerList'/, p);
    assert.match(page, /<AnswerRow /, p);
    assert.match(page, /<ChoiceSheet/, p);
    assert.match(p === 'ProfileEditPage' ? read('src/components/WhenSheet.jsx') : page, /<ChipGroup/, p);
    assert.doesNotMatch(page, /<PillTabs|<Btn\b/, p);
  }
});

test('et valgt svar er markeret, så appen spørger, før ændringer går tabt', () => {
  assert.match(read('src/components/ChipGroup.jsx'), /aria-pressed=\{active\}/);
  assert.match(read('src/lib/useCloseOnBack.js'), /\[aria-pressed\]/);
});
