const siteKey = () => String(process.env.TURNSTILE_SITE_KEY || "").trim();
const secretKey = () => String(process.env.TURNSTILE_SECRET_KEY || "").trim();

export const turnstileReady = () => Boolean(siteKey() && secretKey());
export const publicTurnstileKey = () => turnstileReady() ? siteKey() : null;

export async function verifyTurnstile(token, action, remoteIp) {
  if (!turnstileReady()) return;
  if (typeof token !== "string" || token.length < 1 || token.length > 2048) {
    throw Object.assign(new Error("Complétez la vérification de sécurité avant de continuer."), { status: 400 });
  }
  let result;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret: secretKey(), response: token, ...(remoteIp ? { remoteip: remoteIp } : {}) }),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error("Turnstile unavailable");
    result = await response.json();
  } catch {
    throw Object.assign(new Error("La vérification de sécurité est temporairement indisponible. Réessayez."), { status: 503 });
  }
  const expectedHost = new URL(process.env.PUBLIC_CLIENT_URL || "https://konzocrm.com").hostname;
  if (result.success !== true || result.action !== action ||
      process.env.NODE_ENV === "production" && result.hostname !== expectedHost) {
    throw Object.assign(new Error("Vérification de sécurité expirée ou invalide. Réessayez."), { status: 400 });
  }
}
