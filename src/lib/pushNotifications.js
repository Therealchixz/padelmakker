import { supabase } from './supabase';

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || '';

/** Konverter base64url-streng til Uint8Array (kræves af pushManager.subscribe) */
function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** Er push understøttet i denne browser? */
export function isPushSupported() {
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    Boolean(VAPID_PUBLIC_KEY)
  );
}

/** Hent nuværende push-tilladelse ('granted' | 'denied' | 'default') */
export function getPushPermission() {
  return Notification.permission;
}

/** Giver fejlen 'timeout', hvis browseren ikke svarer inden for fristen. */
function withTimeout(promise, ms) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

/**
 * Tilmeld denne browser til push-notifikationer.
 * Returnerer 'granted' | 'denied' | 'blocked' | 'unsupported' | 'error' | 'timeout'.
 * DB-gemning fejler stille — browser-subscription er sandheden.
 */
export async function subscribeToPush(userId) {
  if (!isPushSupported()) return 'unsupported';

  try {
    // Spørg først: iPhone viser kun spørgsmålet lige efter et tryk, så intet må vente foran.
    // Folk skal have tid til at læse det. Fristen er kun til browsere, der aldrig svarer (Brave).
    const permission = await withTimeout(Notification.requestPermission(), 60000);
    if (permission !== 'granted') return permission; // 'denied' eller 'default'

    // iOS PWA: SW skal være registreret og controlling før subscribe virker.
    if (typeof navigator.serviceWorker.register === 'function') {
      await navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    // `ready` svarer aldrig, hvis registreringen fejlede. Uden fristen stod knappen på "Vent…".
    const registration = await withTimeout(navigator.serviceWorker.ready, 15000);

    // Brave/Firefox kan blokere subscribe() selv efter permission er 'granted'
    let subscription;
    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    } catch {
      return 'blocked'; // browser tillader notifikationer men blokerer push
    }

    const { endpoint, keys } = subscription.toJSON();
    const { error: upsertError } = await supabase.from('push_subscriptions').upsert(
      { user_id: userId, endpoint, p256dh: keys.p256dh, auth: keys.auth },
      { onConflict: 'endpoint' },
    );
    if (upsertError) {
      console.warn('[push] Kunne ikke gemme subscription i DB:', upsertError.message || upsertError);
      return 'db_error';
    }

    return 'granted';
  } catch (e) {
    if (e.message === 'timeout') return 'timeout';
    console.warn('[push] subscribeToPush fejl:', e);
    return 'error';
  }
}

/**
 * Afmeld push-notifikationer for denne browser.
 * Sletter subscription fra databasen.
 */
export async function unsubscribeFromPush() {
  if (!isPushSupported()) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return;

    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
  } catch (e) {
    console.warn('[push] unsubscribeFromPush fejl:', e);
  }
}

/**
 * Er denne browser allerede tilmeldt?
 * Tjekker browser-siden (ikke DB) — hurtigst og mest præcis.
 */
export async function isPushSubscribed() {
  if (!isPushSupported()) return false;
  try {
    const registration = await navigator.serviceWorker.ready;
    const sub = await registration.pushManager.getSubscription();
    return Boolean(sub);
  } catch {
    return false;
  }
}
