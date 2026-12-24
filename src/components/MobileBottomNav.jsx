import { useState } from 'react';
import { theme } from '../lib/platformTheme';

/**
 * Bundmenuen på telefonen. Fanen lyser op i samme øjeblik, man trykker, også hvis siden
 * er et øjeblik om at blive bygget. Før lyste den først op, når siden var klar, så det
 * føltes, som om trykket ikke var gået igennem (ejeren 22. dec. 2026).
 */
export function MobileBottomNav({ tabs, activeId, onTab, onSpil }) {
  const [pressedId, setPressedId] = useState(null);
  const [shownFor, setShownFor] = useState(activeId);
  // Siden er skiftet: så er det den, der bestemmer igen.
  if (shownFor !== activeId) {
    setShownFor(activeId);
    setPressedId(null);
  }
  const litId = pressedId ?? activeId;

  return (
    <nav className="pm-mobile-bottom-nav pm-nav-v4" aria-label="Mobil navigation">
      {[...tabs.slice(0, 2), null, ...tabs.slice(2)].map((t) => {
        if (!t) {
          return (
            <button
              key="spil"
              type="button"
              className="pm-spil-btn"
              data-tour="mobile-tab-spil"
              onClick={onSpil}
              aria-label="Spil: opret en kamp, turnering eller liga"
              aria-haspopup="dialog"
            >
              Spil
            </button>
          );
        }
        const active = litId === t.id;
        const tabAttention = Boolean(t.attention && !active);
        return (
          <button
            key={t.id}
            type="button"
            data-tour={`mobile-tab-${t.id}`}
            data-active={active ? "true" : "false"}
            onClick={() => {
              // Tilbage til den fane, man stod på, før skiftet nåede at ske: glem trykket igen.
              setPressedId(t.id !== activeId ? t.id : null);
              // En formular spørger først: så er man her stadig, indtil man siger ja.
              if (onTab(t.id) === false) setPressedId(null);
            }}
            className="pm-mobile-bottom-btn"
            aria-label={t.badge ? `${t.label} (${t.badge})` : t.label}
            aria-current={active ? "page" : undefined}
          >
            <span className="pm-mobile-bottom-icon-wrap">
              {t.icon}
              {t.badge && (
                <span className="pm-mobile-bottom-badge" aria-hidden>
                  {t.badge > 9 ? "9+" : t.badge}
                </span>
              )}
              {!t.badge && tabAttention && (
                <span style={{ position: "absolute", top: "-3px", right: "-4px", width: "8px", height: "8px", borderRadius: "50%", background: theme.accentSolid }} />
              )}
            </span>
            <span className="pm-mobile-bottom-label">{t.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
