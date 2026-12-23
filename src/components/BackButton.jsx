import { useRef } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useGoBack } from '../lib/useCloseOnBack';
import { useSwipeBack } from '../lib/useSwipeBack';
import '../styles/tilbage.css';

/**
 * Tilbage-pilen øverst til venstre, ens på alle undersider. Den fører samme sted hen som
 * telefonens tilbage, og et træk med fingeren mod højre gør det samme.
 *
 * @param {{ onBack?: () => void, fallback?: string, label?: string, className?: string, icon?: import('react').ReactNode }} props
 *   onBack: siden vil selv styre det (fx en samtale, der glider ud).
 *   fallback: siden, man lander på, hvis der ikke er nogen forrige (åbnet fra et link).
 *   icon: et andet tegn end pilen, fx krydset på det første trin i en formular.
 */
export function BackButton({ onBack = undefined, fallback = '/dashboard/hjem', label = 'Tilbage', className = 'pm-subpage-head-back', icon = <ChevronLeft size={20} aria-hidden /> }) {
  const ref = useRef(null);
  const goBack = useGoBack();
  const press = () => (onBack ? onBack() : goBack(fallback));
  useSwipeBack(ref, press);
  return (
    <button ref={ref} type="button" className={className} onClick={press} aria-label={label}>
      {icon}
    </button>
  );
}
