import { useRef } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useGoBack } from '../lib/useCloseOnBack';
import { useSwipeBack } from '../lib/useSwipeBack';
import '../styles/tilbage.css';

/**
 * Tilbage-pilen øverst til venstre, ens på alle undersider. Den fører samme sted hen som
 * telefonens tilbage, og et træk med fingeren mod højre gør det samme.
 *
 * @param {{ onBack?: () => void, fallback?: string, label?: string, className?: string }} props
 *   onBack: siden vil selv styre det (fx en samtale, der glider ud).
 *   fallback: siden, man lander på, hvis der ikke er nogen forrige (åbnet fra et link).
 */
export function BackButton({ onBack = undefined, fallback = '/dashboard/hjem', label = 'Tilbage', className = 'pm-subpage-head-back' }) {
  const ref = useRef(null);
  const goBack = useGoBack();
  const press = () => (onBack ? onBack() : goBack(fallback));
  useSwipeBack(ref, press);
  return (
    <button ref={ref} type="button" className={className} onClick={press} aria-label={label}>
      <ChevronLeft size={20} aria-hidden />
    </button>
  );
}
