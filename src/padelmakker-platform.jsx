import { useState, useEffect, useCallback, useRef, lazy, Suspense } from "react";
import { Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "./lib/AuthContext";
import { supabase } from "./lib/supabase";
import { canAccessDashboard } from "./lib/profileUtils";
import {
  isPhoneVerificationExempt,
  shouldRequireEmailVerification,
  shouldRequirePhoneVerification,
} from "./lib/phoneVerification";
import { needsLoginCompletenessPage } from "./lib/profileCompleteness";
import { readPendingSignupEmail } from "./lib/signupEmailPending";
import { font, theme, btn } from "./lib/platformTheme";
import { ConfirmDialogProvider } from "./lib/ConfirmDialogProvider";
import { LandingPage } from "./pages/LandingPage";
import { preloadable } from "./lib/preloadable";
import { readStorageKeys, shouldPreloadApp } from "./lib/appStart.js";
import { AppStartScreen } from "./components/AppStartScreen";
import {
  readAuthReturnFromSearch,
  consumeAuthReturnPath,
  mapAuthReturnToDashboardPath,
  loggedOutTarget,
} from "./lib/authReturnPath";

const ResetPasswordPageLazy = lazy(() =>
  import("./pages/ResetPasswordPage").then((m) => ({ default: m.ResetPasswordPage }))
);
const LoginPageLazy = lazy(() =>
  import("./pages/LoginPage").then((m) => ({ default: m.LoginPage }))
);
const OnboardingPageLazy = lazy(() =>
  import("./pages/OnboardingPage").then((m) => ({ default: m.OnboardingPage }))
);
import { CookieNoticeBar } from "./components/CookieNoticeBar";
import { AppToast } from "./components/AppToast";
import { resolveToastType, toastDurationMs } from "./lib/toastUtils";
import { REFRESH_FAILED_TOAST } from "./lib/userFacingErrors";

const PrivacyPageLazy = lazy(() => import("./pages/PrivacyPage").then((m) => ({ default: m.PrivacyPage })));
const TermsPageLazy = lazy(() => import("./pages/TermsPage").then((m) => ({ default: m.TermsPage })));
const CookiesPageLazy = lazy(() => import("./pages/CookiesPage").then((m) => ({ default: m.CookiesPage })));
const OmPageLazy = lazy(() => import("./pages/OmPage").then((m) => ({ default: m.OmPage })));
const FaqPageLazy = lazy(() => import("./pages/FaqPage").then((m) => ({ default: m.FaqPage })));
const EloExplainerPageLazy = lazy(() => import("./pages/EloExplainerPage").then((m) => ({ default: m.EloExplainerPage })));
const PublicEventsPageLazy = lazy(() => import("./pages/PublicEventsPage").then((m) => ({ default: m.PublicEventsPage })));
const CourtsIndexPageLazy = lazy(() => import("./pages/CourtsPage").then((m) => ({ default: m.CourtsIndexPage })));
const CityCourtsPageLazy = lazy(() => import("./pages/CourtsPage").then((m) => ({ default: m.CityCourtsPage })));
const PublicMatchPageLazy = lazy(() => import("./pages/PublicMatchPage").then((m) => ({ default: m.PublicMatchPage })));
const PublicTournamentPageLazy = lazy(() => import("./pages/PublicTournamentPage").then((m) => ({ default: m.PublicTournamentPage })));
const DashboardPageLazy = preloadable(() => import("./dashboard/DashboardPage"), (m) => m.DashboardPage);
if (shouldPreloadApp(window.location.pathname, readStorageKeys())) void DashboardPageLazy.preload();
const EmailUnsubscribePageLazy = lazy(() => import("./pages/EmailUnsubscribePage").then((m) => ({ default: m.EmailUnsubscribePage })));
const HelpContactPageLazy = lazy(() => import("./pages/HelpContactPage").then((m) => ({ default: m.HelpContactPage })));
const InstallAppPageLazy = lazy(() => import("./pages/InstallAppPage").then((m) => ({ default: m.InstallAppPage })));
const NotFoundPageLazy = lazy(() => import("./pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })));
const SignupEmailSentPageLazy = lazy(() => import("./pages/SignupEmailSentPage").then((m) => ({ default: m.SignupEmailSentPage })));
const PhoneVerificationPageLazy = lazy(() => import("./pages/PhoneVerificationPage").then((m) => ({ default: m.PhoneVerificationPage })));
const CompleteProfilePageLazy = lazy(() => import("./pages/CompleteProfilePage").then((m) => ({ default: m.CompleteProfilePage })));
const CampaignRulesPageLazy = lazy(() => import("./pages/CampaignRulesPage").then((m) => ({ default: m.CampaignRulesPage })));
export default function PadelMakker() {
  const { user, profile, loading, profileLoading, profileLoadError, phoneVerificationExempt, refreshProfile, signOut } = useAuth();
  const hasProfile = Boolean(user && profile);
  const phoneExempt = hasProfile && isPhoneVerificationExempt(user, profile, phoneVerificationExempt);
  const onboardingComplete = hasProfile && canAccessDashboard(user, profile, { phoneExempt });
  const canUseApp = onboardingComplete;
  const pendingEmail = readPendingSignupEmail()?.email || "";
  const requiresProfileCompleteness = Boolean(
    user && canUseApp && needsLoginCompletenessPage(user, profile, { phoneExempt, pendingEmail }),
  );
  const requiresEmailVerification = Boolean(
    user && !requiresProfileCompleteness && shouldRequireEmailVerification(user, { pendingEmail }),
  );
  const requiresPhoneVerification = canUseApp && !requiresProfileCompleteness && !requiresEmailVerification && shouldRequirePhoneVerification(user, profile, phoneVerificationExempt);
  const defaultAuthedPath = requiresProfileCompleteness
    ? "/profil/fuldfoer"
    : requiresEmailVerification
      ? "/opret/bekraeft-email"
      : requiresPhoneVerification
        ? "/opret/bekraeft-telefon"
        : "/dashboard";
  const emailConfirmState = requiresEmailVerification && (user?.email || pendingEmail)
    ? { email: String(user?.email || pendingEmail).trim() }
    : undefined;
  const dashboardGate = canUseApp
    ? requiresProfileCompleteness
      ? <Navigate to="/profil/fuldfoer" replace />
      : requiresEmailVerification
        ? <Navigate to="/opret/bekraeft-email" replace state={emailConfirmState} />
        : requiresPhoneVerification
          ? <Navigate to="/opret/bekraeft-telefon" replace />
          : null
    : null;
  const [toast, setToast] = useState(/** @type {{ message: string, type: 'success'|'error'|'info' } | null} */ (null));
  const [resetMode, setResetMode] = useState(false);
  const toastTimerRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const showPublicLanding = new URLSearchParams(location.search).get("forside") === "1";

  // Lige logget ind: hent appens sider, mens profilen hentes.
  const isLoggedIn = Boolean(user);
  // Loggede man selv ud (eller slettede kontoen), skal man ikke bedes om at logge ind igen.
  const [hasBeenLoggedIn, setHasBeenLoggedIn] = useState(false);
  useEffect(() => {
    if (!isLoggedIn) return;
    setHasBeenLoggedIn(true);
    void DashboardPageLazy.preload();
  }, [isLoggedIn]);

  useEffect(() => {
    readAuthReturnFromSearch(location.search);
  }, [location.search]);

  useEffect(() => {
    if (!canUseApp || requiresProfileCompleteness || requiresEmailVerification || requiresPhoneVerification) return;
    const returnPath = consumeAuthReturnPath();
    if (!returnPath) return;
    navigate(mapAuthReturnToDashboardPath(returnPath), { replace: true });
  }, [canUseApp, requiresProfileCompleteness, requiresEmailVerification, requiresPhoneVerification, navigate]);
  const showToast = useCallback((msg, type) => {
    const message = String(msg || '');
    // "Du blev ikke tilmeldt" må ikke straks blive dækket af "Kunne ikke hente nyt".
    if (message === REFRESH_FAILED_TOAST && toastTimerRef.current) return;
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    const tone = resolveToastType(type, message);
    setToast({ message, type: tone });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, toastDurationMs(tone));
  }, []);
  const handleLogout = useCallback(async () => {
    await signOut();
    navigate("/", { replace: true });
  }, [navigate, signOut]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setResetMode(true);
      }
    });
    return () => {
      subscription.unsubscribe();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  if (loading || (user && profileLoading && !profile && !profileLoadError)) {
    return <AppStartScreen />;
  }

  if (user && !profile && profileLoadError) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, minHeight: "100dvh", background: theme.bg, padding: 24, textAlign: "center", fontFamily: font }}>
        <p style={{ margin: 0, fontSize: 15, color: theme.text, maxWidth: 320 }}>
          Kunne ikke hente din profil. Tjek forbindelsen og prøv igen.
        </p>
        <button
          type="button"
          onClick={() => refreshProfile()}
          style={{ ...btn(true), padding: "10px 20px", fontSize: 14 }}
        >
          Prøv igen
        </button>
        <button
          type="button"
          onClick={() => { void signOut(); }}
          style={{ background: "transparent", color: theme.textMid, border: "none", fontSize: 13, cursor: "pointer", fontFamily: font }}
        >
          Log ud
        </button>
      </div>
    );
  }

  if (resetMode) {
    return (
      <ConfirmDialogProvider>
        <div className="pm-root" style={{ fontFamily: font, background: theme.bg, minHeight: "100dvh", color: theme.text }}>
          {toast && <AppToast message={toast.message} type={toast.type} />}
          <Suspense fallback={<div className="pm-spinner" style={{ margin: "40px auto" }} />}>
            <ResetPasswordPageLazy onDone={() => { setResetMode(false); navigate("/dashboard"); showToast("Adgangskode opdateret!", "success"); }} />
          </Suspense>
          <CookieNoticeBar />
        </div>
      </ConfirmDialogProvider>
    );
  }

  return (
    <ConfirmDialogProvider>
      <div className="pm-root" style={{ fontFamily: font, background: theme.bg, minHeight: "100dvh", color: theme.text, position: "relative" }}>
        {toast && <AppToast message={toast.message} type={toast.type} />}
        <Suspense
          fallback={<AppStartScreen />}
        >
          <Routes>
            <Route
              path="/"
              element={
                canUseApp && !showPublicLanding
                  ? <Navigate to={defaultAuthedPath} replace />
                  : hasProfile && !showPublicLanding
                    ? <Navigate to="/opret" replace />
                    : <LandingPage />
              }
            />
            <Route path="/login" element={canUseApp ? <Navigate to={defaultAuthedPath} replace /> : hasProfile ? <Navigate to="/opret" replace /> : <LoginPageLazy />} />
            <Route path="/opret" element={canUseApp ? <Navigate to={defaultAuthedPath} replace /> : <OnboardingPageLazy />} />
            <Route
              path="/opret/bekraeft-email"
              element={
                requiresProfileCompleteness
                  ? <Navigate to="/profil/fuldfoer" replace />
                  : requiresEmailVerification
                    ? <SignupEmailSentPageLazy />
                    : canUseApp
                      ? <Navigate to={defaultAuthedPath} replace />
                      : <SignupEmailSentPageLazy />
              }
            />
            <Route
              path="/opret/bekraeft-telefon"
              element={
                canUseApp
                  ? (requiresProfileCompleteness
                    ? <Navigate to="/profil/fuldfoer" replace />
                    : requiresPhoneVerification
                      ? <PhoneVerificationPageLazy />
                      : <Navigate to={defaultAuthedPath} replace />)
                  : <PhoneVerificationPageLazy />
              }
            />
            <Route
              path="/profil/fuldfoer"
              element={
                canUseApp
                  ? (requiresProfileCompleteness
                    ? <CompleteProfilePageLazy />
                    : <Navigate to={defaultAuthedPath} replace />)
                  : <Navigate to="/login" replace />
              }
            />
            <Route path="/privatlivspolitik" element={<PrivacyPageLazy />} />
            <Route path="/handelsbetingelser" element={<TermsPageLazy />} />
            <Route path="/cookies" element={<CookiesPageLazy />} />
            <Route path="/om" element={<OmPageLazy />} />
            <Route path="/faq" element={<FaqPageLazy />} />
            <Route path="/elo" element={<EloExplainerPageLazy />} />
            <Route path="/kampagne/forste-200" element={<CampaignRulesPageLazy />} />
            <Route path="/events" element={<PublicEventsPageLazy />} />
            <Route path="/baner" element={<CourtsIndexPageLazy />} />
            <Route path="/baner/:by" element={<CityCourtsPageLazy />} />
            <Route path="/kamp/:matchId" element={<PublicMatchPageLazy />} />
            <Route path="/turnering/:tournamentId" element={<PublicTournamentPageLazy />} />
            <Route path="/hjaelp" element={<HelpContactPageLazy />} />
            <Route path="/afmeld" element={<EmailUnsubscribePageLazy />} />
            <Route path="/app" element={<InstallAppPageLazy />} />
            <Route
              path="/dashboard/*"
              element={
                dashboardGate
                  ?? (canUseApp
                    ? <DashboardPageLazy user={profile} onLogout={handleLogout} showToast={showToast} />
                    : hasProfile
                      ? <Navigate to="/opret" replace />
                      : <Navigate to={user || hasBeenLoggedIn ? "/" : loggedOutTarget(location.pathname, location.search)} replace />)
              }
            />
            <Route path="*" element={<NotFoundPageLazy />} />
          </Routes>
        </Suspense>
        <CookieNoticeBar />
      </div>
    </ConfirmDialogProvider>
  );
}
