-- Número que recibe los avisos de WhatsApp de cada empresa (MySQL)
-- NULL: los avisos llegan al chat propio del número vinculado.
-- Aditiva y repetible: si la columna ya existe, no cambia nada.
-- Rollback: 031_whatsapp_destino_mysql_down.sql

SET @db := DATABASE();

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'emisores' AND COLUMN_NAME = 'whatsapp_destino'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE emisores ADD COLUMN whatsapp_destino VARCHAR(20) NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
