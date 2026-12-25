import { useState } from 'react';
import { Search } from 'lucide-react';
import { filterRowIsOn, filterRowText } from '../lib/filterRows';
import { AnswerGroup, AnswerRow, AnswerToggle, toggled } from './AnswerList';
import { BottomSheet } from './BottomSheet';
import { ChoiceSheet } from './ChoiceSheet';
import '../styles/filter-ark.css';

/**
 * Filteret til en liste, ens på Kampe og Makkere (ejeren 25. dec. 2026): en linje for hvert valg
 * med det, man har valgt. Et tryk på linjen viser valgene. Valgene virker med det samme, og
 * knappen nederst siger, hvor mange der er tilbage.
 *
 * Rækkerne er beskrevet i lib/filterRows.js.
 *
 * @param {{
 *   open: boolean,
 *   onClose: () => void,
 *   title: string,
 *   rows: import('../lib/filterRows').FilterRow[],
 *   showLabel: string,
 *   empty?: boolean,
 *   onReset: () => void,
 *   search?: { value: string, onChange: (value: string) => void, placeholder: string },
 * }} props showLabel: teksten på knappen, fx "Vis 5 kampe". empty: der er intet at vise.
 */
export function FilterSheet({ open, onClose, title, rows, showLabel, empty = false, onReset, search = undefined }) {
  const [picking, setPicking] = useState('');
  const row = open ? rows.find((r) => r.label === picking) : undefined;
  const isOn = Boolean(search?.value.trim()) || rows.some(filterRowIsOn);

  return (
    <>
      <BottomSheet open={open} onClose={onClose} title={title} className="pm-filter-ark">
        <div className="pm-filter">
          {search ? (
            <div className="pm-filter-soeg">
              <Search size={18} aria-hidden />
              <input
                type="search"
                enterKeyHint="search"
                aria-label="Søg"
                placeholder={search.placeholder}
                value={search.value}
                onChange={(e) => search.onChange(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              />
            </div>
          ) : null}
          <AnswerGroup ariaLabel={title}>
            {rows.map((r) => (typeof r.value === 'boolean' ? (
              <AnswerToggle key={r.label} label={r.label} checked={r.value} onChange={r.onChange} />
            ) : (
              <AnswerRow
                key={r.label}
                label={r.label}
                value={filterRowText(r)}
                quiet={!filterRowIsOn(r)}
                oneLine
                onClick={() => setPicking(r.label)}
              />
            )))}
          </AnswerGroup>
          <div className="pm-filter-knapper">
            <button type="button" className="pm-knap pm-knap--kant" disabled={!isOn} onClick={onReset}>Nulstil</button>
            <button type="button" className="pm-knap" disabled={empty} onClick={onClose}>{showLabel}</button>
          </div>
        </div>
      </BottomSheet>
      <ChoiceSheet
        open={Boolean(row)}
        title={row?.label || ''}
        options={row?.options || []}
        value={row?.value}
        onPick={(v) => row?.onChange(Array.isArray(row.value) ? toggled(row.value, v) : v)}
        onClose={() => setPicking('')}
      />
    </>
  );
}
