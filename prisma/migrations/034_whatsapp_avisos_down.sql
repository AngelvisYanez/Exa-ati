-- Rollback de 034_whatsapp_avisos.sql
-- Atención: se pierden los avisos elegidos y el límite diario. Volver antes al código anterior.
DROP INDEX IF EXISTS cuenta_consumos_ati_dia_idx;
ALTER TABLE cuenta_consumos_ati DROP COLUMN IF EXISTS emisor_id;
ALTER TABLE cuenta_consumos_ati DROP COLUMN IF EXISTS dia;
ALTER TABLE emisores DROP COLUMN IF EXISTS whatsapp_limite_diario;
ALTER TABLE emisores DROP COLUMN IF EXISTS whatsapp_avisos;
