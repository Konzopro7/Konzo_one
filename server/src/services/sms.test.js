import assert from "node:assert/strict";
import { test } from "node:test";
import twilio from "twilio";
import { isCanadianPhone, smsReady, smsWebhookUrl, validSmsWebhook } from "./sms.js";

test("SMS sender and recipient require Canadian E.164 numbers", () => {
  assert.equal(isCanadianPhone("+15145550123"), true);
  assert.equal(isCanadianPhone("5145550123"), false);
  assert.equal(isCanadianPhone("+33612345678"), false);
});

test("SMS webhook fails closed without credentials or signature", t => {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  t.after(() => {
    if (sid === undefined) delete process.env.TWILIO_ACCOUNT_SID; else process.env.TWILIO_ACCOUNT_SID = sid;
    if (token === undefined) delete process.env.TWILIO_AUTH_TOKEN; else process.env.TWILIO_AUTH_TOKEN = token;
  });
  delete process.env.TWILIO_ACCOUNT_SID;
  delete process.env.TWILIO_AUTH_TOKEN;
  assert.equal(smsReady(), false);
  assert.equal(validSmsWebhook("signature", { Body: "Bonjour" }), false);
  assert.match(smsWebhookUrl(), /\/api\/sms\/webhook$/);
});

test("SMS webhook validates Twilio's signed URL and form fields", t => {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  t.after(() => {
    if (sid === undefined) delete process.env.TWILIO_ACCOUNT_SID; else process.env.TWILIO_ACCOUNT_SID = sid;
    if (token === undefined) delete process.env.TWILIO_AUTH_TOKEN; else process.env.TWILIO_AUTH_TOKEN = token;
  });
  process.env.TWILIO_ACCOUNT_SID = `AC${"a".repeat(32)}`;
  process.env.TWILIO_AUTH_TOKEN = "fixture-token";
  const url = "https://konzocrm.com/api/sms/webhook";
  const params = { From: "+15145550123", To: "+14165550123", Body: "Bonjour" };
  const signature = twilio.getExpectedTwilioSignature(process.env.TWILIO_AUTH_TOKEN, url, params);
  assert.equal(validSmsWebhook(signature, params, url), true);
  assert.equal(validSmsWebhook(signature, { ...params, Body: "modifié" }, url), false);
  assert.equal(validSmsWebhook(signature, params, `${url}/wrong`), false);
});
