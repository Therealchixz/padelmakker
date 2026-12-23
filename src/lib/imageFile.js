/**
 * Fælles hjælp til billeder, brugeren vælger: læs filen, og tegn den om til en mindre JPEG.
 * Bruges af profilbilleder og kampbilleder.
 */
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image decode failed')); };
    img.src = url;
  });
}

/** Mål, der passer inden for `maxPx` på den længste led. Et lille billede gøres aldrig større. */
export function fitWithin(width, height, maxPx) {
  const longest = Math.max(width, height);
  if (!longest) return null;
  const scale = Math.min(1, maxPx / longest);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Tegner billedet om til en ny JPEG. Den nye fil har kun selve billedet med: sted, tidspunkt og
 * telefonmodel, som telefonen gemmer i et foto, følger ikke med. Giver null, hvis det ikke kan lade sig gøre.
 */
export async function imageToJpegFile(img, { maxPx, quality, name }) {
  const size = fitWithin(img.naturalWidth, img.naturalHeight, maxPx);
  if (!size) return null;
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // JPEG kan ikke være gennemsigtig; uden hvid bund bliver gennemsigtige felter sorte.
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', quality); });
  if (!blob) return null;
  return new File([blob], name, { type: 'image/jpeg' });
}
