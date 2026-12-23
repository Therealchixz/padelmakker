import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// Ejeren 22. dec. 2026: en tom liste på Kampe er én sætning og én knap, ens på alle faner.
// Der er hverken ikon eller emoji (før stod der bl.a. ⚔️ og 📭).
test('tom-tilstande på Kampe er ens og uden emoji', () => {
  for (const f of ['src/dashboard/KampeTab.jsx', 'src/features/americano/AmericanoTab.tsx', 'src/dashboard/LigaOverview.jsx', 'src/components/kampe/MineKampe.jsx']) {
    const s = read(f);
    assert.match(s, /<EmptyState\b/, f);
    assert.doesNotMatch(s, /pm-state-icon">(⚔️|📭|💬)/u, f);
  }
  const parts = read('src/components/ScreenState.jsx');
  const empty = parts.slice(parts.indexOf('export function EmptyState('), parts.indexOf('export function ErrorState('));
  assert.match(empty, /className="pm-state"/);
  assert.doesNotMatch(empty, /icon|svg/i);
});
