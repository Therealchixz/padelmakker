import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, MapPin, Search, X } from 'lucide-react';
import { theme, btn, tag } from '../lib/platformTheme';
import { BANER_REGION_SUBTITLE } from '../lib/banerRegions';
import { BANER_VENUES, copenhagenDateYmd, filterGroupedBanerVenuesBySearch, groupBanerVenuesByRegion } from '../lib/banerVenues';
import { venueBookingUrl, venueDisplayAddress, venueDisplayName, venueShowsTimes } from '../lib/venueSlots';
import { BanerVenueLocation } from '../components/BanerVenueLocation';
import { VenueSchedule } from '../components/VenueSchedule';
import { CourtFacilitiesGrid } from '../lib/courtFacilities';
import { ScreenHeader } from '../components/ScreenHeader';
import { EmptyState, HelpBox } from '../components/ScreenState';

export function BanerTab() {
  const venueGroups = useMemo(() => groupBanerVenuesByRegion(), []);
  const [expandedVenueId, setExpandedVenueId] = useState(/** @type {string | null} */ (null));
  const [venueSearch, setVenueSearch] = useState('');
  const filteredVenueGroups = useMemo(
    () => {
      // Skriver man (eller kommer man fra et link med) et centers fulde navn, vises kun det.
      const q = venueSearch.trim().toLowerCase();
      const exact = venueGroups
        .map((g) => ({ ...g, venues: g.venues.filter((v) => venueDisplayName(v).toLowerCase() === q) }))
        .filter((g) => g.venues.length > 0);
      return exact.length ? exact : filterGroupedBanerVenuesBySearch(venueGroups, venueSearch);
    },
    [venueGroups, venueSearch]
  );
  const totalVenueCount = useMemo(
    () => venueGroups.reduce((n, g) => n + g.venues.length, 0),
    [venueGroups]
  );
  const filteredVenueCount = useMemo(
    () => filteredVenueGroups.reduce((n, g) => n + g.venues.length, 0),
    [filteredVenueGroups]
  );

  /** Kun render centre når region-fold er åben (performance ved 200+ centre). */
  const [expandedRegions, setExpandedRegions] = useState(() => new Set());

  useEffect(() => {
    const q = venueSearch.trim();
    if (!q) {
      setExpandedRegions(new Set());
      setExpandedVenueId(null);
      return;
    }
    setExpandedRegions(new Set(filteredVenueGroups.map((g) => g.region)));
  }, [venueSearch, filteredVenueGroups]);

  const closeVenuesInRegion = useCallback((venues) => {
    setExpandedVenueId((prev) => {
      if (prev && venues.some((v) => v.id === prev)) return null;
      return prev;
    });
  }, []);

  const onRegionToggle = useCallback((region, venues, e) => {
    const open = e.currentTarget.open;
    setExpandedRegions((prev) => {
      const next = new Set(prev);
      if (open) next.add(region);
      else next.delete(region);
      return next;
    });
    if (!open) closeVenuesInRegion(venues);
  }, [closeVenuesInRegion]);

  const openVenue = useCallback((v) => {
    setExpandedVenueId((prev) => (prev === v.id ? null : v.id));
  }, []);

  /*
   * Deep-link fra kortet paa Hjem: ?venue=<id> soeger centret frem og aabner dets tider.
   * Parameteren fjernes bagefter, saa tilbage-knappen ikke aabner det igen.
   */
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const id = params.get('venue');
    if (!id) return;
    const v = BANER_VENUES.find((x) => String(x.id) === id);
    params.delete('venue');
    const q = params.toString();
    navigate({ pathname: location.pathname, search: q ? `?${q}` : '' }, { replace: true });
    if (!v) return;
    setVenueSearch(venueDisplayName(v));
    // Efter soegningen har foldet regionen ud: aabn centret (henter dagens tider).
    window.setTimeout(() => {
      setExpandedVenueId(v.id);
      document.getElementById(`pm-baner-venue-${v.id}`)?.scrollIntoView({ block: 'start' });
    }, 0);
  }, [location.search, location.pathname, navigate]);

  return (
    <div className="pm-baner-page">
      <ScreenHeader title="Baner" back="mobile" backTo="/dashboard/kampe" />

      <div className="pm-baner-search-row">
        <div className="pm-baner-search-wrap">
          <Search size={16} className="pm-baner-search-icon" aria-hidden />
          <input
            type="text"
            inputMode="search"
            value={venueSearch}
            onChange={(e) => setVenueSearch(e.target.value)}
            placeholder="Søg center, by eller region…"
            className="pm-baner-search-input"
            aria-label="Søg padelcentre"
            autoComplete="off"
            enterKeyHint="search"
          />
          {venueSearch.trim() ? (
            <button
              type="button"
              className="pm-baner-search-clear"
              onClick={() => setVenueSearch('')}
              aria-label="Ryd søgning"
            >
              <X size={16} />
            </button>
          ) : null}
        </div>
        <p className="pm-baner-search-meta" aria-live="polite">
          {venueSearch.trim()
            ? `${filteredVenueCount} af ${totalVenueCount} centre`
            : `${filteredVenueGroups.length} regioner · ${totalVenueCount} centre`}
        </p>
      </div>

      {filteredVenueGroups.length === 0 && venueSearch.trim() ? (
        <EmptyState
          title="Ingen centre fundet"
          copy={`Vi fandt ingen, der passer til "${venueSearch.trim()}". Prøv en by, en klub eller en region.`}
          secondary={{ label: 'Vis alle centre', onClick: () => setVenueSearch('') }}
        />
      ) : null}

      {filteredVenueGroups.map(({ region, venues }) => (
        <details
          key={region}
          className="pm-baner-region pm-baner-region-fold pm-ui-card"
          open={expandedRegions.has(region)}
          onToggle={(e) => onRegionToggle(region, venues, e)}
        >
          <summary className="pm-baner-region-summary" aria-labelledby={`pm-baner-region-${region}`}>
            <div className="pm-baner-region-summary-text">
              <h2 id={`pm-baner-region-${region}`} className="pm-baner-region-title">
                {region}
                {BANER_REGION_SUBTITLE[region] ? (
                  <span className="pm-baner-region-sub"> ({BANER_REGION_SUBTITLE[region]})</span>
                ) : null}
              </h2>
              <span className="pm-baner-region-count">
                {venues.length} {venues.length === 1 ? 'center' : 'centre'}
              </span>
            </div>
            <ChevronDown size={18} className="pm-baner-region-chevron" aria-hidden />
          </summary>
          {expandedRegions.has(region) ? (
          <div className="pm-baner-region-body">
          <div className="pm-baner-venue-list">
            {venues.map((v) => {
              const isExpanded = expandedVenueId === v.id;
              return (
                <div
                  key={v.id}
                  id={`pm-baner-venue-${v.id}`}
                  className="pm-baner-venue pm-ui-card"
                  style={{ marginBottom: 12, scrollMarginTop: 80 }}
                >
                  <div style={{ padding: '14px 16px 12px' }}>
                    <div style={{ fontWeight: 600, fontSize: 15, color: theme.text }}>{venueDisplayName(v)}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, color: theme.textMid, marginTop: 3 }}>
                      <MapPin size={12} aria-hidden />{venueDisplayAddress(v)}
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                      <span style={{ ...tag('var(--pm-surface-muted)', 'var(--pm-text)'), border: '1px solid var(--pm-americano-tie-border)' }}>
                        {v.indoor ? 'Indendørs' : 'Udendørs'}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, padding: '12px 16px 14px', borderTop: '1px solid var(--pm-border)' }}>
                    <button
                      type="button"
                      onClick={() => openVenue(v)}
                      aria-expanded={isExpanded}
                      style={{ ...btn(venueShowsTimes(v) && !isExpanded), flex: 1, padding: '0 10px', fontSize: 14, justifyContent: 'center' }}
                    >
                      {isExpanded ? 'Luk' : venueShowsTimes(v) ? 'Se ledige tider' : 'Se center'}
                    </button>
                    <a
                      href={venueBookingUrl(v, copenhagenDateYmd())}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ ...btn(isExpanded || !venueShowsTimes(v)), flex: 1, padding: '0 10px', fontSize: 14, textDecoration: 'none', justifyContent: 'center', whiteSpace: 'nowrap' }}
                    >
                      Åbn booking
                    </a>
                  </div>

                  {isExpanded ? (
                    <div className="pm-baner-venue-body">
                      <VenueSchedule venue={v} showBookingLink={false} />
                      <CourtFacilitiesGrid facilities={v.facilities} style={{ margin: '14px 0 0' }} />
                      <BanerVenueLocation
                        title={venueDisplayName(v)}
                        address={v.address}
                        latitude={v.latitude}
                        longitude={v.longitude}
                      />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
          </div>
          ) : null}
        </details>
      ))}

      <HelpBox title="Sådan booker du en bane">
        <p>Vælg din region, et center og en dato. De tider, du ser, er ledige. Tryk på en tid for at booke den hos centret.</p>
        <p>Nogle centre viser kun tider på deres egen side. Der bruger du knappen <strong>Åbn booking</strong>.</p>
        <p>Selve bookingen foregår altid hos centret. Mangler du et center, så skriv til os. Gå til Profil, og vælg <strong>Rapportér fejl</strong>.</p>
      </HelpBox>
    </div>
  );
}
