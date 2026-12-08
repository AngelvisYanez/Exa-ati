ALTER TABLE tenant_settings
  ADD COLUMN IF NOT EXISTS sri_connector_key_prefix VARCHAR(16),
  ADD COLUMN IF NOT EXISTS sri_connector_key_hash VARCHAR(255),
  ADD COLUMN IF NOT EXISTS sri_connector_registered_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sri_connector_registered_by UUID;

CREATE INDEX IF NOT EXISTS tenant_settings_sri_connector_key_prefix_idx
  ON tenant_settings (sri_connector_key_prefix)
  WHERE sri_connector_key_prefix IS NOT NULL;
