import { useState } from 'react';

/**
 * Køen bag useSavedChoices. Der gemmes ét valg ad gangen, og altid med alt, hvad der er valgt på
 * siden: ellers ville det andet af to hurtige valg skrive det første over.
 * @param {(chosen: object) => void} onChange
 */
export function createChoiceQueue(onChange) {
  let chosen = {};
  let queue = Promise.resolve();
  const update = (next) => {
    chosen = next;
    onChange(next);
  };
  return {
    /**
     * @param {object} values
     * @param {(chosen: object) => Promise<unknown>} write
     */
    async save(values, write) {
      update({ ...chosen, ...values });
      const run = queue.then(() => write(chosen));
      queue = run.then(() => {}, () => {});
      try {
        await run;
      } catch (e) {
        // Det gamle svar kommer tilbage, medmindre man har valgt noget nyt imens.
        update(Object.fromEntries(Object.entries(chosen).filter(([k, v]) => !(k in values && values[k] === v))));
        throw e;
      }
    },
  };
}

/**
 * Valg, der gemmes med det samme, og som ligger samlet i ét felt i databasen (filtrene for
 * "Besked om nye makkere" og "Besked om nye kampe"). Skærmen viser det nye valg straks.
 *
 * @param {object} stored det, der er gemt
 * @param {(prefs: object, extra: object) => Promise<unknown>} write `extra`: andet, der gemmes
 *   sammen med netop dette valg (fx selve profilens svar)
 * @returns {{ prefs: object, save: (values: object, extra?: object) => Promise<void> }}
 */
export function useSavedChoices(stored, write) {
  const [chosen, setChosen] = useState({});
  const [queue] = useState(() => createChoiceQueue(setChosen));
  return {
    prefs: { ...stored, ...chosen },
    save: (values, extra = {}) => queue.save(values, (all) => write({ ...stored, ...all }, extra)),
  };
}
