-- 019 SRI local connector key (MySQL) — idempotente
SET @db := DATABASE();

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'tenant_settings'
    AND COLUMN_NAME = 'sri_connector_key_prefix'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE tenant_settings ADD COLUMN sri_connector_key_prefix VARCHAR(16) NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'tenant_settings'
    AND COLUMN_NAME = 'sri_connector_key_hash'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE tenant_settings ADD COLUMN sri_connector_key_hash VARCHAR(255) NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'tenant_settings'
    AND COLUMN_NAME = 'sri_connector_registered_at'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE tenant_settings ADD COLUMN sri_connector_registered_at DATETIME(3) NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'tenant_settings'
    AND COLUMN_NAME = 'sri_connector_registered_by'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE tenant_settings ADD COLUMN sri_connector_registered_by CHAR(36) NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'tenant_settings'
    AND INDEX_NAME = 'tenant_settings_sri_connector_key_prefix_idx'
);
SET @sql := IF(@exists = 0,
  'CREATE INDEX tenant_settings_sri_connector_key_prefix_idx ON tenant_settings (sri_connector_key_prefix)',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
