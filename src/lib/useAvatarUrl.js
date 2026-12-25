import { useCallback, useState } from 'react';
import { isAvatarUrl } from './avatarUpload';

/** Billeder, der ikke kunne hentes, og hvornaar. Efter et minut proeves de igen (nettet kan vaere tilbage). */
const failedAt = new Map();
const RETRY_AFTER_MS = 60_000;

const failedRecently = (url) => {
  const at = failedAt.get(url);
  return at != null && Date.now() - at < RETRY_AFTER_MS;
};

/**
 * Billedets adresse, saa laenge det kan hentes. Ellers '' - saa viser cirklen forbogstaverne i
 * stedet for telefonens "oedelagt billede" (Googles billeder kan fx forsvinde eller blive afvist).
 *
 * @param {unknown} avatar
 * @returns {{ url: string, onError: () => void }}
 */
export function useAvatarUrl(avatar) {
  const url = isAvatarUrl(avatar) ? String(avatar) : '';
  const [failedUrl, setFailedUrl] = useState('');
  const onError = useCallback(() => {
    failedAt.set(url, Date.now());
    setFailedUrl(url);
  }, [url]);
  const failed = Boolean(url) && (failedUrl === url || failedRecently(url));
  return { url: failed ? '' : url, onError };
}
