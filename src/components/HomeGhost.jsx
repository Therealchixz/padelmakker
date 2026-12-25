/** Så høje er kortene med spillere på Hjem. Pladsen holdes, mens de hentes. */
export const HOME_MAKKERE_HEIGHT = 184;

/** Holder pladsen, til Hjem ved, hvad der skal stå. Før kom delene én ad gangen, og siden hoppede. */
export function HomeGhost({ blocks }) {
  return blocks.map((height, i) => (
    <div key={i} className="pm-home-ghost" aria-hidden="true">
      <span className="pm-home-ghost-title" />
      <span className="pm-home-ghost-card" style={{ height }} />
    </div>
  ));
}
