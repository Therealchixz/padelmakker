import { useEffect, useState } from 'react';

const stamp = () => {
  const now = new Date();
  return `${now.toDateString()} ${now.getHours()}`;
};

/**
 * Skifter, når der kommer en ny time (og dermed en ny dag). Appen kan ligge åben på telefonen
 * natten over, og så må der ikke stadig stå "fredag" og "I dag" om morgenen.
 */
export function useNowHour() {
  const [value, setValue] = useState(stamp);
  useEffect(() => {
    const sync = () => setValue(stamp());
    const timer = setInterval(sync, 60_000);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pageshow', sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, []);
  return value;
}
