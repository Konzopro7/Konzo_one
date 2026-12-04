import { PRODUCT_NAME } from "../../../shared/brand.mjs";
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Eye,
  EyeOff,
  ArrowUpRight,
  ArrowRight,
  Layers,
  Check,
  FileText,
  Users,
  Receipt,
  ShieldCheck,
} from "lucide-react";
import { formatCurrency } from "../lib/format.js";
import { useAuth } from "../hooks/useAuth.jsx";
import api from "../lib/api.js";
import MfaLogin from "../components/MfaLogin.jsx";
import PasswordRecovery from "../components/PasswordRecovery.jsx";
import TurnstileWidget from "../components/TurnstileWidget.jsx";

const initialLogin = { email: "", password: "" };
const initialRegister = {
  agencyName: "",
  fullName: "",
  email: "",
  password: "",
  confirmPassword: "",
  planTier: "free",
};

function parseMode(searchParams) {
  const mode = String(searchParams.get("mode") || "").toLowerCase();
  return mode === "register" ? "register" : "login";
}

function parsePlan(searchParams) {
  const plan = String(searchParams.get("plan") || "").toLowerCase();
  return ["free", "pro", "premium"].includes(plan) ? plan : "free";
}

function parseNext(searchParams) {
  const next = String(searchParams.get("next") || "").trim();
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) {
    return "/dashboard";
  }
  return next;
}

function PlanPill({ activePlan }) {
  if (activePlan === "free") return <div className="rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm"><p className="font-semibold text-white">Plan Gratuit · 0 $/mois</p><p className="text-xs text-blue-100">1 utilisateur, 50 clients, sans automatisations. Aucune carte demandée.</p></div>;
  const amount =
    activePlan === "premium"
      ? Number(import.meta.env.VITE_PLAN_PRICE_PREMIUM_MONTHLY || 99)
      : Number(import.meta.env.VITE_PLAN_PRICE_PRO_MONTHLY || 49);

  return (
    <div className="rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm">
      <p className="text-blue-100">Plan sélectionné</p>
      <p className="mt-1 font-semibold text-white">
        {activePlan.toUpperCase()} - {formatCurrency(amount)}/mois
      </p>
      <p className="text-xs text-blue-100">30 jours d’essai avec carte enregistrée via Stripe, puis prélèvement mensuel sauf annulation.</p>
    </div>
  );
}

