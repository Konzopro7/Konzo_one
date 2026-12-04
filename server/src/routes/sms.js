import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../db.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { requireRole } from "../middleware/requireRole.js";
import { isCanadianPhone, sendSms, smsReady, smsStatusUrl, smsWebhookUrl, validSmsWebhook } from "../services/sms.js";

const router = Router();
const parseId = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
const mapConversation = row => ({
  id: row.id, contactPhone: row.contact_phone, contactName: row.contact_name,
  status: row.status, lastMessageAt: row.last_message_at,
  lastMessageBody: row.last_message_body, unreadCount: Number(row.unread_count || 0)
});
const mapMessage = row => ({
  id: row.id, direction: row.direction, body: row.body,
  status: row.status, createdAt: row.created_at
});

router.post("/webhook", async (req, res, next) => {
  try {
    const params = req.body || {};
    if (!validSmsWebhook(req.get("X-Twilio-Signature"), params)) {
      return res.status(403).send("Forbidden");
    }
    const from = params.From;
    const to = params.To;
    const sid = params.MessageSid;
    if (!isCanadianPhone(from) || !isCanadianPhone(to) || !/^SM[a-f0-9]{32}$/i.test(sid || "")) {
      return res.status(400).send("Invalid SMS");
    }
    const { rows } = await query(
      `SELECT * FROM chatbot_channels
       WHERE provider = 'sms_twilio' AND display_phone_number = $1 AND is_active = TRUE`, [to]
    );
    const channel = rows[0];
    if (!channel) return res.status(200).type("text/xml").send("<Response/>");
    const body = String(params.Body || "").slice(0, 1600);
    await withTransaction(async client => {
      const conversation = await client.query(
        `INSERT INTO chatbot_conversations
         (agency_id, channel_id, contact_phone, status, last_message_at)
         VALUES ($1, $2, $3, 'open', NOW())
         ON CONFLICT (agency_id, channel_id, contact_phone)
         DO UPDATE SET status = 'open', last_message_at = NOW()
         RETURNING id`, [channel.agency_id, channel.id, from]
      );
      await client.query(
        `INSERT INTO chatbot_messages
         (agency_id, conversation_id, provider_message_id, direction, body, status, raw_payload)
         VALUES ($1, $2, $3, 'inbound', $4, 'received', $5)
         ON CONFLICT (provider_message_id) DO NOTHING`,
        [channel.agency_id, conversation.rows[0].id, sid, body, JSON.stringify({ messageSid: sid })]
      );
    });
    return res.status(200).type("text/xml").send("<Response/>");
  } catch (error) { return next(error); }
});

router.post("/status", async (req, res, next) => {
  try {
    const params = req.body || {};
    if (!validSmsWebhook(req.get("X-Twilio-Signature"), params, smsStatusUrl())) {
      return res.status(403).send("Forbidden");
    }
    const status = { queued: "queued", sending: "queued", sent: "sent", delivered: "delivered", failed: "failed", undelivered: "failed" }[params.MessageStatus];
    if (!status || !/^SM[a-f0-9]{32}$/i.test(params.MessageSid || "")) return res.status(400).send("Invalid status");
    await query(
      `UPDATE chatbot_messages SET status = $1
       WHERE provider_message_id = $2 AND direction = 'outbound'
         AND conversation_id IN (SELECT c.id FROM chatbot_conversations c
           JOIN chatbot_channels ch ON ch.id = c.channel_id WHERE ch.provider = 'sms_twilio')`,
      [status, params.MessageSid]
    );
    return res.sendStatus(204);
  } catch (error) { return next(error); }
});

router.use(requireAuth);

router.get("/settings", async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT display_phone_number, is_active FROM chatbot_channels
       WHERE agency_id = $1 AND provider = 'sms_twilio'`, [req.user.agencyId]
    );
    return res.json({
      displayPhoneNumber: rows[0]?.display_phone_number || "",
      isActive: Boolean(rows[0]?.is_active),
      providerReady: smsReady(), webhookUrl: smsWebhookUrl()
    });
  } catch (error) { return next(error); }
});

router.put("/settings", requireRole("admin"), async (req, res, next) => {
  try {
    const parsed = z.object({
      displayPhoneNumber: z.string().max(16), isActive: z.boolean()
    }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Configuration SMS invalide." });
    const phone = parsed.data.displayPhoneNumber.trim();
    if (phone && !isCanadianPhone(phone)) {
      return res.status(400).json({ message: "Utilisez un numéro canadien au format +1XXXXXXXXXX." });
    }
    if (parsed.data.isActive && (!phone || !smsReady())) {
      return res.status(409).json({ message: "Le numéro et les identifiants Twilio du serveur sont requis avant l’activation." });
    }
    // Ensure the configured sender is owned by the Twilio account, never an arbitrary third-party number.
    if (parsed.data.isActive) {
      const twilio = (await import("twilio")).default;
      const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
      const numbers = await client.incomingPhoneNumbers.list({ phoneNumber: phone, limit: 1 });
      if (!numbers.some(number => number.phoneNumber === phone && number.capabilities?.sms)) {
        return res.status(409).json({ message: "Ce numéro SMS n’appartient pas au compte Twilio configuré." });
      }
    }
    const { rows } = await query(
      `INSERT INTO chatbot_channels
       (agency_id, provider, display_phone_number, verify_token, is_active, auto_reply_enabled)
       VALUES ($1, 'sms_twilio', $2, $3, $4, FALSE)
       ON CONFLICT (agency_id, provider)
       DO UPDATE SET display_phone_number = EXCLUDED.display_phone_number,
                     is_active = EXCLUDED.is_active
       RETURNING display_phone_number, is_active`,
      [req.user.agencyId, phone || null, crypto.randomBytes(24).toString("hex"), parsed.data.isActive]
    );
    return res.json({
      displayPhoneNumber: rows[0].display_phone_number || "",
      isActive: rows[0].is_active, providerReady: smsReady(), webhookUrl: smsWebhookUrl()
    });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ message: "Ce numéro est déjà utilisé dans un autre espace." });
    return next(error);
  }
});

router.get("/conversations", async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT c.id, c.contact_phone, c.contact_name, c.status, c.last_message_at,
              last_msg.body AS last_message_body,
              COUNT(m.id) FILTER (WHERE m.direction = 'inbound' AND m.status = 'received')::INT AS unread_count
       FROM chatbot_conversations c
       JOIN chatbot_channels ch ON ch.id = c.channel_id AND ch.provider = 'sms_twilio'
       LEFT JOIN LATERAL (SELECT body FROM chatbot_messages WHERE conversation_id = c.id ORDER BY created_at DESC, id DESC LIMIT 1) last_msg ON TRUE
       LEFT JOIN chatbot_messages m ON m.conversation_id = c.id
       WHERE c.agency_id = $1
       GROUP BY c.id, last_msg.body
       ORDER BY c.last_message_at DESC, c.id DESC LIMIT 100`, [req.user.agencyId]
    );
    return res.json(rows.map(mapConversation));
  } catch (error) { return next(error); }
});

