-- Rollback de 033_whatsapp_destino_grupos_mysql.sql
-- Atención: los avisos dirigidos a grupos o canales vuelven al chat propio. Volver antes al código anterior.
UPDATE emisores SET whatsapp_destino = NULL WHERE whatsapp_destino LIKE '%@%';
ALTER TABLE emisores MODIFY COLUMN whatsapp_destino VARCHAR(20) NULL;
ALTER TABLE emisores DROP COLUMN whatsapp_destino_nombre;
