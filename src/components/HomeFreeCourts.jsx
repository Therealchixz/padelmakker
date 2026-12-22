import { useMemo, useState } from 'react';
import { nearestCity } from '../lib/padelCities';
import { addDaysYmd, dayPhrase, todayYmd } from '../lib/freeCourts';
import { useFreeCourts } from '../lib/useFreeCourts';
import { FreeCourtsList } from './FreeCourtsList';

/** Fra kl. 21 er aftenen næsten gået, så vises i morgen med det samme. */
const LATE_HOUR = 21;

/**
 * "Ledige baner i aften" på Hjem, til den der ikke har en kamp på vej (ejeren 22. dec. 2026).
 * Højst tre centre omkring spillerens by. Uden by i profilen vises ingenting.
 */
export default function HomeFreeCourts({ user, onSeeAll }) {
  const city = useMemo(() => nearestCity(user?.latitude, user?.longitude), [user?.latitude, user?.longitude]);
  const [date, setDate] = useState(() => {
    const today = todayYmd();
    return new Date().getHours() >= LATE_HOUR ? addDaysYmd(today, 1) : today;
  });
  const { data, loading, failed, retry } = useFreeCourts(city?.slug || null, date);
  if (!city) return null;
  const isToday = date === todayYmd();

  return (
    <section className="pm-home-section" aria-labelledby="pm-home-courts-title">
      <div className="pm-home-section-head">
        <h2 id="pm-home-courts-title" className="pm-home-h">Ledige baner {dayPhrase(date)}</h2>
        <button type="button" className="pm-home-link" onClick={onSeeAll}>Alle baner</button>
      </div>
      <FreeCourtsList
        data={data}
        loading={loading}
        failed={failed}
        onRetry={retry}
        onTomorrow={isToday ? () => setDate(addDaysYmd(todayYmd(), 1)) : null}
        limit={3}
        timesShown={3}
      />
    </section>
  );
}
