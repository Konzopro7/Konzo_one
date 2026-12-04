import assert from "node:assert/strict";
import { test } from "node:test";
import { clearStoredSession, lastActivity, recordActivity, sessionIsIdle, SESSION_IDLE_MS } from "../src/lib/sessionActivity.js";

function storage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  };
}

test("session expires at exactly ten minutes without user activity", () => {
  const data = storage();
  recordActivity(1000, data);
  assert.equal(lastActivity(data), 1000);
  assert.equal(sessionIsIdle(1000 + SESSION_IDLE_MS - 1, data), false);
  assert.equal(sessionIsIdle(1000 + SESSION_IDLE_MS, data), true);
  recordActivity(1000 + SESSION_IDLE_MS - 1, data);
  assert.equal(sessionIsIdle(1000 + SESSION_IDLE_MS, data), false);
});

test("missing timestamp and cleared session cannot be reused", () => {
  const data = storage();
  data.setItem("kz_token", "fixture");
  assert.equal(sessionIsIdle(1000, data), true);
  recordActivity(1000, data);
  clearStoredSession(data);
  assert.equal(data.getItem("kz_token"), null);
  assert.equal(lastActivity(data), 0);
});
