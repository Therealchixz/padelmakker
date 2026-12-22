/**
 * Beskeder, der er på vej. En besked vises i samtalen i samme øjeblik, man trykker send, og
 * bliver til den rigtige, når serveren har svaret. Før ventede man på serveren, og på iPhone
 * lukkede tastaturet for hver besked (ejeren 22. dec. 2026).
 *
 * Alle funktioner tager en liste og giver en ny. `clientKey` følger beskeden hele vejen, så
 * den ikke blinker, når den skifter fra "på vej" til sendt.
 */
let seq = 0;

export function createPendingMessage({ senderId, content, messageType = 'text', payload = null, ...rest }, now = Date.now()) {
  seq += 1;
  const id = `paa-vej-${now}-${seq}`;
  return {
    ...rest,
    id,
    clientKey: id,
    sender_id: senderId,
    content,
    created_at: new Date(now).toISOString(),
    is_read: false,
    message_type: messageType,
    payload,
    reaction: null,
    sendState: 'sending',
  };
}

export function isUnsent(message) {
  return Boolean(message?.sendState);
}

const sameContent = (a, b) =>
  String(a.sender_id) === String(b.sender_id)
  && (a.message_type || 'text') === (b.message_type || 'text')
  && String(a.content || '').trim() === String(b.content || '').trim();

/**
 * En rigtig besked fra serveren. `pendingId` er den midlertidige, den svarer til. Kommer
 * beskeden den anden vej (live, før svaret), findes den midlertidige på indholdet.
 */
export function receiveMessage(list, message, pendingId = null) {
  if (!message?.id) return list;
  const known = list.findIndex((m) => m.id === message.id);
  const pending = pendingId
    ? list.findIndex((m) => m.id === pendingId)
    : list.findIndex((m) => m.sendState === 'sending' && sameContent(m, message));
  if (known >= 0) {
    const merged = list.map((m, i) => (i === known ? { ...m, ...message } : m));
    return pendingId && pending >= 0 ? merged.filter((_, i) => i !== pending) : merged;
  }
  if (pending >= 0) {
    return list.map((m, i) => (i === pending ? { ...message, clientKey: m.clientKey } : m));
  }
  return [...list, message];
}

export function markUnsent(list, pendingId, sendState) {
  return list.map((m) => (m.id === pendingId ? { ...m, sendState } : m));
}

export function removeMessage(list, id) {
  return list.filter((m) => m.id !== id);
}

/** Frisk liste fra serveren, uden at tabe det, der er på vej, eller som kom ind imens. */
export function mergeFetched(list, fetched) {
  const byId = new Map(list.map((m) => [m.id, m]));
  const fresh = fetched.map((m) => {
    const clientKey = byId.get(m.id)?.clientKey;
    return clientKey ? { ...m, clientKey } : m;
  });
  const freshIds = new Set(fetched.map((m) => m.id));
  const newest = fetched.length ? new Date(fetched[fetched.length - 1].created_at).getTime() : 0;
  const claimed = new Set();
  const extra = list.filter((m) => {
    if (freshIds.has(m.id)) return false;
    if (!isUnsent(m)) return new Date(m.created_at).getTime() > newest;
    if (m.sendState !== 'sending') return true;
    // Er den nået frem, mens vi hentede, står den allerede på listen.
    const arrived = fetched.find((f) => !byId.has(f.id) && !claimed.has(f.id) && sameContent(f, m));
    if (arrived) claimed.add(arrived.id);
    return !arrived;
  });
  return extra.length ? [...fresh, ...extra] : fresh;
}
