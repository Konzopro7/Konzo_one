const serviceSid = () => String(process.env.TWILIO_VERIFY_SERVICE_SID || "");
const accountSid = () => String(process.env.TWILIO_ACCOUNT_SID || "");
const authToken = () => String(process.env.TWILIO_AUTH_TOKEN || "");

export const validMfaPhone = (phone) => /^\+[1-9]\d{7,14}$/.test(String(phone || ""));

export function smsMfaReady() {
  return /^AC[0-9a-fA-F]{32}$/.test(accountSid()) &&
    /^VA[0-9a-fA-F]{32}$/.test(serviceSid()) && authToken().length > 0;
}

async function verifyRequest(resource, values) {
  if (!smsMfaReady()) {
    const error = new Error("La vérification par SMS n'est pas configurée. Utilisez une application d'authentification.");
    error.status = 503;
    throw error;
  }
  const response = await fetch(`https://verify.twilio.com/v2/Services/${serviceSid()}/${resource}`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${accountSid()}:${authToken()}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams(values),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) {
    if (resource === "VerificationCheck" && response.status === 404) return { status: "invalid" };
    const error = new Error(response.status >= 500 ? "Le service SMS est temporairement indisponible." : "Impossible d'envoyer ou de vérifier le code SMS. Réessayez plus tard.");
    error.status = response.status >= 500 ? 503 : 400;
    throw error;
  }
  return response.json();
}

export async function sendMfaSms(phone) {
  if (!validMfaPhone(phone)) throw Object.assign(new Error("Numéro de téléphone invalide. Utilisez le format international, par exemple +15145550123."), { status: 400 });
  const result = await verifyRequest("Verifications", { To: phone, Channel: "sms" });
  return result.status === "pending";
}

export async function checkMfaSms(phone, code) {
  if (!validMfaPhone(phone) || !/^\d{6}$/.test(String(code))) return false;
  const result = await verifyRequest("VerificationCheck", { To: phone, Code: code });
  return result.status === "approved";
}
