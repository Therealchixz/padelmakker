import { useState } from 'react';
import { AVAILABILITY, DAYS_OF_WEEK, availabilityLabel } from '../lib/platformConstants';
import { daysLabel, timesLabel } from '../lib/sharedAvailability';
import { AnswerSheet, toggled } from './AnswerList';
import { ChipGroup } from './ChipGroup';

const TIME_OPTIONS = AVAILABILITY.map((a) => ({ value: a, label: availabilityLabel(a) }));
const DAY_OPTIONS = DAYS_OF_WEEK.map((d) => ({ value: d.key, label: d.label }));

/**
 * "Hvornår kan du spille?" er ét svar, og det ligger i profilen (ejeren 16. dec. 2026). Arket åbner
 * dér, hvor man står (Rediger profil, "Besked om nye makkere"), uden at skifte side: et sideskift
 * og et ark på én gang blinker (ejeren 25. dec. 2026).
 *
 * @param {{
 *   availability: string[],
 *   days: string[],
 *   save: (availability: string[], days: string[]) => Promise<void>,
 *   onClose: () => void,
 * }} props
 */
export function WhenSheet({ availability, days, save, onClose }) {
  const [times, setTimes] = useState(availability);
  const [picked, setPicked] = useState(days);
  const changed = timesLabel(times) !== timesLabel(availability) || daysLabel(picked) !== daysLabel(days);
  const submit = async () => {
    await save(times, picked);
    return '';
  };

  return (
    <AnswerSheet title="Hvornår kan du spille?" changed={changed} submit={submit} onClose={onClose}>
      <ChipGroup label="Tider" options={TIME_OPTIONS} selected={times} onPick={(v) => setTimes((t) => toggled(t, v))} />
      <ChipGroup label="Dage" oneRow options={DAY_OPTIONS} selected={picked} onPick={(v) => setPicked((d) => toggled(d, v))} />
    </AnswerSheet>
  );
}
