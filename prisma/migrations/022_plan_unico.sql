ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS ruc_adicional BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS ruc_adicional_hasta TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS tenants_ruc_adicional_cuenta_idx
  ON tenants (cuenta_id, ruc) WHERE ruc_adicional;

ALTER TABLE pagos_suscripcion
  ADD COLUMN IF NOT EXISTS ruc_adicional BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS referencia_bancaria VARCHAR(100),
  ADD COLUMN IF NOT EXISTS revisado_por UUID REFERENCES usuarios(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS pagos_suscripcion_referencia_bancaria_idx
  ON pagos_suscripcion (referencia_bancaria) WHERE referencia_bancaria IS NOT NULL;

INSERT INTO planes_suscripcion
  (codigo, nombre, descripcion, max_empresas, precio_mensual, precio_anual, moneda, orden, activo, es_sistema)
VALUES
  ('exa-ati', 'EXA ATI · Plan único', 'Facturación electrónica, punto de venta, inventario, cartera y asistente con IA.', 1, 14.99, 149.90, 'USD', 5, TRUE, TRUE)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO plan_modulos (plan_codigo, modulo_codigo)
SELECT 'exa-ati', codigo FROM modulos WHERE codigo IN (
  'dashboard', 'documentos', 'emitir', 'pos', 'inventario', 'guias-remision',
  'transportistas', 'contactos', 'cuentas-por-cobrar', 'cuentas-por-pagar',
  'chat', 'notificaciones', 'configuracion'
)
ON CONFLICT DO NOTHING;
