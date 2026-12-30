-- Destino de los avisos de WhatsApp: número, grupo o canal (MySQL)
-- whatsapp_destino guarda +593… (número), …@g.us (grupo) o …@newsletter (canal); NULL es el chat propio.
-- Aditiva y repetible.
-- Rollback: 033_whatsapp_destino_grupos_mysql_down.sql

ALTER TABLE emisores MODIFY COLUMN whatsapp_destino VARCHAR(100) NULL;

SET @db := DATABASE();

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'emisores' AND COLUMN_NAME = 'whatsapp_destino_nombre'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE emisores ADD COLUMN whatsapp_destino_nombre VARCHAR(150) NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
