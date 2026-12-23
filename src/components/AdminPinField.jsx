import { forwardRef, useId } from 'react';
import { digitsOnly } from '../lib/adminPinConfig';
import '../styles/admin-vinduer.css';

/** Feltet til admin-koden på 6 tal. Bruges, når admin åbnes, og før en spiller slettes. */
export const AdminPinField = forwardRef(function AdminPinField(
  { label = 'Admin-kode', value, onChange, disabled = false, autoFocus = false, autoComplete = 'one-time-code' },
  ref,
) {
  const id = useId();
  return (
    <div ref={ref}>
      <label className="pm-vindue-label" htmlFor={id}>{label}</label>
      <input
        id={id}
        className="pm-vindue-field pm-admin-kode"
        type="password"
        inputMode="numeric"
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        maxLength={6}
        value={value}
        onChange={(event) => onChange(digitsOnly(event.target.value))}
        disabled={disabled}
      />
    </div>
  );
});
