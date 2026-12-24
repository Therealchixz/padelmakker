/**
 * Billeder fra en spillet 2v2-kamp (ejeren 23. dec. 2026). Lageret er lukket, så kun kampens
 * spillere, opretteren og admin kan se dem.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fitWithin } from '../../src/lib/imageFile.js';
import { createLinkCache } from '../../src/lib/linkCache.js';

const src = (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8');

test('et stort foto gøres mindre og beholder formen; et lille gøres ikke større', () => {
  assert.deepEqual(fitWithin(4032, 3024, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(fitWithin(3024, 4032, 1600), { width: 1200, height: 1600 });
  assert.deepEqual(fitWithin(800, 600, 1600), { width: 800, height: 600 });
  assert.deepEqual(fitWithin(5000, 1, 1600), { width: 1600, height: 1 });
  assert.equal(fitWithin(0, 0, 1600), null);
});

test('et link huskes, til det er ved at udløbe', () => {
  let clock = 0;
  const links = createLinkCache(60 * 60 * 1000, () => clock);
  assert.equal(links.get('a.jpg'), null);
  links.set('a.jpg', 'https://eksempel/a');
  clock = 54 * 60 * 1000;
  assert.equal(links.get('a.jpg'), 'https://eksempel/a');
  clock = 55 * 60 * 1000;
  assert.equal(links.get('a.jpg'), null);
  links.set('b.jpg', 'https://eksempel/b');
  links.drop('b.jpg');
  assert.equal(links.get('b.jpg'), null);
});

test('billedet tegnes altid om, før det sendes, så sted og telefon ikke følger med', async () => {
  const lib = await src('src/lib/matchPhotos.js');
  assert.match(lib, /const photo = await toPhotoFile\(file\);/);
  assert.match(lib, /\.upload\(path, photo,/);
  assert.doesNotMatch(lib, /\.upload\(path, file,/);
  // Kan det ikke tegnes om, må originalen ikke sendes i stedet.
  assert.match(lib, /if \(!photo\) throw new Error/);
});

test('appen bruger aldrig et offentligt link til kampbilleder', async () => {
  const lib = await src('src/lib/matchPhotos.js');
  assert.doesNotMatch(lib, /getPublicUrl/);
  assert.match(lib, /createSignedUrls\(missing, LINK_SECONDS\)/);
  assert.match(lib, /const LINK_SECONDS = 60 \* 60;/);
});

test('filen slettes før rækken; ellers kan den ikke nås bagefter', async () => {
  const lib = await src('src/lib/matchPhotos.js');
  const body = lib.slice(lib.indexOf('export async function deleteMatchPhoto'), lib.indexOf('async function filePaths'));
  assert.ok(body.indexOf('.remove([photo.storage_path])') < body.indexOf(".from('match_photos').delete()"));
  assert.ok(body.indexOf('.remove(') > 0);
});

test('databasen: lukket lager, og kun spillere, opretter og admin kan se', async () => {
  const name = (await readdir(new URL('../../supabase/migrations/', import.meta.url))).find((f) => f.endsWith('_kampbilleder_private.sql'));
  assert.ok(name);
  const sql = await src(`supabase/migrations/${name}`);
  assert.equal(sql, await src('supabase/sql/kampbilleder_private.sql'));
  assert.match(sql, /SET public = false/);
  assert.match(sql, /split_part\(storage_path, '\/', 1\) = \(SELECT auth\.uid\(\)\)::text/);
  assert.match(sql, /"match_photos_read_participants" ON storage\.objects FOR SELECT TO authenticated/);
  assert.doesNotMatch(sql, /TO (anon|public)\b/);
});

test('billeder vises kun på en spillet kamp og kun til dem, der må se dem', async () => {
  const sheet = await src('src/components/kampe/KampeMatchDetailSheet.jsx');
  assert.match(sheet, /const isPlayed = isFinished \|\| matchResult != null;/);
  assert.match(sheet, /\{isPlayed && \(joined \|\| isCreator \|\| isAdmin\) \? \(\s*<MatchPhotosSection/);
  assert.match(sheet, /canUpload=\{joined\}/);
  const viewer = await src('src/components/kampe/MatchPhotoViewer.jsx');
  assert.match(viewer, /<AppModal/);
  assert.match(viewer, /data-no-swipe-back/);
});

test('admin fjerner billedfilerne, før en kamp eller en spiller slettes', async () => {
  const admin = await src('src/dashboard/AdminTab.jsx');
  const user = admin.slice(admin.indexOf('const confirmDeleteWithPin'), admin.indexOf('const deleteMatch ='));
  // Koden prøves, før et eneste billede røres.
  const order = ['listPlayerPhotoFiles(', "rpc('admin_verify_pin'", 'removeMatchPhotoFiles(', "rpc('admin_delete_user'"].map((t) => user.indexOf(t));
  assert.ok(order.every((n, i) => n > 0 && (i === 0 || n > order[i - 1])), String(order));
  const match = admin.slice(admin.indexOf('const deleteMatch ='));
  assert.ok(match.indexOf('removeMatchPhotoFiles') > 0 && match.indexOf('removeMatchPhotoFiles') < match.indexOf("'admin_delete_match'"));
  const kampe = await src('src/dashboard/KampeTab.jsx');
  assert.ok(kampe.indexOf('.then(removeMatchPhotoFiles)') < kampe.indexOf('rpc("admin_delete_match"'));
});
