-- Avisos de WhatsApp por plan y límite diario (PostgreSQL)
-- emisores.whatsapp_avisos: códigos elegidos separados por comas; NULL = predeterminados del plan.
-- emisores.whatsapp_limite_diario: máximo propio de la empresa; NULL = tope del plan.
-- cuenta_consumos_ati.dia y emisor_id: permiten contar los envíos del día por cuenta y por empresa.
-- Aditiva y repetible; el código anterior ignora estas columnas.
-- Rollback: 034_whatsapp_avisos_down.sql
ALTER TABLE emisores ADD COLUMN IF NOT EXISTS whatsapp_avisos VARCHAR(200);
ALTER TABLE emisores ADD COLUMN IF NOT EXISTS whatsapp_limite_diario SMALLINT;
ALTER TABLE cuenta_consumos_ati ADD COLUMN IF NOT EXISTS dia DATE;
ALTER TABLE cuenta_consumos_ati ADD COLUMN IF NOT EXISTS emisor_id UUID;
CREATE INDEX IF NOT EXISTS cuenta_consumos_ati_dia_idx ON cuenta_consumos_ati (cuenta_id, concepto, dia);
