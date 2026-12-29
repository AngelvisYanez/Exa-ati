-- Rollback de 031_whatsapp_destino_mysql.sql
-- Atención: se pierden los números de destino. Volver antes al código anterior: el actual lee esta columna.
ALTER TABLE emisores DROP COLUMN whatsapp_destino;
