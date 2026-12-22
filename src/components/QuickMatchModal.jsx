import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { theme, btn, font, inputStyle, labelStyle } from '../lib/platformTheme';
import { useAuth } from '../lib/AuthContext';
import { resolveDisplayName } from '../lib/platformUtils';
import { mapUserFacingError } from '../lib/userFacingErrors';
import { buildKampe2v2DetailPath } from '../lib/kampeDetailRoutes';
import {
  QUICK_MATCH_MAX_WINDOW_MINUTES,
  createQuickMatch,
  findOverlappingOpenMatches,
} from '../lib/quickMatch';
import { QUICK_MATCH_OPEN_EVENT, announceQuickMatchCreated, fullMatchFormPath } from '../lib/quickMatchOpen.js';
import { AppModal } from './AppModal';
import {
  PLAY_WINDOW_PRESETS,
  PLAY_START_SLOTS,
  clampEndToWindow,
  compactHourRange,
  dayChoiceLabel,
  dayLabel,
  endSlotsAfter,
  isValidPlayWindow,
  windowMinutes,
  isoDateOffset,
  matchingPresetKey,
  shortTime,
} from '../lib/playIntents';

const DAY_COUNT = 14;
const DEFAULT_START = '18:00';
const DEFAULT_END = '21:00';
/**
 * Vinduet foreslår i overmorgen. Før foreslog det i dag: 16 af 26 kampe var oprettet til samme
 * dag, og 23 af de 26 blev aldrig spillet (målt 22. dec. 2026).
 */
const DEFAULT_DAY_INDEX = 2;

/** I dag og de næste 13 dage. */
function nextDays() {
  return Array.from({ length: DAY_COUNT }, (_, i) => isoDateOffset(i));
}

function defaultDay(days) {
  return days[DEFAULT_DAY_INDEX];
}

/** Er starttidspunktet allerede gået? */
function hasStarted(day, start) {
  if (day !== isoDateOffset(0)) return false;
  const now = new Date();
  const [h, m] = String(start).split(':').map(Number);
  return h * 60 + m <= now.getHours() * 60 + now.getMinutes();
}

/**
 * "Hvornår vil du spille?": den ene vej til en 2v2-kamp (ejeren 22. dec. 2026).
 * Før gjorde "Jeg vil spille" og "2v2-kamp" i Spil-menuen det samme på to måder.
 *
 * Vælg dag og tidsrum, så oprettes en åben kamp uden bane, og spillere på dit
 * niveau i nærheden får besked. Har man allerede en bane, fører linjen under
 * teksten til hele formularen med dagen og tiden udfyldt.
 *
 * Vinduet ligger i DashboardPage og åbnes med openQuickMatch() eller ?spil=1.
 */
