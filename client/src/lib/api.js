import axios from "axios";
import { clearStoredSession, sessionIsIdle } from "./sessionActivity.js";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:4000/api"
});

api.interceptors.request.use((config) => {
  let token = localStorage.getItem("kz_token");
  if (token && sessionIsIdle()) {
    clearStoredSession();
    sessionStorage.setItem("kz_session_expired", "1");
    window.dispatchEvent(new Event("kz-session-expired"));
    token = null;
  }
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const code = error?.response?.data?.code;

    if (typeof window !== "undefined" && status === 401 && code === "SESSION_EXPIRED") {
      clearStoredSession();
      sessionStorage.setItem("kz_session_expired", "1");
      window.dispatchEvent(new Event("kz-session-expired"));
    }

    if (
      typeof window !== "undefined" &&
      status === 402 &&
      code === "SUBSCRIPTION_REQUIRED"
    ) {
      const base = import.meta.env.BASE_URL || "/";
      const target = `${base.replace(/\/?$/, "/")}billing`;
      if (!window.location.pathname.includes("/billing")) {
        window.location.assign(target);
      }
    }

    return Promise.reject(error);
  }
);

export default api;
