import { useState } from 'react';
import { ABOUT_TAGS, knownAboutTags } from '../lib/aboutTags';
import { sanitizeText } from '../lib/platformUtils';
import { AnswerWindow, toggled } from './AnswerList';
import { ChipGroup } from './ChipGroup';

/**
 * "Om dig som spiller": korte svar, man trykker på, og en tekst, hvis man har lyst (ejeren 27. dec.
 * 2026). Vinduet åbner dér, hvor man står (Rediger profil og Profil), uden at skifte side.
 *
 * @param {{
 *   tags: string[] | null | undefined,
 *   bio: string | null | undefined,
 *   save: (answer: { about_tags: string[], bio: string }) => Promise<unknown>,
 *   onClose: () => void,
 * }} props
 */
export function AboutWindow({ tags, bio, save, onClose }) {
  const [before] = useState(() => ({ tags: knownAboutTags(tags), bio: bio || '' }));
  const [picked, setPicked] = useState(before.tags);
  const [text, setText] = useState(before.bio);
  const chosen = knownAboutTags(picked);
  const submit = async () => {
    await save({ about_tags: chosen, bio: sanitizeText(text.trim()) });
    return '';
  };
  return (
    <AnswerWindow
      title="Om dig som spiller"
      changed={text !== before.bio || chosen.join() !== before.tags.join()}
      submit={submit}
      onClose={onClose}
    >
      <ChipGroup label="Det passer på mig" hideLabel options={ABOUT_TAGS} selected={picked} onPick={(v) => setPicked((list) => toggled(list, v))} />
      <label>
        <span className="pm-vindue-label">Med dine egne ord</span>
        <textarea className="pm-vindue-field" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
    </AnswerWindow>
  );
}
