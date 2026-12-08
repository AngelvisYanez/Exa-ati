ALTER TABLE tenant_settings
  ADD COLUMN sri_connector_key_prefix VARCHAR(16) NULL,
  ADD COLUMN sri_connector_key_hash VARCHAR(255) NULL,
  ADD COLUMN sri_connector_registered_at DATETIME(3) NULL,
  ADD COLUMN sri_connector_registered_by CHAR(36) NULL;

CREATE INDEX tenant_settings_sri_connector_key_prefix_idx
  ON tenant_settings (sri_connector_key_prefix);
