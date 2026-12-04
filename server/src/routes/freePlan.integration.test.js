import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import pool from "../db.js";
import clients from "./clients.js";
import team from "./team.js";
import { runReminderSweep } from "../services/reminders.js";

test("PostgreSQL: free workspaces enforce client, seat and automation limits", { skip: !process.env.TEST_DATABASE_URL }, async (t) => {
  const db = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
  await db.connect();
  try {
    await db.query(`CREATE TEMP TABLE clients (id SERIAL PRIMARY KEY, agency_id INT, created_by INT, name TEXT, company TEXT, email TEXT, phone TEXT, created_at TIMESTAMP DEFAULT NOW());
      CREATE TEMP TABLE agencies (id INT PRIMARY KEY, plan_tier TEXT);
      CREATE TEMP TABLE agency_settings (agency_id INT, agency_name TEXT, currency TEXT, reminder_enabled BOOLEAN, quote_followup_days INT, invoice_due_days_before INT);
      INSERT INTO agencies VALUES (10,'free'),(20,'pro');
      INSERT INTO agency_settings VALUES (10,'Free','CAD',true,5,3);
      INSERT INTO clients(agency_id,name,email) SELECT 10,'Client '||n,'client'||n||'@example.test' FROM generate_series(1,50) n;`);
    t.mock.method(pool, "query", (sql, params) => db.query(sql, params));
    t.mock.method(pool, "connect", async () => ({ query: (sql, params) => db.query(sql, params), release() {} }));
    async function post(router, user) {
      const handler = router.stack.find((layer) => layer.route?.path === "/" && layer.route.methods.post).route.stack.at(-1).handle;
      const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
      await handler({ user, body: router === clients ? { name: "New client", email: "new@example.test" } : { fullName: "New member", email: "member@example.test", password: "StrongPassword123!", role: "commercial" } }, response, (error) => { throw error; });
      return response;
    }
    const freeUser = { id: 1, agencyId: 10, subscription: { planTier: "free" } };
    assert.equal((await post(clients, freeUser)).statusCode, 403);
    assert.equal((await post(team, freeUser)).statusCode, 403);
    assert.equal((await db.query("SELECT COUNT(*)::integer AS total FROM clients WHERE agency_id=10")).rows[0].total, 50);
    const paid = await post(clients, { id: 2, agencyId: 20, subscription: { planTier: "pro" } });
    assert.equal(paid.statusCode, 201);
    const reminders = await runReminderSweep({ agencyId: 10 });
    assert.equal(reminders.details[0].skipped, true);
  } finally { await db.end(); }
});
