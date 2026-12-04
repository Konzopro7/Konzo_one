import { createContext, useContext, useEffect, useMemo, useState } from "react";
import api from "../lib/api.js";
import { clearStoredSession, LAST_ACTIVITY_KEY, lastActivity, recordActivity, sessionIsIdle, SESSION_IDLE_MS } from "../lib/sessionActivity.js";

const AuthContext = createContext(null);

const TOKEN_KEY = "kz_token";
const USER_KEY = "kz_user";

function readStoredUser() {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    localStorage.removeItem(USER_KEY);
    return null;
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => {
    if (localStorage.getItem(TOKEN_KEY) && sessionIsIdle()) {
      clearStoredSession();
      sessionStorage.setItem("kz_session_expired", "1");
    }
    return localStorage.getItem(TOKEN_KEY);
  });
  const [user, setUser] = useState(() => localStorage.getItem(TOKEN_KEY) ? readStoredUser() : null);
  const [isBooting, setIsBooting] = useState(true);

  function clearSession() {
    clearStoredSession();
    setToken(null);
    setUser(null);
  }

  function expireSession() {
    sessionStorage.setItem("kz_session_expired", "1");
    clearSession();
  }

  function storeSession(nextToken, nextUser) {
    recordActivity();
    localStorage.setItem(TOKEN_KEY, nextToken);
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
  }

  async function login(payload) {
    const { data } = await api.post("/auth/login", payload);
    if (data.token && data.user) storeSession(data.token, data.user);
    return data;
  }

  async function register(payload) {
    const { data } = await api.post("/auth/register", payload);
    if (data.token && data.user) storeSession(data.token, data.user);
    return data;
  }

  function logout() {
    if (token) api.post("/auth/logout", {}, { headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    clearSession();
  }

  async function refreshUser() {
    const { data } = await api.get("/auth/me");
    setUser(data.user);
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));
    return data.user;
  }

  async function dismissWelcomeGuide() {
    const currentUserId = user?.id;
    await api.put("/auth/onboarding");
    setUser((current) => {
      if (!current || current.id !== currentUserId) return current;
      const updated = { ...current, needsWelcomeGuide: false };
      localStorage.setItem(USER_KEY, JSON.stringify(updated));
      return updated;
    });
  }

  async function updateProfile(payload) {
    const currentUserId = user?.id;
    const { data } = await api.put("/auth/profile", payload);
    setUser((current) => {
      if (!current || current.id !== currentUserId) return current;
      const updated = { ...current, fullName: data.fullName, avatarUrl: data.avatarUrl };
      localStorage.setItem(USER_KEY, JSON.stringify(updated));
      return updated;
    });
    return data;
  }

  useEffect(() => {
    if (!token) {
      setIsBooting(false);
      return;
    }

    if (sessionIsIdle()) {
      expireSession();
      setIsBooting(false);
      return;
    }

    let active = true;
    api
      .get("/auth/me")
      .then(({ data }) => {
        if (!active) {
          return;
        }
        setUser(data.user);
        localStorage.setItem(USER_KEY, JSON.stringify(data.user));
      })
      .catch(() => {
        if (active) {
          clearSession();
        }
      })
      .finally(() => {
        if (active) {
          setIsBooting(false);
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let timer;
    let lastPing = Date.now();
    let lastPointerMove = 0;
    const expire = () => { expireSession(); };
    const schedule = () => {
      clearTimeout(timer);
      const remaining = lastActivity() + SESSION_IDLE_MS - Date.now();
      if (remaining <= 0) { expire(); return; }
      timer = setTimeout(() => {
        if (sessionIsIdle()) expire(); else schedule();
      }, remaining);
    };
    const onInteraction = event => {
      const now = Date.now();
      if (event.type === "pointermove") {
        if (now - lastPointerMove < 5000) return;
        lastPointerMove = now;
      }
      if (sessionIsIdle()) { expire(); return; }
      recordActivity(now);
      schedule();
      if (now - lastPing >= 30_000) {
        lastPing = now;
        api.post("/auth/activity").catch(error => {
          if (error.response?.status === 401) expire();
        });
      }
    };
    const onVisibility = () => { if (document.visibilityState === "visible") schedule(); };
    const onStorage = event => {
      if (event.key === TOKEN_KEY && !event.newValue) clearSession();
      else if (event.key === TOKEN_KEY && event.newValue !== token) {
        setToken(event.newValue);
        setUser(readStoredUser());
        setIsBooting(true);
      }
      else if (event.key === LAST_ACTIVITY_KEY && localStorage.getItem(TOKEN_KEY)) schedule();
    };
    window.addEventListener("pointerdown", onInteraction);
    window.addEventListener("pointermove", onInteraction);
    window.addEventListener("keydown", onInteraction);
    window.addEventListener("touchstart", onInteraction);
    window.addEventListener("wheel", onInteraction);
    window.addEventListener("storage", onStorage);
    window.addEventListener("kz-session-expired", expire);
    document.addEventListener("visibilitychange", onVisibility);
    schedule();
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", onInteraction);
      window.removeEventListener("pointermove", onInteraction);
      window.removeEventListener("keydown", onInteraction);
      window.removeEventListener("touchstart", onInteraction);
      window.removeEventListener("wheel", onInteraction);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("kz-session-expired", expire);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [token]);

  const value = useMemo(
    () => ({
      token,
      user,
      isAuthenticated: Boolean(token),
      isAdmin: user?.role === "admin",
      isFinance: user?.role === "finance",
      isCommercial: user?.role === "commercial",
      isReadOnly: user?.role === "readonly",
      isPlatformAdmin: Boolean(user?.isPlatformAdmin),
      isBooting,
      login,
      register,
      completeLogin: (data) => { if (data.token && data.user) storeSession(data.token, data.user); },
      logout,
      refreshUser,
      dismissWelcomeGuide,
      updateProfile
    }),
    [token, user, isBooting]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth doit être utilisé dans AuthProvider.");
  }
  return context;
}
