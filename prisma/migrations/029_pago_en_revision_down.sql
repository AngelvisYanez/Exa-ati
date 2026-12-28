-- Rollback de 029_pago_en_revision.sql
-- NOT VALID conserva los pagos que ya estén en revisión.
ALTER TABLE pagos_suscripcion DROP CONSTRAINT IF EXISTS pagos_estado_check;
ALTER TABLE pagos_suscripcion ADD CONSTRAINT pagos_estado_check
  CHECK (estado IN ('pendiente', 'preparado', 'aprobado', 'cancelado', 'fallido', 'expirado')) NOT VALID;
