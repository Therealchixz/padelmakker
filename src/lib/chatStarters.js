/**
 * Forslag til den første besked. De lægges i skrivefeltet, så man selv kan rette dem, før man
 * sender. 8 af 153 spillere havde nogensinde skrevet til en anden (målt 22. dec. 2026).
 */
export function chatStarters(profile) {
  const first = String(profile?.full_name || profile?.name || '').trim().split(/\s+/)[0];
  const hej = first ? `Hej ${first}!` : 'Hej!';
  return [
    `${hej} Har du lyst til at spille padel en dag?`,
    `${hej} Jeg mangler en makker. Hvornår kan du spille?`,
  ];
}
