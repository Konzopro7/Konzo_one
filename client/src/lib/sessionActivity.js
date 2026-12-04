export const SESSION_IDLE_MS = 10 * 60 * 1000;
export const LAST_ACTIVITY_KEY = "kz_last_activity";

export function lastActivity(storage = localStorage) {
  const value = Number(storage.getItem(LAST_ACTIVITY_KEY));
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function sessionIsIdle(now = Date.now(), storage = localStorage) {
  const last = lastActivity(storage);
  return !last || now - last >= SESSION_IDLE_MS || now < last;
}

export function recordActivity(now = Date.now(), storage = localStorage) {
  storage.setItem(LAST_ACTIVITY_KEY, String(now));
}

export function clearStoredSession(storage = localStorage) {
  storage.removeItem("kz_token");
  storage.removeItem("kz_user");
  storage.removeItem(LAST_ACTIVITY_KEY);
}
