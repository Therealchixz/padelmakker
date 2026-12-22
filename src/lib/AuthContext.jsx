import { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react'
import { loginCredentialsFromIdentifier } from './loginIdentifier.js'
import { supabase, isSupabaseConfigured } from './supabase'
import { signInWithOAuthProvider } from './authOAuth'
import { normalizeProfileRow, buildOnboardingProfileRowPatch, canonicalRegionForForm, toPersonNameCase } from './profileUtils'
import { applyPendingAvatar } from './avatarUpload'
import { DEFAULT_REGION } from './platformConstants'
import { isSeekingActiveProfile } from './seekingFeedTtl'
import { fetchPhoneVerificationExemptFromServer } from './phoneVerification'
import { clearAllChatCaches } from './chatCacheUtils'
import { clearScreenCache } from './screenCache'
import { clearScrollMemory } from './scrollMemory'
import { BanNoticeModal } from '../components/BanNoticeModal'
import { startPresence, stopPresence } from './presence'
import { PROFILE_SAFE_SELECT } from './profileQueries'
import { logPendingVisitSource } from './visitSourceLog'
import {
  fetchProfileRowResult,
  loadOrCreateProfileResult,
} from './profileBootstrap'

const AuthContext = createContext(null)

const SESSION_TIMEOUT_MS = 8000
const PROFILE_TIMEOUT_MS = 8000
/** Så længe regnes en lige hentet profil for frisk (se loadProfile). */
const PROFILE_FRESH_MS = 30_000

/** Trigger/default-rækker sætter ofte "Ny spiller" før app-metadata når email skal bekræftes først. */
function isGenericProfileName(s) {
  if (s == null || String(s).trim() === '') return true
  const t = String(s).trim().toLowerCase()
  return t === 'ny spiller' || t === 'ny' || t === 'spiller'
}

function safeNameFromAuthUser(userRow) {
  const meta = userRow?.user_metadata || {}
  let s = String(meta.full_name || meta.name || '').trim()
  if (!s || isGenericProfileName(s)) {
    const em = userRow?.email
    s = em ? String(em).split('@')[0].trim() : ''
  }
  if (!s) return null
  return s.replace(/</g, '').replace(/>/g, '').slice(0, 120)
}

async function syncProfileNameFromAuthIfNeeded(p, userRow) {
  if (!p?.id || !userRow) return p
  const dbName = String(p.full_name || p.name || '').trim()
  if (dbName && !isGenericProfileName(dbName)) return p
  const newName = toPersonNameCase(safeNameFromAuthUser(userRow) || '')
  if (!newName) return p
  const { data, error } = await supabase
    .from('profiles')
    .update({ full_name: newName, name: newName })
    .eq('id', p.id)
    .select(PROFILE_SAFE_SELECT)
    .single()
  if (error) {
    console.warn('profiles name sync:', error.message)
    return p
  }
  return normalizeProfileRow(data)
}

function fetchProfileQuery(userId) {
  return fetchProfileRowResult(supabase, userId).then((result) => {
    if (result.status === 'error') {
      console.warn('profiles:', result.message || 'fetch failed')
    }
    return result.profile
  })
}

async function applyPendingAvatarToProfile(userRow, currentProfile) {
  if (!userRow?.id) return currentProfile
  const url = await applyPendingAvatar(userRow.id, userRow.email)
  if (!url) return currentProfile
  const { data: updated, error } = await supabase
    .from('profiles')
    .update({ avatar: url })
    .eq('id', userRow.id)
    .select(PROFILE_SAFE_SELECT)
    .single()
  if (error) {
    console.warn('pending avatar → profiles:', error.message)
    return currentProfile
  }
  const row = normalizeProfileRow(updated)
  /* Sæt ikke onboarding_applied_to_profile her — ellers springes onboarding-merge over. */
  const { error: metaErr } = await supabase.auth.updateUser({ data: { avatar: url } })
  if (metaErr) console.warn('pending avatar → auth metadata:', metaErr.message)
  return row
}

/** Navne-sync + onboarding-merge — køres i baggrunden efter UI er klar. */
async function syncProfileMaintenance(userRow, profileRow) {
  if (!userRow?.id || !profileRow) return profileRow
  let p = await syncProfileNameFromAuthIfNeeded(profileRow, userRow)
  const obPatch = buildOnboardingProfileRowPatch(userRow.user_metadata || {}, p)
  if (!obPatch) return p
  const { data: merged, error: obErr } = await supabase
    .from('profiles')
    .update(obPatch)
    .eq('id', userRow.id)
    .select(PROFILE_SAFE_SELECT)
    .single()
  if (!obErr && merged) {
    p = normalizeProfileRow(merged)
    const { error: metaErr } = await supabase.auth.updateUser({
      data: { onboarding_applied_to_profile: true },
    })
    if (metaErr) console.warn('auth metadata onboarding flag:', metaErr.message)
  } else if (obErr) {
    console.warn('onboarding → profiles merge:', obErr.message)
  }
  return p
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('timeout')), ms)
    ),
  ])
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileLoadError, setProfileLoadError] = useState(false)
  const [phoneVerificationExempt, setPhoneVerificationExempt] = useState(false)
  const [banNotice, setBanNotice] = useState(null)
  const profileReqId = useRef(0)
  const profileIdRef = useRef('')
  /** Bruger, hvis profil er ved at blive hentet lige nu ('' = ingen). */
  const loadingUidRef = useRef('')
  const profileLoadedAtRef = useRef(0)
  /** Til pending-avatar merge: undgå at sætte profil efter logout når core-load timeout gav prev=null */
  const activeUserIdRef = useRef('')
  /** Forhindrer dobbelt ban-logout fra loadProfile + realtime-lytter */
  const signingOutRef = useRef(false)

  const enforceBanLogout = useCallback(async (reason) => {
    if (signingOutRef.current) return
    signingOutRef.current = true
    profileReqId.current += 1
    setProfile(null)
    setPhoneVerificationExempt(false)
    setBanNotice({ reason: reason || '' })
    try {
      await supabase.rpc('admin_clear_pin_session')
    } catch {
      /* admin RPC irrelevant for most users */
    }
    try {
      await supabase.auth.signOut()
    } catch {
      /* session kan allerede være udløbet */
    }
    setSession(null)
    setUser(null)
    setProfile(null)
    profileIdRef.current = ''
    loadingUidRef.current = ''
    setProfileLoading(false)
    setProfileLoadError(false)
    signingOutRef.current = false
  }, [])

  /**
   * Opdater last_active_at for brugeren — fire-and-forget.
   * Læser aktivt user-id via ref, så funktionen er stabil og ikke trigger
   * re-mount af effekter som har den i dependency array.
   */
  const touchLastActive = useCallback(async (userId) => {
    const uid = userId || activeUserIdRef.current
    if (!uid) return
    try {
      await supabase
        .from('profiles')
        .update({ last_active_at: new Date().toISOString() })
        .eq('id', uid)
    } catch {
      /* ignorer — kritisk ikke for UX */
    }
  }, [])

  const runProfileBackgroundSync = useCallback((userRow, profileRow, reqId, uid) => {
    void syncProfileMaintenance(userRow, profileRow).then((maintained) => {
      if (profileReqId.current !== reqId) return
      if (!maintained) return
      if (maintained.is_banned) {
        void enforceBanLogout(maintained.ban_reason || '')
        return
      }
      setProfile((prev) => {
        if (prev != null && String(prev.id) !== uid) return prev
        return maintained
      })
      if (maintained.seeking_match && !isSeekingActiveProfile(maintained)) {
        supabase
          .from('profiles')
          .update({ seeking_match: false, seeking_match_at: null })
          .eq('id', maintained.id)
          .select(PROFILE_SAFE_SELECT)
          .single()
          .then(({ data, error }) => {
            if (error || !data || profileReqId.current !== reqId) return
            setProfile(normalizeProfileRow(data))
          })
          .catch(() => {})
      }
    })

    void applyPendingAvatarToProfile(userRow, profileRow).then((withAvatar) => {
      if (!withAvatar || !uid || profileReqId.current !== reqId) return
      setProfile((prev) => {
        if (String(withAvatar.id) !== uid) return prev
        if (prev != null && String(prev.id) !== uid) return prev
        if (prev == null) {
          if (activeUserIdRef.current !== uid) return prev
          return withAvatar
        }
        if (String(withAvatar.avatar || '') === String(prev.avatar || '')) return prev
        return withAvatar
      })
    })
  }, [enforceBanLogout])

  const loadProfile = useCallback((userRow, opts = {}) => {
    const uid = userRow?.id != null ? String(userRow.id) : ''
    // Login og sidevisning udløser flere signaler lige efter hinanden (getSession,
    // INITIAL_SESSION, SIGNED_IN). Med dedupe henter kun det første profilen.
    if (opts.dedupe === true && uid) {
      if (loadingUidRef.current === uid) return
      if (profileIdRef.current === uid && Date.now() - profileLoadedAtRef.current < PROFILE_FRESH_MS) return
    }
    // Er profilen allerede vist, opdateres den i stilhed, så appen ikke blinker.
    const quiet = opts.quiet === true || (opts.dedupe === true && profileIdRef.current === uid)
    const id = ++profileReqId.current
    if (!userRow?.id) {
      setProfile(null)
      setPhoneVerificationExempt(false)
      profileIdRef.current = ''
      loadingUidRef.current = ''
      setProfileLoadError(false)
      if (!quiet) setProfileLoading(false)
      return
    }

    if (quiet && profileIdRef.current === uid) {
      loadingUidRef.current = ''
      void fetchProfileQuery(userRow.id).then((fresh) => {
        if (profileReqId.current !== id) return
        // Afløser vi en hentning, der viste spinner, skal spinneren også væk igen.
        setProfileLoading(false)
        if (!fresh) return
        profileLoadedAtRef.current = Date.now()
        if (fresh.is_banned) {
          void enforceBanLogout(fresh.ban_reason || '')
          return
        }
        setProfile(fresh)
        runProfileBackgroundSync(userRow, fresh, id, uid)
      })
      return
    }

    if (!quiet) setProfileLoading(true)
    setProfileLoadError(false)
    loadingUidRef.current = uid

    void fetchPhoneVerificationExemptFromServer(supabase).then((exempt) => {
      // Kun bruger-tjek: en stille opdatering imens må ikke kaste svaret væk.
      if (activeUserIdRef.current !== uid) return
      setPhoneVerificationExempt(exempt === true)
    })

    const fetchWithTimeout = () => loadOrCreateProfileResult(supabase, userRow, {
      timeoutMs: PROFILE_TIMEOUT_MS,
      select: PROFILE_SAFE_SELECT,
    })

    fetchWithTimeout()
      .then(async (first) => {
        if (profileReqId.current !== id) return
        let result = first
        if (result.status === 'timeout' || result.status === 'error' || !result.profile) {
          // Ét retry — stadig uden at behandle fejl som "mangler profil".
          result = await loadOrCreateProfileResult(supabase, userRow, {
            timeoutMs: PROFILE_TIMEOUT_MS,
            select: PROFILE_SAFE_SELECT,
          })
        }
        if (profileReqId.current !== id) return
        if (!result.profile) {
          setProfileLoadError(true)
          return
        }

        const profileRow = result.profile
        if (profileRow.is_banned) {
          void enforceBanLogout(profileRow.ban_reason || '')
          return
        }

        profileIdRef.current = uid
        profileLoadedAtRef.current = Date.now()
        setProfile(profileRow)
        runProfileBackgroundSync(userRow, profileRow, id, uid)
      })
      .finally(() => {
        if (profileReqId.current !== id) return
        loadingUidRef.current = ''
        setProfileLoading(false)
      })
  }, [enforceBanLogout, runProfileBackgroundSync])

  const loadProfileRef = useRef(loadProfile)
  loadProfileRef.current = loadProfile
  const touchLastActiveRef = useRef(touchLastActive)
  touchLastActiveRef.current = touchLastActive

  /**
   * Init + auth-state-listener: kører kun én gang ved mount.
   * Tidligere lå ban-realtime-subscription i samme effekt med user?.id i deps,
   * hvilket re-initialiserede session/listener/visibilitychange ved hvert auth-skift.
   */
  useEffect(() => {
    if (!isSupabaseConfigured) {
      console.error(
        'Supabase mangler: sæt VITE_SUPABASE_URL og VITE_SUPABASE_ANON_KEY (fx i Vercel / .env.local)'
      )
      setLoading(false)
      return undefined
    }

    let cancelled = false

    let lastTouch = 0
    const touchIfDue = (uid) => {
      const now = Date.now()
      if (now - lastTouch < 5 * 60 * 1000) return // maks. ét kald pr. 5 min
      lastTouch = now
      void touchLastActiveRef.current(uid)
    }

    const init = async () => {
      try {
        const result = await withTimeout(
          supabase.auth.getSession(),
          SESSION_TIMEOUT_MS
        )
        if (cancelled) return
        const s = result?.data?.session ?? null
        setSession(s)
        setUser(s?.user ?? null)
        if (s?.user) loadProfileRef.current(s.user, { dedupe: true })
        else setProfile(null)
      } catch (e) {
        if (!cancelled) {
          console.error('Auth init error:', e)
          setSession(null)
          setUser(null)
          setProfile(null)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    init()

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, s) => {
        setSession(s)
        setUser(s?.user ?? null)
        if (s?.user) {
          // TOKEN_REFRESHED sker ofte når fanen bliver aktiv igen — uden quiet bliver
          // profileLoading true og hele appen erstattes af spinner (blink).
          const quietRefresh = event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED'
          // SIGNED_IN og INITIAL_SESSION kommer også, når fanen bare bliver aktiv igen.
          loadProfileRef.current(s.user, quietRefresh ? { quiet: true } : { dedupe: true })
          if (event === 'SIGNED_IN') touchIfDue(s.user.id)
        } else {
          profileReqId.current += 1
          setProfile(null)
          profileIdRef.current = ''
          loadingUidRef.current = ''
          setProfileLoading(false)
          clearAllChatCaches()
          clearScreenCache()
          clearScrollMemory()
        }
      }
    )

    // Touch last_active_at når brugeren kommer tilbage til appen
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') touchIfDue()
    }

    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      cancelled = true
      subscription.unsubscribe()
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  /**
   * Kom personen fra et link i en mail eller en delt kamp (?kilde=...), gemmes
   * det, når profilen findes. Også for nye brugere, der først opretter sig.
   */
  useEffect(() => {
    if (profile?.id) void logPendingVisitSource()
  }, [profile?.id])

  /**
   * Ægte online-presence: meld brugeren til den fælles presence-kanal mens
   * han er logget ind, og frameld igen ved logout/skift.
   */
  useEffect(() => {
    if (!user?.id) {
      stopPresence()
      return undefined
    }
    startPresence(user.id)
    return () => stopPresence()
  }, [user?.id])

  /**
   * Realtids-overvågning af ban-status — kører kun når user?.id ændres.
   * Bruger setBanNotice (i stedet for alert) for ikke at blokere UI-tråden.
   */
  useEffect(() => {
    if (!user?.id) return undefined
    const channel = supabase
      .channel(`profile-status-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${user.id}` },
        (payload) => {
          if (payload.new?.is_banned) {
            void enforceBanLogout(payload.new.ban_reason || '')
          }
        }
      )
      .subscribe()

    return () => {
      try { supabase.removeChannel(channel) } catch { /* ignore */ }
    }
  }, [user?.id, enforceBanLogout])

  useEffect(() => {
    activeUserIdRef.current = user?.id != null ? String(user.id) : ''
  }, [user?.id])

  const signUp = async (email, password, metadata = {}, captchaToken = '') => {
    if (!isSupabaseConfigured) throw new Error('Supabase er ikke konfigureret')
    const token = typeof captchaToken === 'string' ? captchaToken.trim() : ''
    const options = { data: metadata }
    if (token) options.captchaToken = token
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options,
    })
    if (error) throw error
    if (data.user) {
      const displayName =
        toPersonNameCase(
          (metadata.full_name && String(metadata.full_name).trim()) ||
          (metadata.name && String(metadata.name).trim()) ||
          '',
        ) ||
        email.trim().split('@')[0] ||
        'Spiller'
      const region =
        canonicalRegionForForm(metadata.region || metadata.area || '') || DEFAULT_REGION
      const { error: upErr } = await supabase.from('profiles').upsert({
        id: data.user.id,
        email: email,
        name: displayName,
        full_name: displayName,
        level: metadata.level || 3, // standard 3.0 – 5.0 er Elite på DPF-skalaen
        play_style: metadata.play_style || 'Ved ikke endnu',
        area: region,
        city: metadata.city || null,
        availability: metadata.availability || [],
        bio: metadata.bio || '',
        avatar: metadata.avatar || '🎾',
        birth_year: metadata.birth_year ?? null,
        birth_month: metadata.birth_month ?? null,
        birth_day: metadata.birth_day ?? null,
        court_side: metadata.court_side ?? null,
        intent_now: metadata.intent_now || null,
        preferred_partner_level: metadata.preferred_partner_level || null,
        seeking_match: metadata.seeking_match === true,
        travel_willing: metadata.travel_willing === true,
      })
      if (upErr) console.warn('profiles upsert:', upErr.message)
      if (data.session) {
        setSession(data.session)
        setUser(data.user)
        loadProfile(data.user)
      }
    }
    return data
  }

  const signUpWithPhone = async (phone, password, email, metadata = {}, captchaToken = '') => {
    if (!isSupabaseConfigured) throw new Error('Supabase er ikke konfigureret')
    const normalizedPhone = String(phone || '').trim()
    const normalizedEmail = String(email || '').trim()
    if (!normalizedPhone) throw new Error('Telefonnummer mangler')
    if (!normalizedEmail) throw new Error('Email mangler')
    const token = typeof captchaToken === 'string' ? captchaToken.trim() : ''
    const mergedMeta = {
      ...metadata,
      pending_email: normalizedEmail,
      signup_phone: normalizedPhone,
      phone_verification_required: true,
    }
    const options = { data: mergedMeta }
    if (token) options.captchaToken = token

    const { data, error } = await supabase.auth.signUp({
      phone: normalizedPhone,
      password,
      options,
    })
    if (error) throw error

    if (data.user) {
      const displayName =
        toPersonNameCase(
          (metadata.full_name && String(metadata.full_name).trim()) ||
          (metadata.name && String(metadata.name).trim()) ||
          '',
        ) ||
        normalizedEmail.split('@')[0] ||
        'Spiller'
      const region =
        canonicalRegionForForm(metadata.region || metadata.area || '') || DEFAULT_REGION
      const { error: upErr } = await supabase.from('profiles').upsert({
        id: data.user.id,
        email: normalizedEmail,
        name: displayName,
        full_name: displayName,
        level: metadata.level || 3, // standard 3.0 – 5.0 er Elite på DPF-skalaen
        play_style: metadata.play_style || 'Ved ikke endnu',
        area: region,
        city: metadata.city || null,
        availability: metadata.availability || [],
        bio: metadata.bio || '',
        avatar: metadata.avatar || '🎾',
        birth_year: metadata.birth_year ?? null,
        birth_month: metadata.birth_month ?? null,
        birth_day: metadata.birth_day ?? null,
        court_side: metadata.court_side ?? null,
        intent_now: metadata.intent_now || null,
        preferred_partner_level: metadata.preferred_partner_level || null,
        seeking_match: metadata.seeking_match === true,
        travel_willing: metadata.travel_willing === true,
      })
      if (upErr) console.warn('profiles upsert (phone signup):', upErr.message)
      if (data.session) {
        setSession(data.session)
        setUser(data.user)
        loadProfile(data.user)
      }
    }
    return data
  }

  const signInWithOAuth = async (provider, redirectPath = '/login') => {
    if (!isSupabaseConfigured) throw new Error('Supabase er ikke konfigureret')
    await signInWithOAuthProvider(provider, redirectPath)
  }

  const signIn = async (email, password, captchaToken = '') => {
    if (!isSupabaseConfigured) throw new Error('Supabase er ikke konfigureret')
    const token = typeof captchaToken === 'string' ? captchaToken.trim() : ''
    // Feltet tager både mail og telefonnummer (se loginIdentifier.js).
    const payload = loginCredentialsFromIdentifier(email, password) || { email, password }
    if (token) payload.options = { captchaToken: token }
    const { data, error } = await supabase.auth.signInWithPassword(payload)
    if (error) throw error
    if (data.user) {
      setSession(data.session)
      setUser(data.user)
      loadProfile(data.user, { dedupe: true })
      void touchLastActive(data.user.id)
    }
    return data
  }

  const signOut = async () => {
    profileReqId.current += 1
    signingOutRef.current = false
    try {
      await supabase.rpc('admin_clear_pin_session')
    } catch {
      /* admin RPC irrelevant for most users */
    }
    await supabase.auth.signOut()
    setSession(null)
    setUser(null)
    setProfile(null)
    setPhoneVerificationExempt(false)
    profileIdRef.current = ''
    loadingUidRef.current = ''
    setProfileLoading(false)
    setProfileLoadError(false)
  }

  const updateProfile = async (updates) => {
    if (!user) throw new Error('Not authenticated')
    const next = { ...updates }
    if ('full_name' in next && next.full_name != null) {
      next.full_name = toPersonNameCase(next.full_name) || next.full_name
    }
    if ('name' in next && next.name != null) {
      next.name = toPersonNameCase(next.name) || next.name
    }
    const { data, error } = await supabase.from('profiles').update(next).eq('id', user.id).select(PROFILE_SAFE_SELECT).single()
    if (error) throw error
    const row = normalizeProfileRow(data)
    setProfile(row)
    const meta = { ...(user.user_metadata || {}) }
    let metaChanged = false
    if ('area' in updates && updates.area != null) {
      meta.area = updates.area
      metaChanged = true
    }
    if ('court_side' in updates) {
      meta.court_side = updates.court_side
      metaChanged = true
    }
    if ('birth_year' in updates) {
      meta.birth_year = updates.birth_year
      metaChanged = true
    }
    if ('birth_month' in updates) {
      meta.birth_month = updates.birth_month
      metaChanged = true
    }
    if ('birth_day' in updates) {
      meta.birth_day = updates.birth_day
      metaChanged = true
    }
    if ('availability' in updates && updates.availability != null) {
      meta.availability = updates.availability
      metaChanged = true
    }
    if ('play_style' in updates && updates.play_style != null) {
      meta.play_style = updates.play_style
      metaChanged = true
    }
    if ('full_name' in next && next.full_name != null) {
      meta.full_name = next.full_name
      metaChanged = true
    }
    if ('avatar' in updates && updates.avatar != null) {
      meta.avatar = updates.avatar
      metaChanged = true
    }
    if (metaChanged) {
      const { data: authData, error: metaErr } = await supabase.auth.updateUser({ data: meta })
      if (!metaErr && authData?.user) setUser(authData.user)
      else if (metaErr) console.warn('sync profile → auth metadata:', metaErr.message)
    }
    return row
  }

  const refreshProfile = useCallback(() => {
    if (user) loadProfile(user)
  }, [user, loadProfile])

  /** Genindlæs profiles-rækken uden fuldskærms-loading (fx efter DB-reset eller tab-skift). */
  const refreshProfileQuiet = useCallback(() => {
    if (user) loadProfile(user, { quiet: true })
  }, [user, loadProfile])

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        phoneVerificationExempt,
        loading,
        profileLoading,
        profileLoadError,
        signUp,
        signUpWithPhone,
        signIn,
        signInWithOAuth,
        signOut,
        updateProfile,
        refreshProfile,
        refreshProfileQuiet,
        touchLastActive,
      }}
    >
      {children}
      {banNotice && (
        <BanNoticeModal
          reason={banNotice.reason}
          onAcknowledge={() => {
            setBanNotice(null)
          }}
        />
      )}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
