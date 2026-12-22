import { useCallback, useState } from 'react';
import { MESSAGE_CACHE_BY_THREAD, setMessageThreadCache } from './chatCacheUtils.js';

const NONE = [];

function readThread(threadKey) {
  const entry = threadKey ? MESSAGE_CACHE_BY_THREAD.get(threadKey) : null;
  return { messages: entry?.messages || NONE, loaded: entry?.ok === true };
}

/**
 * Beskederne i den åbne samtale. De ligger i det fælles lager, så en samtale, man har åbnet
 * før, vises med det samme, og et svar, der kommer efter man har skiftet samtale, lander i den
 * rigtige. Før kunne en besked dukke op i den forkerte samtale, og en samtale, der blev lukket,
 * før den var hentet, åbnede tom næste gang.
 *
 * `update(key, fn)` ændrer listen. `loaded` sættes først, når serveren har svaret.
 */
export function useChatThread(threadKey) {
  const [held, setHeld] = useState(() => ({ key: threadKey, ...readThread(threadKey) }));
  let shown = held;
  if (held.key !== threadKey) {
    shown = { key: threadKey, ...readThread(threadKey) };
    setHeld(shown);
  }

  const update = useCallback((key, change, { loaded = false } = {}) => {
    if (!key) return;
    const before = readThread(key);
    const entry = MESSAGE_CACHE_BY_THREAD.get(key);
    const messages = change(before.messages);
    const isLoaded = loaded || before.loaded;
    setMessageThreadCache(key, messages, { ok: isLoaded, at: loaded ? Date.now() : entry?.at ?? 0 });
    setHeld((prev) => (prev.key === key ? { key, messages, loaded: isLoaded } : prev));
  }, []);

  /** Vis det, der ligger i lageret nu (fx efter en stille hentning). */
  const sync = useCallback((key) => {
    setHeld((prev) => (prev.key === key ? { key, ...readThread(key) } : prev));
  }, []);

  return { messages: shown.messages, loaded: shown.loaded, update, sync };
}
