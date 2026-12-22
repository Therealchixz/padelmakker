import { ChevronDown } from 'lucide-react';
import { PADEL_CITIES } from '../lib/padelCities';
import { addDaysYmd, dayPhrase, todayYmd } from '../lib/freeCourts';
import '../styles/free-courts.css';

/**
 * "Hvor vil du spille?" og hvilken dag. Bruges på forsiden og bysiderne. En almindelig
 * liste (select) i stedet for et søgefelt: ét tryk på telefonen og aldrig en ukendt by.
 */
export function CourtFinder({ city, onCityChange, date, onDateChange, children = null, idPrefix = 'pm-finder' }) {
  const today = todayYmd();
  const tomorrow = addDaysYmd(today, 1);
  const otherDay = date !== today && date !== tomorrow;
  const otherLabel = otherDay ? dayPhrase(date, today).replace(/ (\d+)\. .*/, ' $1.') : 'Vælg dag';
  return (
    <div className="pm-finder">
      <div className="pm-finder-field">
        <label htmlFor={`${idPrefix}-by`}>Hvor vil du spille?</label>
        <span className="pm-finder-select">
          <select id={`${idPrefix}-by`} value={city || ''} onChange={(e) => onCityChange(e.target.value)}>
            {city ? null : <option value="">Vælg by</option>}
            {PADEL_CITIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
          <ChevronDown size={18} aria-hidden />
        </span>
      </div>
      <div className="pm-finder-days" role="group" aria-label="Hvilken dag?">
        <button type="button" aria-pressed={date === today} onClick={() => onDateChange(today)}>I aften</button>
        <button type="button" aria-pressed={date === tomorrow} onClick={() => onDateChange(tomorrow)}>I morgen</button>
        <span className={`pm-finder-date${otherDay ? ' is-on' : ''}`}>
          <span aria-hidden="true">{otherLabel}</span>
          <input
            type="date"
            className="pm-date-field__overlay"
            aria-label="Vælg en anden dag"
            value={date}
            min={today}
            max={addDaysYmd(today, 14)}
            onChange={(e) => { if (e.target.value) onDateChange(e.target.value); }}
            onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* åbner selv */ } }}
          />
        </span>
      </div>
      {children}
    </div>
  );
}
