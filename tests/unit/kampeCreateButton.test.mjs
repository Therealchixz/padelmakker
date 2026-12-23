/**
 * (16. dec. 2026: "+ Opret" er fjernet fra Kampe; Spil i bundmenuen opretter kampe.
 * Guiden aabnes stadig fra fx Mine kampe og tom-tilstanden, saa de to sidste tests gaelder.)
 *
 * Plusset paa Kampe-fanen dukkede op forsinket: knappen var slet ikke i DOM'en
 * mens kampene blev hentet, og poppede ind naar de ankom.
 *
 * Aarsagen var to gates der pegede paa hinanden:
 *   - onCreate var undefined mens loadingMatches var true, og
 *     KampeRedesignToolbar rendrer `{onCreate ? <button> : null}`
 *   - hele blokken med opret-guiden var gated paa (!loadingMatches || matches.length)
 *     saa selv et klik ville ikke have vist noget
 *
 * At oprette en kamp kraever ikke at listen er hentet. Begge gates er loesnet,
 * og testen her holder dem loesnet.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const kampe = readFileSync(join(root, 'src/dashboard/KampeTab.jsx'), 'utf8');
const toolbar = readFileSync(join(root, 'src/components/kampe/KampeRedesignToolbar.jsx'), 'utf8');

test('"+ Opret" er væk fra Kampe; Spil i bundmenuen opretter kampe', () => {
  // Ejeren 16. dec. 2026: to knapper til det samme var forvirrende. Baner står i stedet.
  assert.doesNotMatch(kampe, /handleToolbarCreate/);
  assert.doesNotMatch(toolbar, /onCreate/);
  assert.match(toolbar, /actions=\{onCourts \? \(/);
});

test('guiden kan vises mens listen stadig hentes', () => {
  assert.match(
    kampe,
    /\{kampeFormat === "padel" && showCreatePanel \? \(\s*<CreateMatchForm/,
    'opret-guiden er igen gated paa at kampene er hentet - et klik paa plusset ville vise ingenting',
  );
  // Formularen er sit eget skridt i historikken, så den kan ikke ligge oven på en kamp.
  assert.match(kampe, /const showCreatePanel = showCreate \|\| showAmericanoCreate \|\| showLigaCreate;/);
  assert.match(kampe, /const showCreate = screen === `opret-\$\{KAMPE_FORMAT_PADEL\}`;/);
});

test('skelettet viger for guiden', () => {
  // Skelettet hoerer til listen, og listen vises ikke, mens guiden er aaben.
  assert.match(kampe, /const showPadelList = kampeFormat === "padel" && !isMine && !isOnKampeDetailPage && !showCreatePanel;/);
  assert.match(kampe, /\{showPadelList && !listFailed && !showLiveList \? \(/);
});

