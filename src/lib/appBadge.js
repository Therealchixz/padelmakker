/**
 * Tallet på appens ikon: ulæste notifikationer plus ulæste beskeder fra andre spillere.
 * Serveren sætter det samme tal, når der kommer noget til telefonen (claim_push_outbox).
 */
const counts = { notifications: null, messages: 0 };

/** @param {'notifications' | 'messages'} part @param {number} count */
export function setAppBadgePart(part, count) {
  counts[part] = Math.max(0, Number(count) || 0);
  // Klokken er ikke på alle sider. Før den har talt, må tallet på ikonet ikke forsvinde.
  if (counts.notifications === null) return;
  if (typeof navigator === 'undefined' || !('setAppBadge' in navigator)) return;
  const total = counts.notifications + counts.messages;
  const done = total > 0 ? navigator.setAppBadge(total) : navigator.clearAppBadge();
  done?.catch?.(() => {});
}
