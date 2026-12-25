/**
 * Har man ikke lagt et billede op hos Google, laver Google selv ét: et hvidt bogstav på en flad
 * farve. Adressen ligner et rigtigt billede, så det stod med ét bogstav mellem appens egne to
 * ("Hvorfor er der nogle der har 1 bogstav i deres billede og en har 2?", ejeren 25. dec. 2026).
 * Målt på de 42 Google-billeder i appen: bogstaverne er mindst 91 % én farve og resten en blanding
 * af den og hvid. Det nærmeste rigtige billede var 67 % én farve.
 */
const SIZE = 48;
const near = (a, b, by) => Math.abs(a - b) <= by;

/** @param {ArrayLike<number>} rgba Billedets punkter, fire tal for hvert (som fra et lærred). */
export function looksLikeLetterPicture(rgba) {
  const total = Math.floor(rgba.length / 4);
  if (!total) return false;
  const bg = [rgba[0], rgba[1], rgba[2]];
  // Hvid bund ligner bogstavet selv, så her kan der ikke kendes forskel.
  if (Math.min(...bg) > 235) return false;
  let flat = 0;
  let white = 0;
  let other = 0;
  // Den kanal, der er længst fra hvid, siger, hvor meget hvidt der er blandet i.
  const widest = bg.indexOf(Math.min(...bg));
  for (let i = 0; i < total * 4; i += 4) {
    const px = [rgba[i], rgba[i + 1], rgba[i + 2]];
    if (px.every((v, c) => near(v, bg[c], 10))) { flat += 1; continue; }
    const mix = (px[widest] - bg[widest]) / (255 - bg[widest]);
    if (!px.every((v, c) => near(v, bg[c] + mix * (255 - bg[c]), 16))) other += 1;
    else if (mix > 0.9) white += 1;
  }
  return flat / total >= 0.85 && white / total >= 0.005 && other / total <= 0.01;
}

/** Adressen på det rigtige billede fra Google, eller null, når det bare er et bogstav. */
export async function googlePhotoOrNull(url) {
  if (!url) return null;
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, SIZE, SIZE);
    return looksLikeLetterPicture(ctx.getImageData(0, 0, SIZE, SIZE).data) ? null : url;
  } catch (e) {
    // Hellere et bogstav for meget end et rigtigt billede for lidt.
    console.warn('Google-billedet kunne ikke tjekkes:', e?.message || e);
    return url;
  }
}
