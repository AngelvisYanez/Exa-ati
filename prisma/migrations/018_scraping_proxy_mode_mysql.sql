-- 018 scraping proxy mode (MySQL) — idempotente
SET @db := DATABASE();

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'tenant_settings'
    AND COLUMN_NAME = 'scraping_use_proxy'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE tenant_settings ADD COLUMN scraping_use_proxy BOOLEAN NOT NULL DEFAULT TRUE',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
