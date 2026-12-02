ALTER TABLE agency_settings ADD COLUMN IF NOT EXISTS neq VARCHAR(10);

ALTER TABLE agency_settings
  ADD CONSTRAINT agency_settings_neq_format
  CHECK (neq IS NULL OR neq ~ '^[0-9]{10}$');
