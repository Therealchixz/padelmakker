import { IOS_HOME_SCREEN_STEPS } from './iosInstallPrompt.js';

/**
 * Trinnene i rundturen ("Start guide" på Profil): ét sted i appen ad gangen og én kort sætning.
 * Før var der 11 trin, og nogle af dem viste det samme (ejeren 29. dec. 2026: ikke for meget på én gang).
 *
 * @param {{ isMobile: boolean, push: 'ask' | 'install' | null }} props
 *   push: kan telefonen spørges om notifikationer? `install`: iPhone, hvor appen først skal på
 *   hjemmeskærmen. `null`: man har svaret, eller den kan ikke.
 */
export function tourSteps({ isMobile, push }) {
  const menu = (id) => `[data-tour="${isMobile ? 'mobile-tab' : 'tab'}-${id}"]`;
  return [
    {
      id: 'open-matches',
      tab: 'hjem',
      selector: '[data-tour="home-open-matches"]',
      title: 'Kampe på dit niveau',
      description: 'Tryk på en kamp for at se den og melde dig til.',
    },
    {
      id: 'spil',
      tab: 'hjem',
      selector: menu('spil'),
      title: 'Lav din egen kamp',
      description: 'En 2v2-kamp, en Americano/Mexicano eller en liga. Spillere på dit niveau får besked.',
    },
    {
      id: 'kampe',
      tab: 'kampe',
      selector: menu('kampe'),
      title: 'Alle kampe',
      description: 'Se dem dag for dag. Dine egne står under "Mine kampe", og det er også her, du skriver resultatet.',
    },
    {
      id: 'makkere',
      tab: 'makkere',
      selector: menu('makkere'),
      title: 'Find en makker',
      description: 'Spillere i nærheden på dit niveau. Skriv til dem med det samme.',
    },
    {
      id: 'mere',
      tab: 'mere',
      selector: menu('mere'),
      title: 'Din profil',
      description: 'Dine tal, ranglisten og alle indstillinger.',
    },
    {
      id: 'notification-bell',
      tab: 'hjem',
      selector: '[data-tour="notification-bell"]',
      title: 'Klokken',
      description: 'Her står alt det, der sker i dine kampe.',
    },
    push === 'ask' ? {
      id: 'push-notifications',
      tab: 'hjem',
      title: 'Også på telefonen?',
      description: 'Så hører du om dine kampe, selvom appen er lukket.',
      next: 'Ja tak',
    } : null,
    // På iPhone virker det først fra hjemmeskærmen. Før bad guiden om noget, der ikke kunne lade sig gøre.
    push === 'install' ? {
      id: 'push-install',
      tab: 'hjem',
      title: 'Læg appen på hjemmeskærmen',
      description: `Så kan du få notifikationer på telefonen. ${IOS_HOME_SCREEN_STEPS}`,
    } : null,
  ].filter(Boolean);
}
