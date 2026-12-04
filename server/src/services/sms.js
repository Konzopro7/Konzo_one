import twilio from "twilio";

export const isCanadianPhone = (value) => /^\+1[2-9]\d{9}$/.test(String(value || ""));

export function smsWebhookUrl() {
  return `${(process.env.API_URL || "http://localhost:4000").replace(/\/+$/, "")}/api/sms/webhook`;
}

export function smsStatusUrl() {
  return `${(process.env.API_URL || "http://localhost:4000").replace(/\/+$/, "")}/api/sms/status`;
}

export function smsReady() {
  return Boolean(
    /^AC[a-f0-9]{32}$/i.test(process.env.TWILIO_ACCOUNT_SID || "") &&
    process.env.TWILIO_AUTH_TOKEN
  );
}

export function validSmsWebhook(signature, params, url = smsWebhookUrl()) {
  if (!smsReady() || !signature) return false;
  return twilio.validateRequest(process.env.TWILIO_AUTH_TOKEN, signature, url, params);
}

export async function sendSms({ from, to, body }) {
  if (!smsReady() || !isCanadianPhone(from) || !isCanadianPhone(to)) {
    throw new Error("Configuration SMS ou numéro canadien invalide. Aucun SMS envoyé.");
  }
  const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  return client.messages.create({ from, to, body, statusCallback: smsStatusUrl() });
}
