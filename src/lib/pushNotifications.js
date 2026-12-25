import { supabase } from './supabase';
import { withTimeout } from './withTimeout.js';
import { isPushOwner, markPushLoggedOut, markPushOff, markPushOn, pushSyncPlan, readPushOwner } from './pushDevice.js';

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

const subscribeBrowser = (registration) => registration.pushManager.subscribe({
  userVisibleOnly: true,
  applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
});

/** Gem telefonen på den bruger, der er logget ind, også hvis en anden har haft den. */
async function saveSubscription(subscription, userId) {
  const { endpoint, keys } = subscription.toJSON();
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
  });
  if (error) {
    console.warn('[push] Telefonen blev ikke gemt:', error.message || error);
    return false;
  }
  markPushOn(userId);
  return true;
}

/** Tilmeldingen i browseren, hvis der er en. Venter ikke på et baggrundsprogram, der ikke findes. */
async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration();
  return registration ? registration.pushManager.getSubscription() : null;
}

/**
 * Tilmeld denne browser til push-notifikationer.
 * Returnerer 'granted' | 'denied' | 'blocked' | 'unsupported' | 'error' | 'timeout' | 'db_error'.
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
      subscription = await subscribeBrowser(registration);
    } catch {
      return 'blocked'; // browser tillader notifikationer men blokerer push
    }
    return (await saveSubscription(subscription, userId)) ? 'granted' : 'db_error';
  } catch (e) {
    if (e.message === 'timeout') return 'timeout';
    console.warn('[push] subscribeToPush fejl:', e);
    return 'error';
  }
}

/** Slå beskeder fra på denne telefon. */
export async function unsubscribeFromPush() {
  if (!isPushSupported()) return;
  markPushOff();
  try {
    const subscription = await currentSubscription();
    if (!subscription) return;
    const { endpoint } = subscription;
    await subscription.unsubscribe();
    await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
  } catch (e) {
    console.warn('[push] unsubscribeFromPush fejl:', e);
  }
}

/**
 * Kaldes lige før man logger ud: ens beskeder må ikke dukke op på en telefon, en anden bruger bagefter.
 * Logger man selv ind igen, slås de til af sig selv (syncPushSubscription).
 */
export async function releasePushBeforeSignOut(userId) {
  if (!userId || !isPushSupported() || getPushPermission() !== 'granted') return;
  if (!isPushOwner(readPushOwner(), userId)) return;
  syncedFor = null;
  try {
    const subscription = await withTimeout(currentSubscription(), 2000);
    if (!subscription) return;
    markPushLoggedOut(userId);
    const { error } = await withTimeout(
      supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint),
      3000,
    ).catch((err) => ({ error: err }));
    // Uden net kan databasen ikke få det at vide. Så lukkes tilmeldingen på telefonen i stedet.
    if (error) await withTimeout(subscription.unsubscribe(), 2000);
  } catch (e) {
    console.warn('[push] log ud:', e?.message || e);
  }
}

let syncedFor = null;
let syncing = Promise.resolve();

/** Én gang, når appen åbner: passer telefonens tilmelding stadig med den, der er logget ind? */
export function syncPushSubscription(userId) {
  if (!userId || !isPushSupported() || getPushPermission() !== 'granted') return Promise.resolve();
  if (syncedFor === userId) return syncing;
  syncedFor = userId;
  syncing = (async () => {
    try {
      const plan = pushSyncPlan(readPushOwner(), userId);
      if (plan === 'none') return;
      const subscription = await currentSubscription();
      if (plan === 'save') {
        // Telefonen kan selv smide en tilmelding væk. Så laves en ny, for brugeren har sagt ja.
        const registration = await withTimeout(navigator.serviceWorker.ready, 15000);
        await saveSubscription(subscription || await subscribeBrowser(registration), userId);
        return;
      }
      if (!subscription) {
        markPushOff();
        return;
      }
      if (plan === 'check') {
        const { data, error } = await supabase
          .from('push_subscriptions').select('id').eq('endpoint', subscription.endpoint).maybeSingle();
        if (error) return;
        if (data) {
          markPushOn(userId);
          return;
        }
      }
      // Tilhører en anden. Når den lukkes her, sletter serveren den ved næste besked.
      await subscription.unsubscribe();
      markPushOff();
    } catch (e) {
      console.warn('[push] syncPushSubscription:', e?.message || e);
    }
  })();
  return syncing;
}

/** Får netop denne bruger beskeder på denne telefon? */
export async function isPushSubscribed(userId) {
  if (!isPushSupported()) return false;
  try {
    await syncPushSubscription(userId);
    return Boolean(await currentSubscription()) && isPushOwner(readPushOwner(), userId);
  } catch {
    return false;
  }
}
