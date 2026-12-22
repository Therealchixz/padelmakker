/**
 * Skal appens egne sider hentes, allerede mens vi tjekker, om man er logget ind? Ja, når
 * man åbner en side i appen, eller åbner forsiden og var logget ind sidst. Så kommer
 * Hjem frem med det samme i stedet for efter endnu en ventetid.
 */
export function shouldPreloadApp(pathname, storageKeys = []) {
  const path = String(pathname || '');
  if (path === '/dashboard' || path.startsWith('/dashboard/')) return true;
  if (path !== '/' && path !== '/login') return false;
  return storageKeys.some((key) => /^sb-.+-auth-token(\.\d+)?$/.test(String(key)));
}

export function readStorageKeys() {
  try {
    return Object.keys(window.localStorage);
  } catch {
    return []; // lageret kan være blokeret
  }
}
