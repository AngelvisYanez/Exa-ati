-- Rollback de 031_whatsapp_destino.sql
-- Atención: se pierden los números de destino. Volver antes al código anterior: el actual lee esta columna.
ALTER TABLE emisores DROP COLUMN IF EXISTS whatsapp_destino;
