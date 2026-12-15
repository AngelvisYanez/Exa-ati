-- BENDO configurable desde Administración → Métodos de pago (igual que exacontable).
-- PostgreSQL. Aditiva e idempotente. Las credenciales quedan en metodos_pago.config;
-- la API nunca devuelve clientSecret ni webhookSecret al navegador.

ALTER TABLE metodos_pago
  ADD COLUMN IF NOT EXISTS config JSONB,
  ADD COLUMN IF NOT EXISTS es_sandbox BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS validado_at TIMESTAMPTZ;
