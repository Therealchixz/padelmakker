import { useEffect, useState } from 'react';
import { AppModal } from './AppModal';
import { EmptyState, ErrorState } from './ScreenState';
import { fetchAdminDmThread } from '../lib/userModeration';
import '../styles/admin-vinduer.css';

function formatMsgTime(value) {
  if (!value) return '';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('da-DK', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export function AdminReportDmViewer({
  open,
  onClose,
  report,
  reporterName,
  reportedName,
}) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!open || !report?.reporter_id || !report?.reported_id) {
      setMessages([]);
      setError(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(false);

    fetchAdminDmThread(report.reporter_id, report.reported_id)
      .then((rows) => {
        if (!cancelled) setMessages(rows);
      })
      .catch((err) => {
        if (!cancelled) {
          setMessages([]);
          console.warn('AdminReportDmViewer:', err?.message || err);
          setError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, report?.reporter_id, report?.reported_id, report?.id, reloadKey]);

  if (!open || !report) return null;

  const reportAt = report.created_at ? new Date(report.created_at).getTime() : null;

  return (
    <AppModal open={open} onClose={onClose} title="Samtalen" showClose maxWidth={520} zIndex={1100}>
      <div className="pm-vindue">
        <p className="pm-vindue-lead">
          <strong>{reporterName}</strong> har anmeldt <strong>{reportedName}</strong>. Den anmeldtes beskeder er røde.
        </p>
        {loading ? (
          <div className="pm-vindue-ghost" role="status" aria-label="Henter beskeder" />
        ) : error ? (
          <ErrorState title="Samtalen kunne ikke hentes" onRetry={() => setReloadKey((n) => n + 1)} />
        ) : messages.length === 0 ? (
          <EmptyState title="Ingen beskeder" copy="De to spillere har ikke skrevet sammen." />
        ) : (
          <ol className="pm-admin-dm">
            {messages.map((msg) => {
              const fromReporter = String(msg.sender_id) === String(report.reporter_id);
              const msgTime = msg.created_at ? new Date(msg.created_at).getTime() : null;
              const nearReport =
                reportAt != null && msgTime != null && Math.abs(msgTime - reportAt) < 5 * 60 * 1000;
              return (
                <li key={msg.id} className={fromReporter ? undefined : 'pm-admin-dm-anmeldt'}>
                  <span>{fromReporter ? reporterName : reportedName}, {formatMsgTime(msg.created_at)}</span>
                  <p>{msg.content}</p>
                  {nearReport ? <em>Skrevet lige omkring anmeldelsen</em> : null}
                </li>
              );
            })}
          </ol>
        )}
        {messages.length >= 300 ? <p className="pm-vindue-note">Her vises højst 300 beskeder.</p> : null}
      </div>
    </AppModal>
  );
}
