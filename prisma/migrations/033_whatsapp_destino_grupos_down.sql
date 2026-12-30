-- Rollback de 033_whatsapp_destino_grupos.sql
-- Atención: los avisos dirigidos a grupos o canales vuelven al chat propio. Volver antes al código anterior.
UPDATE emisores SET whatsapp_destino = NULL WHERE whatsapp_destino LIKE '%@%';
ALTER TABLE emisores ALTER COLUMN whatsapp_destino TYPE VARCHAR(20);
ALTER TABLE emisores DROP COLUMN IF EXISTS whatsapp_destino_nombre;
