import { useState } from 'react';
import { MoreVertical, Flag, Ban, UserCheck } from 'lucide-react';
import { btn } from '../lib/platformTheme';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import { useCloseOnBack } from '../lib/useCloseOnBack';
import { ReasonDialog } from './ReasonDialog';
import {
  REPORT_REASONS,
  blockUser,
  reportUser,
  unblockUser,
} from '../lib/userModeration';
import { mapUserFacingError } from '../lib/userFacingErrors';

export function BeskedChatActions({
  otherUserId,
  otherName,
  iBlockedThem,
  onBlocked,
  onUnblocked,
  onReported,
  context = 'dm',
  ariaLabel = 'Chat-indstillinger',
  /** Rund knap som de andre i toplinjen (bruges i chatten). */
  round = false,
}) {
  const ask = useConfirm();
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  useCloseOnBack(menuOpen, () => setMenuOpen(false));

  const handleBlock = async () => {
    setMenuOpen(false);
    const ok = await ask({
      message: `Bloker ${otherName}? Vedkommende kan ikke længere sende dig beskeder, og I kan ikke skrive til hinanden i chatten.`,
      confirmLabel: 'Bloker',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await blockUser(otherUserId);
      await ask({
        message: `${otherName} er blokeret. Du kan fjerne blokeringen senere fra samme menu.`,
        notice: true,
      });
      onBlocked?.();
    } catch (e) {
      await ask({ message: mapUserFacingError(e, 'Spilleren blev ikke blokeret. Prøv igen.'), notice: true });
    } finally {
      setBusy(false);
    }
  };

  const handleUnblock = async () => {
    setMenuOpen(false);
    setBusy(true);
    try {
      await unblockUser(otherUserId);
      await ask({ message: `${otherName} er ikke længere blokeret.`, notice: true });
      onUnblocked?.();
    } catch (e) {
      await ask({ message: mapUserFacingError(e, 'Blokeringen blev ikke fjernet. Prøv igen.'), notice: true });
    } finally {
      setBusy(false);
    }
  };

  const handleReportSubmit = async ({ reason, details }) => {
    setBusy(true);
    try {
      await reportUser({
        reportedId: otherUserId,
        reason,
        details,
        context,
      });
      setReportOpen(false);
      await ask({
        message: 'Tak. Admin har fået din anmeldelse og ser på den.',
        notice: true,
      });
      onReported?.();
    } catch (e) {
      await ask({ message: mapUserFacingError(e, 'Anmeldelsen blev ikke sendt. Prøv igen.'), notice: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div style={{ position: 'relative', flexShrink: 0 }}>
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          disabled={busy}
          aria-label={ariaLabel}
          aria-expanded={menuOpen}
          className={round ? 'pm-header-icon-btn' : undefined}
          style={round ? undefined : {
            ...btn(false),
            padding: '6px 8px',
            minHeight: '34px',
          }}
        >
          <MoreVertical size={round ? 20 : 18} aria-hidden />
        </button>
        {menuOpen && (
          <>
            <button
              type="button"
              aria-label="Luk menu"
              onClick={() => setMenuOpen(false)}
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 40,
                border: 'none',
                background: 'transparent',
                cursor: 'default',
              }}
            />
            <div className="pm-chat-menu">
              <button type="button" onClick={() => { setMenuOpen(false); setReportOpen(true); }}>
                <Flag size={18} aria-hidden />
                Anmeld til admin
              </button>
              {iBlockedThem ? (
                <button type="button" onClick={handleUnblock}>
                  <UserCheck size={18} aria-hidden />
                  Fjern blokering
                </button>
              ) : (
                <button type="button" className="pm-chat-menu-roed" onClick={handleBlock}>
                  <Ban size={18} aria-hidden />
                  Bloker bruger
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {reportOpen ? (
        <ReasonDialog
          title={`Anmeld ${otherName}`}
          lead="Admin får din anmeldelse. Misbrug kan få følger for din egen konto."
          reasons={REPORT_REASONS}
          reasonLabel="Hvad er der sket?"
          placeholder="Kort om, hvad der skete"
          submitLabel="Send anmeldelse"
          busy={busy}
          // Chatten ligger oven på alt andet i appen.
          zIndex={2147483600}
          onSubmit={(value) => { void handleReportSubmit(value); }}
          onClose={() => setReportOpen(false)}
        />
      ) : null}
    </>
  );
}
