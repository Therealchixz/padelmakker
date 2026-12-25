import { useMemo } from 'react';
import {
  KAMPE_LIST_ELO_BANDS,
  KAMPE_LIST_REGION_OPTIONS,
  defaultKampeListFilter,
  getKampeListLevelBandLabel,
  normalizeKampeListFilter,
} from '../../lib/kampeListFilterCore';
import { COURT_FACILITY_CATALOG } from '../../lib/courtFacilities.jsx';
import { countLabel } from '../../lib/danishCount';
import { filterRowIsOn } from '../../lib/filterRows';
import { FilterSheet } from '../FilterSheet';

/** Ordene efter, hvad listen viser: 2v2 (og "Alle"), Americano/Mexicano eller liga. */
const WORDS = {
  padel: ['kamp', 'kampe'],
  americano: ['turnering', 'turneringer'],
  liga: ['liga', 'ligaer'],
};

const REGION_ROWS = KAMPE_LIST_REGION_OPTIONS.map((r) => ({ value: r.id, label: r.label }));

/** Filteret på Kampe. "Kun mine" er ikke et filter: Mine kampe står øverst på siden (ejeren 16. dec. 2026). */
export function KampeFilterSheet({
  open,
  onClose,
  listFilter,
  onListFilterChange,
  myLevel,
  resultCount,
  format = 'padel',
  facilityOptions = [],
  searchQuery,
  onSearchChange,
  searchPlaceholder,
}) {
  const filter = useMemo(() => normalizeKampeListFilter(listFilter), [listFilter]);
  const [one, many] = WORDS[format];
  const set = (values) => onListFilterChange({ ...filter, ...values });

  const rows = [
    { label: 'Region', value: filter.regionId, options: REGION_ROWS, onChange: (regionId) => set({ regionId }) },
  ];
  if (format === 'padel') {
    rows.push({
      label: 'Niveau',
      value: filter.eloBandId,
      options: KAMPE_LIST_ELO_BANDS.map(({ id, label, delta }) => {
        const range = delta ? getKampeListLevelBandLabel(id, myLevel) : '';
        return { value: id, label: range ? `${label} (${range})` : label, short: range };
      }),
      onChange: (eloBandId) => set({ eloBandId }),
    });
    const facilities = COURT_FACILITY_CATALOG.filter((f) => facilityOptions.includes(f.key));
    if (facilities.length > 0) {
      rows.push({
        label: 'Faciliteter',
        value: filter.facilities,
        any: 'Ligegyldigt',
        options: facilities.map((f) => ({ value: f.key, label: f.label })),
        onChange: (next) => set({ facilities: next }),
      });
    }
    rows.push(
      { label: 'Kun med ledige pladser', value: filter.onlyOpen, onChange: (onlyOpen) => set({ onlyOpen }) },
      { label: 'Kun med booket bane', value: filter.onlyBooked, onChange: (onlyBooked) => set({ onlyBooked }) },
    );
  }

  const narrowed = Boolean(searchQuery.trim()) || rows.some(filterRowIsOn);
  const none = narrowed ? `Ingen ${many} passer` : `Ingen åbne ${many}`;

  return (
    <FilterSheet
      open={open}
      onClose={onClose}
      title={`Filtrér ${many}`}
      rows={rows}
      search={{ value: searchQuery, onChange: onSearchChange, placeholder: searchPlaceholder }}
      showLabel={resultCount === 0 ? none : `Vis ${resultCount == null ? many : countLabel(resultCount, one, many)}`}
      empty={resultCount === 0}
      onReset={() => {
        onListFilterChange(defaultKampeListFilter());
        onSearchChange('');
      }}
    />
  );
}
