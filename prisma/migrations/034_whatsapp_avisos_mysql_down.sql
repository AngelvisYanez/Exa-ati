-- Rollback de 034_whatsapp_avisos_mysql.sql
-- Atención: se pierden los avisos elegidos y el límite diario. Volver antes al código anterior.
ALTER TABLE emisores DROP COLUMN whatsapp_limite_diario;
ALTER TABLE emisores DROP COLUMN whatsapp_avisos;
