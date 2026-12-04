ALTER TABLE agency_settings
  ADD COLUMN IF NOT EXISTS document_primary_color VARCHAR(7) NOT NULL DEFAULT '#0B3C5D',
  ADD COLUMN IF NOT EXISTS document_accent_color VARCHAR(7) NOT NULL DEFAULT '#2EC4B6',
  ADD COLUMN IF NOT EXISTS document_footer_text VARCHAR(120) NOT NULL DEFAULT 'Merci pour votre confiance.';
