import { useState } from 'react'
import { signInWithOAuthProvider } from '../lib/authOAuth'
import { font, theme, btn } from '../lib/platformTheme'

const oauthBtnStyle = {
  ...btn(false),
  width: '100%',
  justifyContent: 'center',
  gap: '10px',
  minHeight: '52px',
  fontSize: '16px',
  fontWeight: 700,
  border: '1.5px solid var(--pm-border)',
  boxShadow: 'none',
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  )
}

/**
 * @param {{ onError?: (msg: string) => void, disabled?: boolean, redirectPath?: string, style?: object }} props
 */
export function OAuthButtons({ onError, disabled = false, redirectPath = '/login', style = undefined }) {
  const [busy, setBusy] = useState(false)

  const startGoogle = async () => {
    if (disabled || busy) return
    setBusy(true)
    try {
      await signInWithOAuthProvider('google', redirectPath)
    } catch (e) {
      setBusy(false)
      onError?.(e?.message || 'Login fejlede.')
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '18px', ...style }}>
      <button
        type="button"
        disabled={disabled || busy}
        onClick={startGoogle}
        style={oauthBtnStyle}
      >
        <GoogleIcon />
        {busy ? 'Åbner Google…' : 'Fortsæt med Google'}
      </button>
    </div>
  )
}

export function AuthDivider() {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        margin: '4px 0 18px',
        fontFamily: font,
        fontSize: '13px',
        fontWeight: 600,
        color: theme.textMid,

        letterSpacing: 0,
      }}
    >
      <span style={{ flex: 1, height: 1, background: theme.border }} />
      eller
      <span style={{ flex: 1, height: 1, background: theme.border }} />
    </div>
  )
}