router.get("/conversations/:id/messages", async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: "Conversation invalide." });
    const found = await query(
      `SELECT c.id FROM chatbot_conversations c
       JOIN chatbot_channels ch ON ch.id = c.channel_id AND ch.provider = 'sms_twilio'
       WHERE c.id = $1 AND c.agency_id = $2`, [id, req.user.agencyId]
    );
    if (!found.rows[0]) return res.status(404).json({ message: "Conversation introuvable." });
    await query(
      `UPDATE chatbot_messages SET status = 'read'
       WHERE conversation_id = $1 AND agency_id = $2 AND direction = 'inbound' AND status = 'received'`,
      [id, req.user.agencyId]
    );
    const { rows } = await query(
      `SELECT id, direction, body, status, created_at FROM chatbot_messages
       WHERE conversation_id = $1 AND agency_id = $2
       ORDER BY created_at DESC, id DESC LIMIT 200`, [id, req.user.agencyId]
    );
    return res.json(rows.reverse().map(mapMessage));
  } catch (error) { return next(error); }
});

router.post("/conversations/:id/messages", requireRole("admin", "commercial"), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const parsed = z.object({ body: z.string().trim().min(1).max(1600) }).strict().safeParse(req.body);
    if (!id || !parsed.success) return res.status(400).json({ message: "Message SMS invalide." });
    const { rows } = await query(
      `SELECT c.*, ch.display_phone_number, ch.is_active
       FROM chatbot_conversations c
       JOIN chatbot_channels ch ON ch.id = c.channel_id AND ch.provider = 'sms_twilio'
       WHERE c.id = $1 AND c.agency_id = $2`, [id, req.user.agencyId]
    );
    const conversation = rows[0];
    if (!conversation) return res.status(404).json({ message: "Conversation introuvable." });
    if (!conversation.is_active || !smsReady()) return res.status(409).json({ message: "Canal SMS non connecté." });
    const inbound = await query(
      `SELECT id FROM chatbot_messages WHERE conversation_id = $1 AND direction = 'inbound' LIMIT 1`, [id]
    );
    if (!inbound.rows[0]) return res.status(409).json({ message: "Répondez seulement à un SMS reçu du client." });
    let sent;
    try {
      sent = await sendSms({ from: conversation.display_phone_number, to: conversation.contact_phone, body: parsed.data.body });
    } catch (error) {
      return res.status(502).json({ message: error.message || "Envoi SMS impossible." });
    }
    const saved = await query(
      `INSERT INTO chatbot_messages
       (agency_id, conversation_id, provider_message_id, direction, body, status, sent_by, raw_payload)
       VALUES ($1, $2, $3, 'outbound', $4, 'queued', $5, $6)
       RETURNING id, direction, body, status, created_at`,
      [req.user.agencyId, id, sent.sid, parsed.data.body, req.user.id, JSON.stringify({ messageSid: sent.sid })]
    );
    await query(`UPDATE chatbot_conversations SET last_message_at = NOW() WHERE id = $1`, [id]);
    return res.status(201).json(mapMessage(saved.rows[0]));
  } catch (error) { return next(error); }
});

router.patch("/conversations/:id/status", requireRole("admin", "commercial"), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const parsed = z.object({ status: z.enum(["open", "closed"]) }).strict().safeParse(req.body);
    if (!id || !parsed.success) return res.status(400).json({ message: "Statut invalide." });
    const { rows } = await query(
      `UPDATE chatbot_conversations c SET status = $1
       FROM chatbot_channels ch WHERE c.channel_id = ch.id AND ch.provider = 'sms_twilio'
         AND c.id = $2 AND c.agency_id = $3 RETURNING c.id`,
      [parsed.data.status, id, req.user.agencyId]
    );
    if (!rows[0]) return res.status(404).json({ message: "Conversation introuvable." });
    return res.json({ id, status: parsed.data.status });
  } catch (error) { return next(error); }
});

export default router;
