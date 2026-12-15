-- BENDO (Geopagos): cobro con tarjeta de suscripciones mediante payment links.
-- PostgreSQL. Aditiva e idempotente.

INSERT INTO metodos_pago (codigo, nombre, descripcion, orden, activo, es_sistema, uso_operativo, uso_suscripcion)
VALUES ('BENDO', 'BENDO', 'Cobro de suscripción con tarjeta vía BENDO (Geopagos)', 4, true, true, false, true)
ON CONFLICT (codigo) DO UPDATE SET
  nombre = EXCLUDED.nombre,
  descripcion = EXCLUDED.descripcion,
  uso_operativo = EXCLUDED.uso_operativo,
  uso_suscripcion = EXCLUDED.uso_suscripcion,
  updated_at = NOW();

ALTER TABLE pagos_suscripcion
  ADD COLUMN IF NOT EXISTS bendo_payment_link_id VARCHAR(120),
  ADD COLUMN IF NOT EXISTS bendo_transaction_id VARCHAR(120),
  ADD COLUMN IF NOT EXISTS decline_reason VARCHAR(255);

CREATE UNIQUE INDEX IF NOT EXISTS pagos_suscripcion_bendo_link_idx
  ON pagos_suscripcion (bendo_payment_link_id) WHERE bendo_payment_link_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS pagos_suscripcion_bendo_tx_idx
  ON pagos_suscripcion (bendo_transaction_id) WHERE bendo_transaction_id IS NOT NULL;

-- Eventos del webhook V4, idempotentes por transaction_id.
CREATE TABLE IF NOT EXISTS bendo_webhook_eventos (
  id             BIGSERIAL PRIMARY KEY,
  transaction_id VARCHAR(120) NOT NULL UNIQUE,
  evento         VARCHAR(80) NOT NULL,
  order_status   VARCHAR(40),
  payload        JSONB,
  recibido_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