export default function LoginPage({ recoveryMode = null }) {
  const { isAuthenticated, user, login, register } = useAuth();
  const routeLocation=useLocation();
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState(() => parseMode(searchParams));
  const [sessionExpired] = useState(() => {
    if (typeof sessionStorage === "undefined") return false;
    const expired = sessionStorage.getItem("kz_session_expired") === "1";
    sessionStorage.removeItem("kz_session_expired");
    return expired;
  });
  const [loading, setLoading] = useState(false);
  const [challenge, setChallenge] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [turnstileSiteKey, setTurnstileSiteKey] = useState(null);
  const [turnstileConfigLoaded, setTurnstileConfigLoaded] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileCycle, setTurnstileCycle] = useState(0);
  const [loginForm, setLoginForm] = useState(initialLogin);
  const [registerForm, setRegisterForm] = useState(() => ({
    ...initialRegister,
    planTier: parsePlan(searchParams),
  }));
  const redirectAfterAuth = useMemo(
    () => mode === "register" ? (registerForm.planTier === "free" ? "/dashboard" : `/billing?start=${registerForm.planTier}`) : searchParams.has("next") ? parseNext(searchParams) : routeLocation.state?.from ? parseNext(new URLSearchParams({next:routeLocation.state.from})) : user?.isPlatformAdmin ? "/platform" : "/dashboard",
    [searchParams,routeLocation.state,user?.isPlatformAdmin,mode,registerForm.planTier],
  );

  useEffect(() => {
    setMode(parseMode(searchParams));
    setRegisterForm((prev) => ({
      ...prev,
      planTier: parsePlan(searchParams),
    }));
  }, [searchParams]);

  useEffect(() => {
    api.get("/auth/turnstile").then(({ data }) => setTurnstileSiteKey(data.siteKey || null))
      .catch(() => setTurnstileSiteKey(null)).finally(() => setTurnstileConfigLoaded(true));
  }, []);


  if (isAuthenticated && !recoveryMode) {
    return <Navigate to={redirectAfterAuth} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (mode === "register" && registerForm.password !== registerForm.confirmPassword) {
      toast.error("Les mots de passe ne correspondent pas.");
      return;
    }
    if (turnstileSiteKey && !turnstileToken) {
      toast.error("Attendez la vérification du formulaire avant de continuer.");
      return;
    }
    setLoading(true);
    try {
      const turnstile = turnstileSiteKey ? { turnstileToken } : {};
      const data = mode === "login" ? await login({ ...loginForm, ...turnstile }) : await register({ ...registerForm, ...turnstile });
      if (data.mfaRequired) {
        setChallenge(data);
        setLoginForm(prev => ({ ...prev, password: "" }));
        setRegisterForm(prev => ({ ...prev, password: "", confirmPassword: "" }));
      }
    } catch (error) {
      setTurnstileToken("");
      setTurnstileCycle((value) => value + 1);
      toast.error(
        error.response?.data?.message ||
          (error.request
            ? "API inaccessible. Vérifie que le serveur local est démarré."
            : "Action impossible."),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <section className="auth-story">
          <Link to="/pricing" className="auth-brand">
            <span className="brand-mark">
              <Layers size={25} />
            </span>
            <span>
              {PRODUCT_NAME.slice(0, 5)}<strong>{PRODUCT_NAME.slice(5)}</strong>
            </span>
          </Link>
          <div className="auth-story-copy">
            <span className="auth-kicker">
              LE QUOTIDIEN DE VOTRE AGENCE, SIMPLIFIÉ
            </span>
            <h1>
              Moins de gestion.
              <br />
              <span>Plus de relations.</span>
            </h1>
            <p>
              Clients, devis et finances : retrouvez l’essentiel dans un espace
              pensé pour faire avancer votre agence.
            </p>
          </div>
          <div
            className="auth-workflow"
            aria-label="Du premier contact au paiement"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-300">
                Un parcours. Tout est connecté.
              </p>
              <ArrowUpRight size={18} className="text-teal-300" />
            </div>
            <div className="workflow-steps">
              {[
                [Users, "Client", "Une relation"],
                [FileText, "Devis", "Une proposition"],
                [Receipt, "Facture", "Un résultat"],
              ].map(([Icon, label, detail], index) => (
                <div className="workflow-step" key={label}>
                  <span>
                    <Icon size={22} />
                  </span>
                  <strong>{label}</strong>
                  <small>{detail}</small>
                  {index < 2 && (
                    <ArrowRight className="workflow-arrow" size={16} />
                  )}
                </div>
              ))}
            </div>
            <div className="workflow-footer">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-300" />
              Votre activité, du premier échange au paiement.
            </div>
          </div>
          {mode === "register" && !recoveryMode && (
            <PlanPill activePlan={registerForm.planTier} />
          )}
          <div className="auth-benefits">
            <span>
              <Check size={15} />
              Plan gratuit ou essai Pro/Premium
            </span>
            <span>
              <Check size={15} />
              Un espace pour toute l’équipe
            </span>
          </div>
          <p className="auth-story-footer">
            {PRODUCT_NAME} <span>CRM & gestion d’agence</span>
          </p>
        </section>

        <section className="auth-form-panel">
          <div className="mb-8">
            <span className="eyebrow">VOTRE ESPACE PROFESSIONNEL</span>
            <h2 className="mt-3 font-heading text-3xl font-semibold tracking-tight text-slate-900">
              {recoveryMode ? (recoveryMode === "reset" ? "Choisissez votre mot de passe." : "Retrouvez votre accès.") : mode === "login"
                ? "Heureux de vous revoir."
                : "Votre prochaine étape."}
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-500">
              {recoveryMode ? (recoveryMode === "reset" ? "Définissez un nouveau mot de passe pour votre compte." : "Recevez un lien sécurisé pour réinitialiser votre mot de passe.") : mode === "login"
                ? "Connectez-vous pour retrouver votre équipe et vos projets."
                : "Créez votre espace et découvrez une nouvelle façon de travailler."}
            </p>
          </div>

          {sessionExpired && mode === "login" && !recoveryMode && (
            <p role="alert" className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Votre session a expiré après 10 minutes d’inactivité. Reconnectez-vous pour continuer.
            </p>
          )}

          {recoveryMode ? <PasswordRecovery key={recoveryMode} mode={recoveryMode} /> : challenge ? <MfaLogin challenge={challenge} onBack={() => { setChallenge(null); setMode("login"); }} /> : <>
          <div className="mb-6 flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={[
                "flex-1 rounded-lg px-4 py-2 text-sm font-semibold transition",
                mode === "login"
                  ? "bg-white text-brand-500"
                  : "text-slate-500 hover:text-slate-800",
              ].join(" ")}
            >
              Connexion
            </button>
            <button
              type="button"
              onClick={() => setMode("register")}
              className={[
                "flex-1 rounded-lg px-4 py-2 text-sm font-semibold transition",
                mode === "register"
                  ? "bg-white text-brand-500"
                  : "text-slate-500 hover:text-slate-800",
              ].join(" ")}
            >
              Créer un compte
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <>
                <div>
                  <label className="field-label">Nom de l'agence</label>
                  <input
                    className="field-input"
                    placeholder="Ex. : Studio Horizon"
                    value={registerForm.agencyName}
                    onChange={(event) =>
                      setRegisterForm((prev) => ({
                        ...prev,
                        agencyName: event.target.value,
                      }))
                    }
                    required
                  />
                </div>
                <div>
                  <label className="field-label">Nom complet</label>
                  <input
                    className="field-input"
                    value={registerForm.fullName}
                    onChange={(event) =>
                      setRegisterForm((prev) => ({
                        ...prev,
                        fullName: event.target.value,
                      }))
                    }
                    required
                  />
                </div>
                <div>
                  <label className="field-label">Votre plan</label>
                  <select
                    className="field-input"
                    value={registerForm.planTier}
                    onChange={(event) =>
                      setRegisterForm((prev) => ({
                        ...prev,
                        planTier: ["free", "pro", "premium"].includes(event.target.value) ? event.target.value : "free",
                      }))
                    }
                  >
                    <option value="free">Gratuit · sans carte</option>
                    <option value="pro">Pro · 49 $/mois après 30 jours</option>
                    <option value="premium">Premium · 99 $/mois après 30 jours</option>
                  </select>
                </div>
              </>
            )}

            <div>
              <label className="field-label">Email professionnel</label>
              <input
                type="email"
                autoComplete="email"
                placeholder="vous@agence.ca"
                aria-label="Email professionnel"
                className="field-input"
                value={mode === "login" ? loginForm.email : registerForm.email}
                onChange={(event) => {
                  const value = event.target.value;
                  if (mode === "login") {
                    setLoginForm((prev) => ({ ...prev, email: value }));
                  } else {
                    setRegisterForm((prev) => ({ ...prev, email: value }));
                  }
                }}
                required
              />
            </div>

            <div>
              <label className="field-label">Mot de passe</label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  aria-label="Mot de passe"
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  placeholder="Votre mot de passe"
                  className="field-input pr-12"
                  value={
                    mode === "login"
                      ? loginForm.password
                      : registerForm.password
                  }
                  onChange={(event) => {
                    const value = event.target.value;
                    if (mode === "login") {
                      setLoginForm((prev) => ({ ...prev, password: value }));
                    } else {
                      setRegisterForm((prev) => ({ ...prev, password: value }));
                    }
                  }}
                  minLength={mode === "register" ? 8 : 1}
                  required
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-400 transition hover:text-brand-600"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={
                    showPassword
                      ? "Masquer le mot de passe"
                      : "Afficher le mot de passe"
                  }
                  title={
                    showPassword
                      ? "Masquer le mot de passe"
                      : "Afficher le mot de passe"
                  }
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>

            {mode === "register" && <>
              <div>
                <label className="field-label" htmlFor="confirm-password">Confirmer le mot de passe</label>
                <input id="confirm-password" type={showPassword ? "text" : "password"} autoComplete="new-password"
                  className="field-input" value={registerForm.confirmPassword}
                  onChange={(event) => setRegisterForm((prev) => ({ ...prev, confirmPassword: event.target.value }))} required />
                {registerForm.confirmPassword && registerForm.password !== registerForm.confirmPassword &&
                  <p role="alert" className="mt-1 text-xs text-red-600">Les mots de passe ne correspondent pas.</p>}
              </div>
            </>}

            {turnstileSiteKey && <TurnstileWidget key={`${mode}-${turnstileCycle}`} siteKey={turnstileSiteKey}
              action={mode === "register" ? "register" : "login"} onToken={setTurnstileToken} />}

            <button
              type="submit"
              className="btn-primary mt-2 w-full"
              disabled={loading || !turnstileConfigLoaded}
            >
              {loading
                ? "Traitement..."
                : mode === "login"
                  ? "Accéder à mon espace"
                  : "Créer mon compte"}
            </button>
            {mode === "register" && registerForm.planTier !== "free" && <p className="text-xs leading-5 text-slate-500">Stripe demandera votre moyen de paiement avant le début de l’essai de 30 jours. Le plan choisi sera prélevé automatiquement chaque mois après l’essai, sauf annulation avant la fin.</p>}
          </form>
          {mode === "login" && <div className="mt-4 text-right"><Link to="/forgot-password" className="text-sm font-semibold text-brand-600 hover:underline">Mot de passe oublié ?</Link></div>}
          </>}

          <p className="mt-5 flex items-center justify-center gap-2 text-xs text-slate-400">
            <ShieldCheck size={14} />
            Un accès personnel à votre espace de travail
          </p>
          <p className="mt-4 text-center text-xs text-slate-500">
            Besoin de comparer les plans ?{" "}
            <Link
              to="/pricing"
              className="font-semibold text-brand-600 hover:underline"
            >
              Voir la tarification
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
