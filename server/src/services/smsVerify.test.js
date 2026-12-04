import test from "node:test";
import assert from "node:assert/strict";
import { checkMfaSms, sendMfaSms, smsMfaReady, validMfaPhone } from "./smsVerify.js";

test("SMS MFA requires valid Verify configuration and international numbers", async (t) => {
  assert.equal(validMfaPhone("5145550123"), false);
  assert.equal(validMfaPhone("+15145550123"), true);
  const keys = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_VERIFY_SERVICE_SID"];
  const before = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.TWILIO_ACCOUNT_SID = `AC${"a".repeat(32)}`;
  process.env.TWILIO_AUTH_TOKEN = "fixture-token";
  process.env.TWILIO_VERIFY_SERVICE_SID = `VA${"b".repeat(32)}`;
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push({ url, body: String(options.body) });
    return new Response(JSON.stringify({ status: String(url).endsWith("/Verifications") ? "pending" : "approved" }),
      { status: 200, headers: { "Content-Type": "application/json" } });
  });
  try {
    assert.equal(smsMfaReady(), true);
    assert.equal(await sendMfaSms("+15145550123"), true);
    assert.equal(await checkMfaSms("+15145550123", "123456"), true);
    assert.equal(await checkMfaSms("+15145550123", "bad"), false);
    assert.equal(requests.length, 2);
    assert.match(requests[0].body, /Channel=sms/);
    assert.match(requests[1].body, /Code=123456/);
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
