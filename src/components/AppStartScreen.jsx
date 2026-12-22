/**
 * Startbilledet. Det samme bruges, mens vi tjekker, om man er logget ind, og mens appens
 * kode hentes, så man ser ét roligt billede og ikke to forskellige efter hinanden.
 */
export function AppStartScreen() {
  return (
    <div className="pm-app-start" role="status">
      <div className="pm-spinner" />
      <p>Indlæser PadelMakker…</p>
    </div>
  );
}
