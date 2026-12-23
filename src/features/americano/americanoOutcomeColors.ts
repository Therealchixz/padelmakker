/** Fælles farver: sejr (grøn), uafgjort (lys grå), tab (rød) — Americano + profil */
export const americanoOutcomeColors = {
  win: {
    bg: 'var(--pm-americano-win-bg)',
    border: 'var(--pm-americano-win-border)',
    text: 'var(--pm-americano-win-text)',
  },
  tie: {
    bg: 'var(--pm-americano-tie-bg)',
    border: 'var(--pm-americano-tie-border)',
    text: 'var(--pm-americano-tie-text)',
  },
  loss: {
    bg: 'var(--pm-americano-loss-bg)',
    border: 'var(--pm-americano-loss-border)',
    text: 'var(--pm-americano-loss-text)',
  },
  neutral: {
    bg: 'var(--pm-americano-neutral-bg)',
    border: 'var(--pm-americano-neutral-border)',
    text: 'var(--pm-americano-neutral-text)',
  },
} as const
