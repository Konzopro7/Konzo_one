import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import pg from "pg";
import express from "express";
import bcrypt from "bcryptjs";
import { generate } from "otplib";
import { readFile } from "node:fs/promises";
import pool from "../db.js";
import auth from "../routes/auth.js";
import audit from "../routes/audit.js";
import platform from "../routes/platform.js";
import { issuePasswordReset, requestPasswordReset } from "./passwordReset.js";

test("PostgreSQL/HTTP: mandatory MFA, enrollment, replay, recovery, lockout and tenant audit", { skip: !process.env.TEST_DATABASE_URL }, async t => {
  const db = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
  await db.connect();
  const previous = { key: process.env.MFA_ENCRYPTION_KEY, admins: process.env.SUPER_ADMIN_EMAILS };
  process.env.MFA_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");
  process.env.SUPER_ADMIN_EMAILS = "owner@example.test";
  let listener;
  try {
    // All fixtures shadow real tables on this private connection and vanish at disconnect.
    await db.query(`CREATE TEMP TABLE agencies (id SERIAL PRIMARY KEY,name TEXT,slug TEXT,plan_tier TEXT DEFAULT 'pro',subscription_status TEXT DEFAULT 'active',trial_ends_at TIMESTAMP,subscription_started_at TIMESTAMP,subscription_ends_at TIMESTAMP,is_suspended BOOLEAN DEFAULT false);
      CREATE TEMP TABLE users (id SERIAL PRIMARY KEY,agency_id INT REFERENCES agencies(id),full_name TEXT,email TEXT UNIQUE,password_hash TEXT,role TEXT,is_active BOOLEAN DEFAULT true,onboarding_status TEXT DEFAULT 'pending',avatar_url TEXT);
      CREATE TEMP TABLE agency_settings (agency_id INT,agency_name TEXT,agency_email TEXT);
      CREATE TEMP TABLE audit_logs (id SERIAL PRIMARY KEY,agency_id INT,user_id INT,action VARCHAR(20),entity_type TEXT,entity_id INT,path TEXT,status_code INT,metadata JSONB,created_at TIMESTAMP DEFAULT NOW());
      INSERT INTO agencies(name,slug) VALUES ('Agency A','a'),('Agency B','b');`);
    const password = "Fixture-password-982!";
    const passwordHash = await bcrypt.hash(password,4);
    await db.query("INSERT INTO users(agency_id,full_name,email,password_hash,role) VALUES (1,'Owner','owner@example.test',$1,'admin'),(2,'Other','other@example.test',$1,'admin')", [passwordHash]);
    const migration = await readFile(new URL("../../sql/migrations/2026-09-27-mandatory-mfa.sql",import.meta.url),"utf8");
    await db.query(migration.replace("CREATE TABLE auth_challenges", "CREATE TEMP TABLE auth_challenges"));
    await db.query(await readFile(new URL("../../sql/migrations/2026-12-04-sms-mfa.sql",import.meta.url),"utf8"));
    await db.query((await readFile(new URL("../../sql/migrations/2026-09-28-password-reset.sql",import.meta.url),"utf8")).replace("CREATE TABLE password_reset_tokens", "CREATE TEMP TABLE password_reset_tokens"));
    assert.equal((await db.query("SELECT COUNT(*)::INT AS n FROM users WHERE mfa_enabled=false")).rows[0].n,2);
    t.mock.method(pool,"query",(sql,params) => db.query(sql,params));
    t.mock.method(pool,"connect",async () => ({ query: (sql,params) => db.query(sql,params), release() {} }));
    const app = express(); app.use(express.json()); app.use("/api/auth",auth); app.use("/api/audit",audit); app.use("/api/platform",platform);
    app.use((error,req,res,next) => { res.status(500).json({ message: "Test API error", detail: error.message }); });
    listener = app.listen(0,"127.0.0.1"); await new Promise(resolve => listener.once("listening",resolve));
    const url = `http://127.0.0.1:${listener.address().port}/api`;
    async function post(path,body) { const response = await fetch(url+path,{ method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body) }); return { status:response.status,data:await response.json() }; }
    async function get(path,token) { const response = await fetch(url+path,{ headers:{ Authorization:`Bearer ${token}` } }); return { status:response.status,data:await response.json() }; }
    const login = () => post("/auth/login",{ email:"owner@example.test",password });
    const challenge = (await login()).data;
    assert.equal(challenge.enrollmentRequired,true); assert.equal(challenge.token,undefined); assert.equal(challenge.user,undefined);
    assert.equal((await get("/auth/me",challenge.challengeToken)).status,401);
    const setup = (await post("/auth/mfa/setup",challenge)).data;
    const repeated = (await post("/auth/mfa/setup",challenge)).data;
    assert.ok(setup.secret === repeated.secret); assert.ok(setup.qrCode.startsWith("data:image/png;base64,"));
    assert.equal((await db.query("SELECT mfa_enabled FROM users WHERE id=1")).rows[0].mfa_enabled,false);
    const code = await generate({ secret:setup.secret });
    const success = await post("/auth/mfa/verify",{ ...challenge,code });
    assert.equal(success.status,200); assert.equal(success.data.recoveryCodes.length,10);
    assert.equal(success.data.user.mfa_secret,undefined); assert.equal(success.data.user.password_hash,undefined);
    assert.equal(success.data.user.mfaEnabled,true);
    assert.equal((await get("/auth/me",success.data.token)).status,200);
    assert.equal((await post("/auth/mfa/verify",{ ...challenge,code })).status,401);
    const second = (await login()).data;
    assert.equal(second.enrollmentRequired,false);
    assert.equal((await post("/auth/mfa/setup",second)).status,409);
    assert.equal((await post("/auth/mfa/verify",{ ...second,code })).status,401);
    const recovery = success.data.recoveryCodes[0];
    const recovered = await post("/auth/mfa/verify",{ ...second,code:recovery });
    assert.equal(recovered.status,200); assert.equal(recovered.data.recoveryCodes,undefined);
    const third = (await login()).data;
    assert.equal((await post("/auth/mfa/verify",{ ...third,code:recovery })).status,401);
    assert.equal((await db.query("SELECT cardinality(mfa_recovery_hashes) AS n FROM users WHERE id=1")).rows[0].n,9);
    await db.query("UPDATE auth_challenges SET expires_at=NOW()-INTERVAL '1 second' WHERE consumed=false");
    assert.equal((await post("/auth/mfa/verify",{ ...third,code:success.data.recoveryCodes[1] })).status,401);
    // Fresh challenges must not reset account-level failure counts.
    await db.query("UPDATE users SET mfa_failures=0 WHERE id=1");
    for (let i=0;i<5;i++) assert.equal((await post("/auth/mfa/verify",{ ...(await login()).data,code:"badbad" })).status,401);
    assert.equal((await post("/auth/mfa/verify",{ ...(await login()).data,code:success.data.recoveryCodes[1] })).status,429);
    await db.query("UPDATE users SET mfa_blocked_until=NOW()-INTERVAL '1 second' WHERE id=1");
    assert.equal((await post("/auth/mfa/verify",{ ...(await login()).data,code:success.data.recoveryCodes[1] })).status,200);
    await db.query("INSERT INTO audit_logs(agency_id,user_id,action,entity_type,status_code) VALUES (2,2,'AUTH_OK','authentication',200)");
    const own = await get("/audit/security",success.data.token);
    assert.equal(own.status,200); assert.ok(own.data.items.every(row => row.agencyName !== "Agency B"));
    const all = await get("/platform/security",success.data.token);
    assert.ok(all.data.items.some(row => row.agencyName === "Agency B"));
    const failures = await get("/audit/security?result=failure&search=Owner",success.data.token);
    assert.ok(failures.data.items.length>0); assert.ok(failures.data.items.every(row => !row.success));
    const registered = await post("/auth/register",{ agencyName:"New Agency",fullName:"New User",email:"new@example.test",password,confirmPassword:password });
    assert.equal(registered.status,201); assert.equal(registered.data.enrollmentRequired,true); assert.equal(registered.data.token,undefined);
    assert.equal((await post("/auth/register",{ agencyName:"Rejected",fullName:"Mismatch",email:"mismatch@example.test",password,confirmPassword:"different" })).status,400);
    const smsBefore = Object.fromEntries(["TWILIO_ACCOUNT_SID","TWILIO_AUTH_TOKEN","TWILIO_VERIFY_SERVICE_SID"].map(key => [key,process.env[key]]));
    process.env.TWILIO_ACCOUNT_SID = `AC${"a".repeat(32)}`;
    process.env.TWILIO_AUTH_TOKEN = "fixture-token";
    process.env.TWILIO_VERIFY_SERVICE_SID = `VA${"b".repeat(32)}`;
    const originalFetch = globalThis.fetch;
    let smsSends = 0;
    const fetchMock = t.mock.method(globalThis,"fetch",(target,options) => {
      if (String(target).startsWith("https://verify.twilio.com/")) {
        const send = String(target).endsWith("/Verifications");
        if (send) smsSends++;
        return Promise.resolve(new Response(JSON.stringify({ status: send ? "pending" : options.body.get("Code") === "123456" ? "approved" : "pending" }), { status: 200, headers: { "Content-Type": "application/json" } }));
      }
      return originalFetch(target,options);
    });
    try {
      const selectedSms = await post("/auth/mfa/select-method",{...registered.data,method:"sms",phone:"+15145550123"});
      assert.equal(selectedSms.status,200);
      assert.equal((await post("/auth/mfa/setup",registered.data)).status,409);
      const selectedApp = await post("/auth/mfa/select-method",{...registered.data,method:"totp"});
      assert.equal(selectedApp.status,200);
      assert.ok((await post("/auth/mfa/setup",registered.data)).data.qrCode);
      const smsRegistration = await post("/auth/register",{ agencyName:"SMS Agency",fullName:"SMS User",email:"sms@example.test",password,confirmPassword:password,mfaMethod:"sms",mfaPhone:"+15145550123" });
      assert.equal(smsRegistration.status,201);
      assert.equal(smsRegistration.data.mfaMethod,"sms");
      assert.equal((await post("/auth/mfa/verify",{...smsRegistration.data,code:"123456"})).status,401);
      assert.equal((await post("/auth/mfa/send",smsRegistration.data)).status,200);
      assert.equal((await post("/auth/mfa/send",smsRegistration.data)).status,429);
      assert.equal(smsSends,1);
      assert.equal((await post("/auth/mfa/verify",{...smsRegistration.data,code:"000000"})).status,401);
      const smsSession = await post("/auth/mfa/verify",{...smsRegistration.data,code:"123456"});
      assert.equal(smsSession.status,200);
      assert.equal(smsSession.data.recoveryCodes.length,10);
      assert.equal((await get("/auth/me",smsSession.data.token)).status,200);
      assert.equal((await post("/auth/mfa/verify",{...smsRegistration.data,code:"123456"})).status,401);
      const smsLogin = await post("/auth/login",{email:"sms@example.test",password});
      assert.equal(smsLogin.data.mfaMethod,"sms");
      await db.query("UPDATE users SET mfa_sms_last_sent_at=NOW()-INTERVAL '2 minutes' WHERE email='sms@example.test'");
      assert.equal((await post("/auth/mfa/send",smsLogin.data)).status,200);
      assert.equal((await post("/auth/mfa/verify",{...smsLogin.data,code:smsSession.data.recoveryCodes[0]})).status,200);
    } finally {
      fetchMock.mock.restore();
      for (const [key,value] of Object.entries(smsBefore)) { if (value === undefined) delete process.env[key]; else process.env[key]=value; }
    }
    // Password recovery never issues an access token or disables MFA.
    const req = { path:"/forgot-password",headers:{},ip:"127.0.0.1" };
    const reset = await issuePasswordReset("owner@example.test",req);
    const obsoleteChallenge = (await login()).data;
    assert.ok(reset);
    assert.equal(await issuePasswordReset("owner@example.test",req),null);
    assert.equal(await issuePasswordReset("missing@example.test",req),null);
    const tokenRow = (await db.query("SELECT token_hash FROM password_reset_tokens")).rows[0];
    assert.ok(tokenRow.token_hash !== reset.token);
    assert.equal((await post("/auth/reset-password",{ token:reset.token,password:"New-fixture-password!",confirmPassword:"Mismatch" })).status,400);
    const changed = await post("/auth/reset-password",{ token:reset.token,password:"New-fixture-password!",confirmPassword:"New-fixture-password!" });
    assert.equal(changed.status,200); assert.equal(changed.data.token,undefined);
    assert.equal((await get("/auth/me",success.data.token)).status,401);
    assert.equal((await post("/auth/mfa/verify",{ ...obsoleteChallenge,code:success.data.recoveryCodes[2] })).status,401);
    assert.equal((await post("/auth/reset-password",{ token:reset.token,password:"Again-fixture-password!",confirmPassword:"Again-fixture-password!" })).status,400);
    assert.equal((await login()).status,401);
    const freshLogin = (await post("/auth/login",{ email:"  OWNER@example.test  ",password:"New-fixture-password!" })).data;
    assert.equal(freshLogin.mfaRequired,true); assert.equal(freshLogin.enrollmentRequired,false);
    const freshSession = (await post("/auth/mfa/verify",{ ...freshLogin,code:success.data.recoveryCodes[2] })).data;
    assert.equal((await get("/auth/me",freshSession.token)).status,200);
    const expired = await issuePasswordReset("owner@example.test",req,{ operator:true });
    await db.query("UPDATE password_reset_tokens SET expires_at=NOW()-INTERVAL '1 second' WHERE consumed=false");
    assert.equal((await post("/auth/reset-password",{ token:expired.token,password:"Again-fixture-password!",confirmPassword:"Again-fixture-password!" })).status,400);
    // An inactive or moved account cannot consume a recovery token.
    const inactive = await issuePasswordReset("owner@example.test",req,{ operator:true });
    await db.query("UPDATE users SET is_active=false WHERE id=1");
    assert.equal((await post("/auth/reset-password",{ token:inactive.token,password:"Again-fixture-password!",confirmPassword:"Again-fixture-password!" })).status,400);
    await db.query("UPDATE users SET is_active=true,agency_id=2 WHERE id=1");
    assert.equal((await post("/auth/reset-password",{ token:inactive.token,password:"Again-fixture-password!",confirmPassword:"Again-fixture-password!" })).status,400);
    await db.query("UPDATE users SET agency_id=1 WHERE id=1");
    let deliveries=0;
    const fakeMail = async message => { deliveries++; assert.ok(!message.html.includes("password_hash")); assert.ok(message.html.includes("reset-password#token=")); };
    await requestPasswordReset("new@example.test",req,fakeMail);
    await requestPasswordReset("new@example.test",req,fakeMail);
    await requestPasswordReset("missing@example.test",req,fakeMail);
    assert.equal(deliveries,1);
    const firstRecovery = await issuePasswordReset("new@example.test",req,{ operator:true });
    assert.equal((await post("/auth/reset-password",{token:firstRecovery.token,password:"First-new-password!",confirmPassword:"First-new-password!"})).status,200);
    const firstLogin = await post("/auth/login",{email:"new@example.test",password:"First-new-password!"});
    assert.equal(firstLogin.data.enrollmentRequired,true);
    assert.equal(firstLogin.data.token,undefined);
    await assert.rejects(() => requestPasswordReset("other@example.test",req,async () => { throw Error("offline"); }));
    assert.equal((await db.query("SELECT COUNT(*)::INT AS n FROM password_reset_tokens WHERE user_id=2 AND consumed=false")).rows[0].n,0);
    const smtp = process.env.SMTP_HOST; delete process.env.SMTP_HOST;
    assert.equal((await post("/auth/forgot-password",{email:"owner@example.test"})).status,503);
    assert.equal((await post("/auth/forgot-password",{email:"missing@example.test"})).status,503);
    if (smtp !== undefined) process.env.SMTP_HOST=smtp;
    await db.query("UPDATE users SET role='readonly' WHERE id=1");
    assert.equal((await get("/audit/security",freshSession.token)).status,403);
    process.env.SUPER_ADMIN_EMAILS = "other@example.test";
    assert.equal((await get("/platform/security",freshSession.token)).status,403);
  } finally {
    if (listener) await new Promise(resolve => listener.close(resolve));
    await db.end();
    if (previous.key === undefined) delete process.env.MFA_ENCRYPTION_KEY; else process.env.MFA_ENCRYPTION_KEY = previous.key;
    if (previous.admins === undefined) delete process.env.SUPER_ADMIN_EMAILS; else process.env.SUPER_ADMIN_EMAILS = previous.admins;
  }
});
