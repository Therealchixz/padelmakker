import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { ReasonDialog } from './ReasonDialog';
import { useConfirm } from '../lib/ConfirmDialogProvider';
import {
  RESULT_ERROR_REASONS,
  fetchEntityCompletedAtMs,
  fetchMyResultErrorReport,
  isWithinResultErrorReportWindow,
  resultErrorReasonLabel,
  resultErrorReportDeadlineLabel,
  submitResultErrorReport,
} from '../lib/resultErrorReports';
import { mapUserFacingError } from '../lib/userFacingErrors';

const STATUS_LABELS = {
  open: 'Afventer admin',
  resolved: 'Løst af admin',
  dismissed: 'Afvist af admin',
};

export function ReportResultErrorButton({
  sourceType,
  entityId,
  completedAtMs,
  isCreator,
  entityLabel,
  onSubmitted,
}) {
  const ask = useConfirm();
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resolvedCompletedMs, setResolvedCompletedMs] = useState(completedAtMs ?? null);

  useEffect(() => {
    setResolvedCompletedMs(completedAtMs ?? null);
  }, [completedAtMs]);

  useEffect(() => {
    if (!isCreator || !entityId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [row, serverMs] = await Promise.all([
          fetchMyResultErrorReport(sourceType, entityId),
          fetchEntityCompletedAtMs(sourceType, entityId),
        ]);
        if (!cancelled) {
          setReport(row);
          if (serverMs != null) setResolvedCompletedMs(serverMs);
        }
      } catch (e) {
        console.warn('result error report load:', e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceType, entityId, isCreator]);

  if (!isCreator || loading) return null;

  const withinWindow = isWithinResultErrorReportWindow(resolvedCompletedMs);
  const deadlineLabel = withinWindow ? resultErrorReportDeadlineLabel(resolvedCompletedMs) : null;

  if (report) {
    return (
      <p className="pm-fejl-status">
        <AlertCircle size={18} aria-hidden />
        <span>
          Fejl indberettet ({STATUS_LABELS[report.status] || report.status})
          {report.reason ? ` · ${resultErrorReasonLabel(report.reason)}` : ''}
        </span>
      </p>
    );
  }

  if (!withinWindow) {
    return null;
  }

  const handleSubmit = async ({ reason, details }) => {
    setBusy(true);
    try {
      await submitResultErrorReport({
        sourceType,
        entityId,
        reason,
        details,
      });
      setModalOpen(false);
      const row = await fetchMyResultErrorReport(sourceType, entityId);
      setReport(row);
      onSubmitted?.();
      await ask({
        message: 'Tak. Admin har fået din indberetning og ser på den.',
        notice: true,
      });
    } catch (e) {
      await ask({ message: mapUserFacingError(e, 'Din besked blev ikke sendt. Prøv igen.'), notice: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pm-fejl">
      <button type="button" className="pm-knap pm-knap--tekst pm-knap--lille" onClick={() => setModalOpen(true)}>
        <AlertCircle size={18} aria-hidden />
        Er resultatet forkert?
      </button>

      {modalOpen ? (
        <ReasonDialog
          title="Indberet fejl"
          lead={(
            <>
              <strong>{entityLabel || 'Afsluttet aktivitet'}</strong>. Admin får beskeden og kan rette ELO, point
              eller resultat. Kun opretteren kan indberette{deadlineLabel ? `, og fristen er om ${deadlineLabel.replace(/ tilbage$/, '')}` : ''}.
            </>
          )}
          reasons={RESULT_ERROR_REASONS}
          reasonLabel="Hvad er forkert?"
          placeholder="Fx forkert score i runde 2"
          submitLabel="Send til admin"
          busy={busy}
          onSubmit={(value) => { void handleSubmit(value); }}
          onClose={() => setModalOpen(false)}
        />
      ) : null}
    </div>
  );
}
