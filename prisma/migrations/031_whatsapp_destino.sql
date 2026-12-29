-- Número que recibe los avisos de WhatsApp de cada empresa (PostgreSQL)
-- NULL: los avisos llegan al chat propio del número vinculado.
-- Aditiva y repetible: si la columna ya existe, no cambia nada.
-- Rollback: 031_whatsapp_destino_down.sql
ALTER TABLE emisores ADD COLUMN IF NOT EXISTS whatsapp_destino VARCHAR(20);
