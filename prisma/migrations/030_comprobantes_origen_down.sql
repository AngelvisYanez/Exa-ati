-- Rollback de 030_comprobantes_origen.sql
-- Atención: se pierde qué ventas salieron del punto de venta o de eCommerce, y ambos módulos vuelven a fallar.
-- No ejecutar si la columna existía antes de la 030.
ALTER TABLE comprobantes DROP COLUMN IF EXISTS origen;
