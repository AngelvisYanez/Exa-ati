-- Destino de los avisos de WhatsApp: número, grupo o canal (PostgreSQL)
-- whatsapp_destino guarda +593… (número), …@g.us (grupo) o …@newsletter (canal); NULL es el chat propio.
-- whatsapp_destino_nombre guarda el nombre del grupo o canal para mostrarlo.
-- Aditiva y repetible: ampliar un VARCHAR no reescribe la tabla.
-- Rollback: 033_whatsapp_destino_grupos_down.sql
ALTER TABLE emisores ALTER COLUMN whatsapp_destino TYPE VARCHAR(100);
ALTER TABLE emisores ADD COLUMN IF NOT EXISTS whatsapp_destino_nombre VARCHAR(150);
