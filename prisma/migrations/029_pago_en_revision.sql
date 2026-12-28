-- Permite el estado «en_revision» en los pagos de suscripción (PostgreSQL)
-- BENDO puede confirmar un importe distinto al esperado; el código guarda ese pago para revisarlo a mano,
-- pero la restricción de la 010 rechazaba el estado. No modifica datos y se puede repetir.
-- Rollback: 029_pago_en_revision_down.sql
ALTER TABLE pagos_suscripcion DROP CONSTRAINT IF EXISTS pagos_estado_check;
ALTER TABLE pagos_suscripcion ADD CONSTRAINT pagos_estado_check
  CHECK (estado IN ('pendiente', 'preparado', 'aprobado', 'cancelado', 'fallido', 'expirado', 'en_revision'));
