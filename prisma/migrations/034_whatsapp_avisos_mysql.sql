-- Avisos de WhatsApp por plan y límite diario (MySQL)
-- Solo emisores: los cupos de planes ATI (cuenta_consumos_ati) existen únicamente en PostgreSQL.
-- Aditiva y repetible.
-- Rollback: 034_whatsapp_avisos_mysql_down.sql

SET @db := DATABASE();

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'emisores' AND COLUMN_NAME = 'whatsapp_avisos'
);
SET @sql := IF(@exists = 0, 'ALTER TABLE emisores ADD COLUMN whatsapp_avisos VARCHAR(200) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'emisores' AND COLUMN_NAME = 'whatsapp_limite_diario'
);
SET @sql := IF(@exists = 0, 'ALTER TABLE emisores ADD COLUMN whatsapp_limite_diario SMALLINT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
