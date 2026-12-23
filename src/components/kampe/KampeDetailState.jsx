/**
 * En kamp, turnering eller liga, der er ved at blive hentet, ikke findes eller ikke kunne hentes.
 * Toplinjen med tilbage-pilen står der altid, så man aldrig sidder fast på siden.
 */
import { KampeCreateHeader } from './KampeRedesignToolbar';
import { SkeletonRows } from '../ScreenSkeleton';
import { EmptyState, ErrorState } from '../ScreenState';

/**
 * @param {{
 *   title: string, status: string, onBack: () => void, onRetry: () => void,
 *   missing: { title: string, copy: string }, errorTitle: string,
 * }} props
 */
export function KampeDetailState({ title, status, onBack, onRetry, missing, errorTitle }) {
  return (
    <div className="pm-kampe-v2-detail-page">
      <KampeCreateHeader title={title} onBack={onBack} />
      <div className="pm-detail-state">
        {status === 'missing' ? (
          <EmptyState title={missing.title} copy={missing.copy} secondary={{ label: 'Tilbage', onClick: onBack }} />
        ) : status === 'error' ? (
          <ErrorState title={errorTitle} onRetry={onRetry} />
        ) : (
          <SkeletonRows rows={3} tall />
        )}
      </div>
    </div>
  );
}
