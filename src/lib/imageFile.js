/**
 * Fælles hjælp til billeder, brugeren vælger: læs filen, og tegn den om til en mindre JPEG.
 * Bruges af profilbilleder og kampbilleder.
 */
import { drawBox, edgeColor } from './avatarCrop.js';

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

/** Et tomt lærred med en bund. JPEG kan ikke være gennemsigtig; uden bund bliver gennemsigtige felter sorte. */
function canvasWith(width, height, background = 'white') {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}

async function canvasToJpegFile(canvas, { quality, name }) {
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', quality); });
  return blob ? new File([blob], name, { type: 'image/jpeg' }) : null;
}

/**
 * Tegner billedet om til en ny JPEG. Den nye fil har kun selve billedet med: sted, tidspunkt og
 * telefonmodel, som telefonen gemmer i et foto, følger ikke med. Giver null, hvis det ikke kan lade sig gøre.
 */
export async function imageToJpegFile(img, { maxPx, quality, name }) {
  const size = fitWithin(img.naturalWidth, img.naturalHeight, maxPx);
  const paper = size && canvasWith(size.width, size.height);
  if (!paper) return null;
  paper.ctx.drawImage(img, 0, 0, size.width, size.height);
  return canvasToJpegFile(paper.canvas, { quality, name });
}

/** Farven langs billedets kant, til den plads, billedet ikke selv fylder. */
export function imageEdgeColor(img) {
  const size = 24;
  const paper = canvasWith(size, size);
  if (!paper) return 'white';
  paper.ctx.drawImage(img, 0, 0, size, size);
  return edgeColor(paper.ctx.getImageData(0, 0, size, size).data, size);
}

/** Det udsnit, man har valgt under "Tilpas billedet", som et kvadrat med siden `px`. */
export async function cropToJpegFile(img, view, { px, quality, name, background }) {
  const paper = canvasWith(px, px, background);
  if (!paper) return null;
  const box = drawBox({ width: img.naturalWidth, height: img.naturalHeight }, view, px);
  paper.ctx.imageSmoothingQuality = 'high';
  paper.ctx.drawImage(img, box.left, box.top, box.width, box.height);
  return canvasToJpegFile(paper.canvas, { quality, name });
}
