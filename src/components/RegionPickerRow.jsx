import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { APP_REGIONS, canonicalAppRegion } from '../lib/appRegions';
import { ChoiceSheet } from './ChoiceSheet';

const REGION_OPTIONS = APP_REGIONS.map((r) => ({ value: r, label: r }));

/**
 * Region som én linje ("Nordjylland ›" + hvem man får besked om), der åbner en liste
 * fra bunden. Før fyldte otte knapper ca. en tredjedel af filtersiderne, selv
 * om man sjældent skifter region.
 */
export function RegionPickerRow({ value, onChange, sheetHint = '', subtitle = '' }) {
  const [open, setOpen] = useState(false);
  const region = canonicalAppRegion(value);

  return (
    <>
      <button
        type="button"
        className="pm-region-row"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`Region: ${region || 'ikke valgt'}. Skift region`}
      >
        <span className="pm-region-row-text">
          <span className="pm-region-row-title">{region || 'Vælg region'}</span>
          {subtitle ? <span className="pm-region-row-sub">{subtitle}</span> : null}
        </span>
        <ChevronRight size={18} aria-hidden className="pm-region-row-chevron" />
      </button>

      <ChoiceSheet
        open={open}
        title="Vælg region"
        hint={sheetHint}
        options={REGION_OPTIONS}
        value={region}
        onPick={onChange}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
