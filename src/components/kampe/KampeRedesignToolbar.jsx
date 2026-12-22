import { MapPin, ChevronLeft, Info } from 'lucide-react';
import '../../styles/kampe-v4.css';
import '../../styles/kampe-liste.css';
import { ScreenHeader } from '../ScreenHeader';

/**
 * Toppen af Kampe (ejeren 22. dec. 2026: "kampe siden virker lidt forvirrende"): først ét valg,
 * "Find kamp" eller "Mine kampe", og derunder hvilket slags spil. Filteret står ved listen,
 * det hører til.
 */
export function KampeRedesignToolbar({
  formatTabs,
  format,
  onFormatChange,
  onCourts,
  isMine,
  onScopeChange,
  mineBadge = 0,
  hideFormats = false,
}) {
  return (
    <div className="pm-kampe-v4">
      {/* "+ Opret" er væk: Spil-knappen i bundmenuen opretter kampe. I stedet ligger Baner
          her, så man finder ledige baner, hvor man leder efter kampe (ejeren 16. dec. 2026). */}
      <ScreenHeader
        title="Kampe"
        actions={onCourts ? (
          <button type="button" className="pm-kampe-v4-courts" onClick={onCourts}>
            <MapPin size={16} strokeWidth={2.25} aria-hidden />
            <span>Baner</span>
          </button>
        ) : null}
      />

      <div className="pm-kampe-seg" role="group" aria-label="Hvilke kampe">
        <button type="button" aria-pressed={!isMine} onClick={() => onScopeChange('alle')}>Find kamp</button>
        <button type="button" aria-pressed={isMine} onClick={() => onScopeChange('mine')}>
          Mine kampe
          {mineBadge > 0 ? (
            <span className="pm-kampe-seg-badge">
              {mineBadge > 9 ? '9+' : mineBadge}
              <span className="pm-sr-only"> nye beskeder om dine kampe</span>
            </span>
          ) : null}
        </button>
      </div>

      {/* Mine kampe viser alle formater i én liste, så fanerne skjules imens (ejeren 16. dec. 2026). */}
      {hideFormats ? null : (
        <div className="pm-kampe-pills" role="tablist" aria-label="Slags spil">
          {formatTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={format === tab.id}
              onClick={() => onFormatChange(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function KampeCreateHeader({ title, onBack, onInfo = undefined }) {
  return (
    <div className="pm-kampe-v2-create-head">
      <button
        type="button"
        className="pm-kampe-v2-circle-btn"
        onClick={onBack}
        aria-label="Tilbage"
      >
        <ChevronLeft size={20} aria-hidden />
      </button>
      <h2 className="pm-kampe-v2-create-title">{title}</h2>
      {onInfo ? (
        <button
          type="button"
          className="pm-kampe-v2-circle-btn"
          onClick={onInfo}
          aria-label="Information"
        >
          <Info size={18} strokeWidth={2} aria-hidden />
        </button>
      ) : (
        <span className="pm-kampe-v2-circle-btn pm-kampe-v2-circle-btn--ghost" aria-hidden />
      )}
    </div>
  );
}
