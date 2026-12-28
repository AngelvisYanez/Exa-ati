-- Módulo que emitió el comprobante: POS o ECOMMERCE (MySQL)
-- Aditiva y repetible: si la columna ya existe, no cambia nada. Los comprobantes anteriores quedan en NULL.
-- Rollback: 030_comprobantes_origen_mysql_down.sql

SET @db := DATABASE();

SET @exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'comprobantes' AND COLUMN_NAME = 'origen'
);
SET @sql := IF(@exists = 0,
  'ALTER TABLE comprobantes ADD COLUMN origen VARCHAR(20) NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
