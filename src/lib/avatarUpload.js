import { supabase } from './supabase';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

/** Et profilbillede vises højst ca. 160 px stort, så 512 px er skarpt på alle skærme. */
const AVATAR_MAX_PX = 512;

const PENDING_KEY = 'pm_pending_avatar';

/** Tæller op, når brugeren vælger om, så et billede, der stadig læses, ikke gemmes bagefter. */
let pendingAvatarSeq = 0;

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image decode failed')); };
    img.src = url;
  });
}

/**
 * Gør et stort billede mindre, før det sendes. Et almindeligt mobilfoto fylder 3-8 MB og
 * blev før afvist (under oprettelsen helt uden besked). Kan browseren ikke læse billedet,
 * returneres det uændret, og de almindelige tjek afgør resten.
 */
export async function shrinkAvatarFile(file) {
  if (!file || !ALLOWED_TYPES.includes(file.type)) return file;
  try {
    const img = await loadImageFromFile(file);
    const longest = Math.max(img.naturalWidth, img.naturalHeight);
    if (!longest) return file;
    if (longest <= AVATAR_MAX_PX && file.size <= MAX_BYTES) return file;
    const scale = Math.min(1, AVATAR_MAX_PX / longest);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    // JPEG kan ikke være gennemsigtig; uden hvid bund bliver gennemsigtige felter sorte.
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.88); });
    if (!blob) return file;
    return new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
  } catch (e) {
    console.warn('Profilbillede kunne ikke gøres mindre:', e?.message || e);
    return file;
  }
}

export function isAvatarUrl(avatar) {
  return typeof avatar === 'string' && /^https?:\/\//i.test(String(avatar).trim());
}

/**
 * Konverterer data-URL (fx fra FileReader) til Blob uden fetch().
 * fetch(data:...) blokeres af CSP connect-src på produktion (Vercel).
 */
function blobFromDataUrl(dataUrl, fallbackMime = 'image/jpeg') {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null;
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return null;
  const header = dataUrl.slice(5, comma);
  const payload = dataUrl.slice(comma + 1);
  const mime = (header.split(';')[0] || '').trim() || fallbackMime;
  const isBase64 = header.split(';').some((p) => p.toLowerCase() === 'base64');
  if (isBase64) {
    const binStr = atob(payload.replace(/\s/g, ''));
    const len = binStr.length;
    const arr = new Uint8Array(len);
    for (let i = 0; i < len; i++) arr[i] = binStr.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }
  try {
    return new Blob([decodeURIComponent(payload)], { type: mime });
  } catch {
    return null;
  }
}

export async function uploadAvatar(userId, originalFile) {
  if (!ALLOWED_TYPES.includes(originalFile.type)) {
    throw new Error('Kun JPG, PNG og WebP billeder er tilladt.');
  }
  const file = await shrinkAvatarFile(originalFile);
  if (file.size > MAX_BYTES) {
    throw new Error('Billedet er for stort — maks 2 MB.');
  }
  const rawExt = file.name.includes('.') ? file.name.split('.').pop() : 'jpg';
  const ext = rawExt.toLowerCase().replace(/[^a-z]/g, '') || 'jpg';
  const path = `${userId}/avatar_${Date.now()}.${ext}`;

  const { error } = await supabase.storage.from('avatars').upload(path, file, {
    contentType: file.type,
  });

  if (error) throw error;

  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  return data.publicUrl;
}


/**
 * Gemmer en avatarfil i sessionStorage som base64, så den kan uploades
 * efter login (undgår sessions-problemer under oprettelse af konto).

 */
export async function savePendingAvatar(originalFile) {
  if (!originalFile) return;
  pendingAvatarSeq += 1;
  const seq = pendingAvatarSeq;
  const file = await shrinkAvatarFile(originalFile);
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (seq !== pendingAvatarSeq) {
        resolve();
        return;
      }
      try {
        let email = '';
        try {
          const prev = sessionStorage.getItem(PENDING_KEY);
          if (prev) {
            const o = JSON.parse(prev);
            if (typeof o.email === 'string') email = o.email;
          }
        } catch {
          /* ignore */
        }
        sessionStorage.setItem(
          PENDING_KEY,
          JSON.stringify({
            dataUrl: reader.result,
            type: file.type,
            name: file.name,
            ...(email ? { email } : {}),
          })
        );
      } catch (e) {
        // sessionStorage fuld — spring over uden fejl
        console.warn('Pending avatar opbevaring fejlede:', e.message);
      }
      resolve();
    };
    reader.onerror = () => resolve();
    reader.readAsDataURL(file);
  });
}

/** Knytter pending-avatar til e-mail så vi ikke uploader til forkert bruger efter login. */
export function tagPendingAvatarEmail(email) {
  const normalized = String(email || '')
    .trim()
    .toLowerCase();
  if (!normalized) return;
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return;
    const o = JSON.parse(raw);
    o.email = normalized;
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(o));
  } catch {
    /* ignore */
  }
}

/** Glem et valgt billede igen (brugeren valgte et ikon i stedet eller annullerede). */
export function clearPendingAvatar() {
  pendingAvatarSeq += 1;
  try {
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    /* ignore */
  }
}

export function hasPendingAvatar() {
  try {

    return Boolean(sessionStorage.getItem(PENDING_KEY));

  } catch {
    return false;
  }
}

/**

 * Uploader en gemt pending-avatar til storage og returnerer URL'en.
 * Rydder sessionStorage uanset om det lykkes.
 */
export async function applyPendingAvatar(userId, userEmail) {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const pendingEmail =
      typeof parsed.email === 'string' ? parsed.email.trim().toLowerCase() : '';
    const authEmail =
      typeof userEmail === 'string' ? userEmail.trim().toLowerCase() : '';
    if (pendingEmail && authEmail && pendingEmail !== authEmail) {
      return null;
    }
    const { dataUrl, type, name } = parsed;
    const blob = blobFromDataUrl(dataUrl, type || 'image/jpeg');
    if (!blob) {
      console.warn('applyPendingAvatar: kunne ikke læse billeddata');
      try {
        sessionStorage.removeItem(PENDING_KEY);
      } catch {
        /* ignore */
      }
      return null;
    }
    sessionStorage.removeItem(PENDING_KEY);
    const file = new File([blob], name || 'avatar.jpg', { type: type || blob.type || 'image/jpeg' });
    return await uploadAvatar(userId, file);
  } catch (e) {
    console.warn('applyPendingAvatar fejlede:', e.message);
    try {
      sessionStorage.removeItem(PENDING_KEY);
    } catch {
      /* ignore */
    }
    return null;
  }
}
