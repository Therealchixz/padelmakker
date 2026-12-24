/**
 * Kald til databasens egne funktioner, som tåler dårligt net: der ventes ikke for evigt, et kort hul
 * i nettet klares af sig selv, og fejlen har en tekst, man kan vise. Bruges til Americano/Mexicano,
 * liga og 2v2, hvor databasen gør hver ting i ét hug og tåler, at der trykkes to gange.
 */
import { withTimeout } from './withTimeout.js';

const WAIT_MS = 15000;
export const NO_NET = 'Der er ikke hul igennem til nettet. Prøv igen.';

/** Er det kun nettet, der driller? Så er det værd at prøve igen. */
export const isNetError = (error) => /timeout|failed to fetch|networkerror|network request|load failed|fetch failed/i.test(String(error?.message || error));

/** Et kort hul i nettet, eller to telefoner, der gemte i samme øjeblik. Så prøves der én gang til af sig selv. */
const isBlip = (error) => (isNetError(error) && !/timeout/i.test(String(error?.message))) || ['40P01', '40001'].includes(error?.code);

/** @param {string} label til loggen @param {Record<string, string>} errors databasens ord → dansk tekst */
export function rpcRunner(label, errors) {
  /** Fejlen med en tekst, man kan vise. `code` er databasens ord for den, eller 'net'. */
  function runError(code, fallback) {
    const error = new Error(code === 'net' ? NO_NET : errors[code] || fallback);
    error.code = code;
    return error;
  }

  async function send(request, fallback) {
    let res;
    try {
      res = await withTimeout(request, WAIT_MS);
      if (res.error) throw res.error;
    } catch (e) {
      console.warn(`${label}:`, e?.message || e);
      throw Object.assign(runError(isNetError(e) ? 'net' : '', fallback), { again: isBlip(e) });
    }
    return res.data;
  }

  async function call(client, name, args, fallback) {
    let data;
    try {
      data = await send(client.rpc(name, args), fallback);
    } catch (e) {
      if (!e.again) throw e;
      await new Promise((resolve) => { setTimeout(resolve, 700); });
      data = await send(client.rpc(name, args), fallback);
    }
    if (!data?.success) throw runError(data?.error || '', data?.message || fallback);
    return data;
  }

  return { send, call, runError };
}
