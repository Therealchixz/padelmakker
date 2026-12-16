/** Kampe-formatter som understøtter ?format= & ?focus= deep links fra notifikationer. */
export const KAMPE_FORMAT_PADEL = 'padel';
export const KAMPE_FORMAT_AMERICANO = 'americano';
export const KAMPE_FORMAT_LIGA = 'liga';

const VALID_FORMATS = new Set([KAMPE_FORMAT_PADEL, KAMPE_FORMAT_AMERICANO, KAMPE_FORMAT_LIGA]);

export function normalizeKampeFormat(raw) {
  const f = String(raw || KAMPE_FORMAT_PADEL).toLowerCase();
  return VALID_FORMATS.has(f) ? f : KAMPE_FORMAT_PADEL;
}

export function parseKampeFocusFromSearch(search) {
  const params = new URLSearchParams(search || '');
  return {
    format: normalizeKampeFormat(params.get('format')),
    focusId: params.get('focus') ? String(params.get('focus')) : null,
    openChat: params.get('chat') === '1',
  };
}

export { buildKampeDetailPathFromFormat as buildKampeFocusPath } from './kampeDetailRoutes.js';

export function kampeFocusOpensChat(notifType) {
  const type = String(notifType || '').toLowerCase();
  return type === 'match_chat' || type === 'match_chat_group';
}

/** Hvor en notifikation skal åbne i Kampe (eller null hvis ikke klikbar). */
export function notificationKampeTarget(notif) {
  if (!notif) return null;
  const entityType = String(notif.entity_type || '').toLowerCase();
  const entityId = notif.entity_id ? String(notif.entity_id) : null;
  if (entityType === KAMPE_FORMAT_AMERICANO && entityId) {
    return { format: KAMPE_FORMAT_AMERICANO, focusId: entityId };
  }
  // Liga-notifikationer gemmes med entity_type 'league' (og enkelte 'liga')
  if ((entityType === KAMPE_FORMAT_LIGA || entityType === 'league') && entityId) {
    return { format: KAMPE_FORMAT_LIGA, focusId: entityId };
  }
  if (notif.match_id) {
    return { format: KAMPE_FORMAT_PADEL, focusId: String(notif.match_id) };
  }
  return null;
}

export function kampeFocusFooterLabel(format, notifType) {
  const type = String(notifType || '').toLowerCase();
  // Et tryk åbner selve turneringen eller ligaen, så teksten siger netop det.
  if (format === KAMPE_FORMAT_AMERICANO) return 'Tryk for at åbne turneringen →';
  if (format === KAMPE_FORMAT_LIGA) return 'Tryk for at åbne ligaen →';
  if (kampeFocusOpensChat(type)) return 'Tryk for at åbne chatten →';
  return 'Tryk for at gå til kampen →';
}