export function QuickMatchModal({ user, showToast }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user: authUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [dayChoices, setDayChoices] = useState(nextDays);
  const [day, setDay] = useState(() => defaultDay(dayChoices));
  const [overlaps, setOverlaps] = useState(null);
  const [start, setStart] = useState(DEFAULT_START);
  const [end, setEnd] = useState(DEFAULT_END);
  const [saving, setSaving] = useState(false);
  const userId = user?.id;

  const openModal = useCallback(() => {
    // Appen kan have stået åben natten over: dagene regnes ud igen, hver gang vinduet åbnes.
    const days = nextDays();
    setDayChoices(days);
    setDay(defaultDay(days));
    setStart(DEFAULT_START);
    setEnd(DEFAULT_END);
    setOverlaps(null);
    setOpen(true);
  }, []);

  useEffect(() => {
    window.addEventListener(QUICK_MATCH_OPEN_EVENT, openModal);
    return () => window.removeEventListener(QUICK_MATCH_OPEN_EVENT, openModal);
  }, [openModal]);

  // ?spil=1 (fx fra en mail) åbner vinduet direkte. Adressen ryddes, så tilbage-knappen
  // ikke åbner det igen.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('spil') !== '1') return;
    openModal();
    params.delete('spil');
    const rest = params.toString();
    navigate(`${location.pathname}${rest ? `?${rest}` : ''}`, { replace: true });
  }, [location.search, location.pathname, navigate, openModal]);

  const presetKey = matchingPresetKey(start, end);
  // En kamp er 1½–3 timer; "hele dagen" giver ikke mening som kamptid.
  const endOptions = endSlotsAfter(start).filter(
    (t) => windowMinutes(start, t) <= QUICK_MATCH_MAX_WINDOW_MINUTES,
  );
  const tooLate = hasStarted(day, start);
  const windowOk = !tooLate && isValidPlayWindow(start, end)
    && windowMinutes(start, end) <= QUICK_MATCH_MAX_WINDOW_MINUTES;

  const applyPreset = useCallback((preset) => {
    setStart(preset.start);
    setEnd(preset.end);
  }, []);

  const onStartChange = useCallback((nextStart) => {
    setStart(nextStart);
    setEnd((prev) => {
      const clamped = clampEndToWindow(nextStart, prev);
      const allowed = endSlotsAfter(nextStart).filter(
        (t) => windowMinutes(nextStart, t) <= QUICK_MATCH_MAX_WINDOW_MINUTES,
      );
      return allowed.includes(clamped) ? clamped : (allowed[allowed.length - 1] || clamped);
    });
    setOverlaps(null);
  }, []);

  const pickDay = useCallback((isoDate) => {
    setDay(isoDate);
    setOverlaps(null);
  }, []);

  const closeModal = useCallback(() => {
    setOpen(false);
    setOverlaps(null);
  }, []);

  const openMatch = useCallback((matchId) => {
    closeModal();
    navigate(buildKampe2v2DetailPath(matchId));
  }, [closeModal, navigate]);

  const submit = useCallback(async ({ skipOverlapCheck = false } = {}) => {
    if (!userId || saving || !windowOk || !day) return;
    setSaving(true);
    // Er der allerede en åben kamp i samme tidsrum, så vis den først: det er
    // bedre at fylde én kamp end at have to halvtomme.
    if (!skipOverlapCheck) {
      const found = await findOverlappingOpenMatches({ userId, date: day, start, end });
      if (found.length > 0) {
        setOverlaps(found);
        setSaving(false);
        return;
      }
    }
    const res = await createQuickMatch({
      user,
      displayName: resolveDisplayName(user, authUser),
      email: authUser?.email || user?.email,
      date: day,
      start,
      end,
    });
    setSaving(false);
    if (!res.ok) {
      showToast?.(mapUserFacingError(res.error, 'Kunne ikke oprette kampen. Prøv igen.'), 'error');
      return;
    }
    closeModal();
    showToast?.(
      res.notified > 0
        ? `Kampen er oprettet. ${res.notified} ${res.notified === 1 ? 'spiller' : 'spillere'} på dit niveau har fået besked.`
        : 'Kampen er oprettet. Del den gerne med nogen, du kender.',
      'success',
    );
    announceQuickMatchCreated(res.matchId);
    navigate(buildKampe2v2DetailPath(res.matchId));
  }, [userId, saving, windowOk, day, start, end, user, authUser, showToast, closeModal, navigate]);

  const openFullForm = useCallback(() => {
    closeModal();
    navigate(fullMatchFormPath({ day, start }));
  }, [closeModal, navigate, day, start]);

  if (!userId) return null;

  return (
    <AppModal
      open={open}
      onClose={closeModal}
      ariaLabel="Hvornår vil du spille?"
      maxWidthPreset="sm"
      showClose
      footer={overlaps ? (
        <button
          type="button"
          onClick={() => submit({ skipOverlapCheck: true })}
          disabled={saving}
          style={{ ...btn(false), width: '100%' }}
        >
          {saving ? 'Opretter…' : 'Opret min egen kamp alligevel'}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => submit()}
          disabled={saving || !windowOk}
          style={{ ...btn(true), width: '100%', opacity: windowOk ? 1 : 0.5 }}
        >
          {saving ? 'Opretter kamp…' : `Opret kamp · ${dayChoiceLabel(day)} ${compactHourRange(start, end)}`}
        </button>
      )}
    >
      <div className="pm-modal-body pm-modal-body--compact" style={{ fontFamily: font }}>
        {overlaps ? (
          <>
            <h3 style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em', color: theme.text, margin: '0 0 6px' }}>
              {overlaps.length === 1 ? 'Der er allerede en åben kamp' : `Der er allerede ${overlaps.length} åbne kampe`}
            </h3>
            <p style={{ fontSize: 13, color: theme.textMid, margin: '0 0 14px', lineHeight: 1.45 }}>
              {dayLabel(day)} i dit tidsrum. Meld dig til den i stedet, så bliver der hurtigere fire.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {overlaps.map((m) => {
                const free = Math.max(0, (Number(m.max_players) || 4) - (Number(m.current_players) || 0));
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => openMatch(m.id)}
                    style={{
                      ...btn(true),
            borderRadius: 'var(--pm-radius-sm)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      padding: '12px 14px',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: 'block', fontWeight: 700 }}>
                        kl. {compactHourRange(m.time, m.time_end || m.time)}
                      </span>
                      <span style={{ display: 'block', fontSize: 12, fontWeight: 500, opacity: 0.85 }}>
                        {m.court_name || 'Bane ikke valgt endnu'} · {free} {free === 1 ? 'plads' : 'pladser'} tilbage
                      </span>
                    </span>
                    <span style={{ flexShrink: 0, fontSize: 13, fontWeight: 700 }}>Se kampen</span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <h3 style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em', color: theme.text, margin: '0 0 6px' }}>
              Hvornår vil du spille?
            </h3>
            <p style={{ fontSize: 13, color: theme.textMid, margin: '0 0 12px', lineHeight: 1.45 }}>
              Vi opretter en åben kamp og giver besked til spillere på dit niveau i nærheden.
              Bane og præcis tid aftaler I bagefter i kampens chat.
            </p>
            <button type="button" className="pm-quick-match-full" onClick={openFullForm}>
              <span>
                <b>Har du allerede en bane?</b>
                <small>Udfyld bane, pris og niveau selv</small>
              </span>
              <ChevronRight size={18} aria-hidden />
            </button>

            <div style={labelStyle}>Dag</div>
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6, WebkitOverflowScrolling: 'touch' }}>
              {dayChoices.map((d) => {
                const selected = d === day;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => pickDay(d)}
                    aria-pressed={selected}
                    style={{
                      flexShrink: 0,
                      padding: '8px 13px',
                      borderRadius: 999,
                      fontSize: 13,
                      fontWeight: 600,
                      fontFamily: font,
                      cursor: 'pointer',
                      border: `1px solid ${selected ? theme.accentSolid : theme.border}`,
                      background: selected ? theme.accentSolid : theme.surface,
                      color: selected ? theme.onAccent : theme.text,
                    }}
                  >
                    {dayChoiceLabel(d)}
                  </button>
                );
              })}
            </div>

            <p style={{ fontSize: 13, color: theme.textMid, margin: '0 0 16px', lineHeight: 1.4 }}>
              Vælg gerne et par dage frem, så når flere at melde sig.
            </p>

            <div style={labelStyle}>Tidsrum</div>
            <div className="pm-quick-match-windows">
              {PLAY_WINDOW_PRESETS.map((p) => {
                const selected = p.key === presetKey;
                return (
                  <button
                    key={p.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => applyPreset(p)}
                    style={{
                      padding: '9px 6px',
                      borderRadius: 999,
                      fontFamily: font,
                      cursor: 'pointer',
                      textAlign: 'center',
                      border: `1.5px solid ${selected ? theme.accent : theme.border}`,
                      background: selected ? 'var(--pm-accent-bg)' : theme.surface,
                      color: selected ? theme.accent : theme.text,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '-0.01em' }}>{p.label}</div>
                    <div style={{ fontSize: 11, fontWeight: 500, marginTop: 2, color: selected ? theme.accent : theme.textLight }}>
                      {shortTime(p.start)}–{shortTime(p.end)}
                    </div>
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
              <div>
                <label htmlFor="play-intent-start" style={labelStyle}>Fra</label>
                <select
                  id="play-intent-start"
                  value={start}
                  onChange={(e) => onStartChange(e.target.value)}
                  style={inputStyle}
                >
                  {PLAY_START_SLOTS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="play-intent-end" style={labelStyle}>Til</label>
                <select
                  id="play-intent-end"
                  value={end}
                  onChange={(e) => { setEnd(e.target.value); setOverlaps(null); }}
                  style={inputStyle}
                >
                  {endOptions.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>
            <p style={{ fontSize: 12, color: theme.textLight, margin: 0, lineHeight: 1.4 }}>
              {windowOk
                ? `${dayLabel(day)} kl. ${start}–${end}. Banen vælger I senere.`
                : tooLate ? 'Det tidspunkt er allerede gået. Vælg et senere tidspunkt eller en anden dag.' : 'Vælg mellem 1½ og 3 timer.'}
            </p>
          </>
        )}
      </div>
    </AppModal>
  );
}
