// Ejeren 24. dec. 2026: teksten må ikke være for lille, og appen må ikke føles skaleret op.
// Tekst, man skal læse, er mindst 13, små mærker mindst 12. Kun undtagelserne herunder må være mindre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../../src/', import.meta.url));
const filer = (endelse) =>
  readdirSync(src, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith(endelse))
    .map((f) => join(f.parentPath ?? f.path, f.name));
const udenKommentarer = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

const MAA_VAERE_UNDER_12 = [
  /pm-mobile-bottom-(label|badge)/, // bundmenuen, ligesom i andre apps
  /badge|pm-tab-count|pm-form-result-dot/, // tal og bogstaver i små cirkler
  /pm-avstack|pm-makker-pin/, // initialer i små billeder og på kortet
  /pm-court-/, // den lille tavle med holdene
  /leaflet-control-attribution/, // kortets egen kildeangivelse
  /pm-error-boundary pre/, // fejltekst til udviklere
];

test('ingen tekst i css er under 12px uden for de få undtagelser', () => {
  const forSmaa = [];
  for (const fil of filer('.css')) {
    for (const [, vaelger, regler] of udenKommentarer(readFileSync(fil, 'utf8')).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const str = regler.match(/font-size:\s*([\d.]+)px/);
      if (!str || Number(str[1]) >= 12) continue;
      if (vaelger.split(',').every((v) => MAA_VAERE_UNDER_12.some((r) => r.test(v)))) continue;
      forSmaa.push(`${relative(src, fil)}: ${vaelger.trim()} (${str[1]}px)`);
    }
  }
  assert.deepEqual(forSmaa, []);
});

test('ingen tekst i skærmene er under 12px uden for små runde mærker', () => {
  const forSmaa = [];
  for (const fil of filer('.jsx')) {
    if (fil.includes(`${join(src, 'dev')}`)) continue;
    const linjer = readFileSync(fil, 'utf8').split('\n');
    linjer.forEach((linje, i) => {
      const str = linje.match(/fontSize:\s*['"]?([\d.]+)(px)?['"]?\s*[,}]/);
      if (!str || Number(str[1]) >= 12) return;
      // Et mærke eller en cirkel er rund: 999px eller 50 % lige omkring skriftstørrelsen.
      const omkring = linjer.slice(Math.max(0, i - 12), i + 8).join('\n');
      if (/borderRadius:\s*['"](999px|50%)['"]/.test(omkring)) return;
      forSmaa.push(`${relative(src, fil)}:${i + 1} (${str[1]}px)`);
    });
  }
  assert.deepEqual(forSmaa, []);
});

test('små knapper har en trykflade på mindst 44, uden at de selv fylder mere', () => {
  const variabler = udenKommentarer(readFileSync(join(src, 'styles/variables.css'), 'utf8'));
  const flade = [...variabler.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(
    ([, v, r]) => v.includes('.pm-hit-44::after') && r.includes('max(100%, 44px)'),
  );
  assert.ok(flade, 'den fælles trykflade mangler');
  for (const k of ['.pm-pill-tab--sm', '.pm-kd-slot-action', '.pm-kd-slot-name', '.pm-home-link']) {
    assert.ok(flade[1].includes(`${k}::after`), `${k} mangler trykfladen`);
  }
  const responsiv = udenKommentarer(readFileSync(join(src, 'responsive.css'), 'utf8'));
  const faner = responsiv.match(/\.pm-pill-tab--sm\s*\{([^}]*)\}/)[1];
  assert.match(faner, /min-height:\s*32px/);
  // Fanen klipper ellers sin egen trykflade af.
  assert.match(faner, /overflow:\s*clip visible/);
});
