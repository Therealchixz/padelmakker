import { theme } from '../lib/platformTheme';
import { formatWinPredictionPct } from '../lib/matchWinPrediction';

/**
 * Sejrschance under kampbanen. Holdnavn og gns. ELO vises i pm-court-header.
 *
 * @param {{ prediction: { team1WinPct: number, team2WinPct: number, approximate: boolean, quality: string, eloDiff: number } }} props
 */
export function MatchWinPrediction({ prediction }) {
  // Har en af de fire ikke spillet endnu, har vi intet at regne på (alle starter på 1000).
  if (!prediction || prediction.minGamesPlayed === 0) return null;

  const { team1WinPct, team2WinPct, approximate, quality, eloDiff } = prediction;
  const t1Label = formatWinPredictionPct(team1WinPct, approximate);
  const t2Label = formatWinPredictionPct(team2WinPct, approximate);

  return (
    <div
      className="pm-match-win-prediction"
      style={{ marginBottom: 14 }}
      aria-label="Forventet sejrssandsynlighed baseret på 2v2-ELO"
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          gap: 8,
          fontSize: 13,
          lineHeight: 1.38,
          fontWeight: 700,
          marginBottom: 4,
        }}
      >
        <span style={{ color: theme.text }}>{t1Label}</span>
        <span style={{ color: theme.textMid, fontWeight: 600, fontSize: 13, lineHeight: 1.38 }}>
          Sejrschance
        </span>
        <span style={{ color: theme.textMid }}>{t2Label}</span>
      </div>
      <div style={{ height: 8, borderRadius: 4, background: theme.border, display: 'flex', overflow: 'hidden' }}>
        <div
          style={{ width: `${team1WinPct}%`, background: theme.text, minWidth: team1WinPct > 0 ? 2 : 0 }}
        />
        <div style={{ width: '2px', background: theme.onAccent, flexShrink: 0 }} />
        <div style={{ flex: 1, background: theme.textLight }} />
      </div>
      <div style={{ textAlign: 'center', marginTop: 6, fontSize: 13, color: theme.textMid, lineHeight: 1.45 }}>
        {quality}
        {eloDiff > 0 ? ` · ${eloDiff} ELO i forskel` : ''}
        {approximate ? (
          <span style={{ display: 'block', marginTop: 2, fontSize: 13, lineHeight: 1.38, opacity: 0.9 }}>
            Et gæt: mindst én af jer har ikke spillet så mange kampe endnu
          </span>
        ) : null}
      </div>
    </div>
  );
}
