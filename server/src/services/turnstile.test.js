import test from "node:test";
import assert from "node:assert/strict";
import { publicTurnstileKey, verifyTurnstile } from "./turnstile.js";

test("Turnstile validates login and registration tokens server-side when configured", async (t) => {
  const names = ["TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY", "PUBLIC_CLIENT_URL", "NODE_ENV"];
  const before = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  process.env.TURNSTILE_SITE_KEY = "public-fixture";
  process.env.TURNSTILE_SECRET_KEY = "private-fixture";
  process.env.PUBLIC_CLIENT_URL = "https://konzocrm.com";
  process.env.NODE_ENV = "production";
  let response = { success: true, action: "login", hostname: "konzocrm.com" };
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push({ url, body: String(options.body) });
    return new Response(JSON.stringify(response), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  try {
    assert.equal(publicTurnstileKey(), "public-fixture");
    await assert.rejects(verifyTurnstile("", "login"), { status: 400 });
    await verifyTurnstile("token-one", "login", "127.0.0.1");
    assert.equal(requests.length, 1);
    assert.match(requests[0].body, /secret=private-fixture/);
    response = { success: true, action: "register", hostname: "wrong.example" };
    await assert.rejects(verifyTurnstile("token-two", "register"), { status: 400 });
    response = { success: false, action: "register", hostname: "konzocrm.com" };
    await assert.rejects(verifyTurnstile("token-three", "register"), { status: 400 });
  } finally {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
});
