/** Varighed af admin PIN-session efter godkendt kode (minutter). */
export const ADMIN_PIN_SESSION_MINUTES = 30;

/** Maks som klienten må anmode om — serveren håndhæver samme loft i SQL. */
export const ADMIN_PIN_SESSION_MAX_MINUTES = 60;

/** Koden er præcis 6 tal; alt andet, der skrives eller indsættes, falder væk. */
export function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 6);
}
