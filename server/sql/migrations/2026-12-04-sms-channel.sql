-- Keep historical WhatsApp channels and conversations while adding one SMS channel per agency.
ALTER TABLE chatbot_channels DROP CONSTRAINT IF EXISTS chatbot_channels_agency_id_key;
ALTER TABLE chatbot_channels DROP CONSTRAINT IF EXISTS chatbot_channels_provider_check;
ALTER TABLE chatbot_channels ADD CONSTRAINT chatbot_channels_provider_check
  CHECK (provider IN ('whatsapp_cloud', 'sms_twilio'));
CREATE UNIQUE INDEX IF NOT EXISTS chatbot_channels_agency_provider_unique
  ON chatbot_channels (agency_id, provider);
CREATE UNIQUE INDEX IF NOT EXISTS chatbot_channels_sms_number_unique
  ON chatbot_channels (display_phone_number)
  WHERE provider = 'sms_twilio' AND display_phone_number IS NOT NULL;
