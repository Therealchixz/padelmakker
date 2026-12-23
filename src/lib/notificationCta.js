import { kampeFocusFooterLabel } from './kampeFocusNavigation.js';

/**
 * Den lille blå tekst under en notifikation ("Se kampen →", "Bekræft kampen →").
 * Bruges både i klokken og på siden Notifikationer, så de siger det samme.
 */
export function notificationCtaLabel(n, clickTarget, kampeTarget) {
  let label;
  if (clickTarget.kind === 'admin') label = n.type === 'result_error_report' ? 'Åbn Admin → Fejl' : 'Åbn Admin → Anmeldelser';
  else if (n.type === 'result_submitted') label = 'Se resultatet';
  else if (clickTarget.kind === 'kampe-list') label = 'Se andre kampe';
  else if (clickTarget.kind === 'messages') label = 'Åbn chatten';
  else if (kampeTarget) label = kampeFocusFooterLabel(kampeTarget.format, n.type);
  else if (clickTarget.kind === 'profile') label = 'Åbn din profil';
  else if (clickTarget.kind === 'proposal-popup') label = 'Bekræft kampen';
  else label = 'Åbn';
  // "Tryk for at åbne chatten" → "Åbn chatten" (bydeform, ikke "Åbne").
  label = label.replace(/^Tryk for at /, '').replace(/\s*→\s*$/, '').replace(/^åbne\b/, 'åbn');
  return label.charAt(0).toUpperCase() + label.slice(1) + ' →';
}
