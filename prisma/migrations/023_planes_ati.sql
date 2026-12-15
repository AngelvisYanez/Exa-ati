INSERT INTO planes_suscripcion
  (codigo, nombre, descripcion, max_empresas, precio_mensual, precio_anual, moneda, orden, activo, es_sistema)
VALUES
  ('ati-basico', 'ATI Básico', 'Para empezar a facturar y tener tus compras al día.', 1, 9.90, 99, 'USD', 1, TRUE, TRUE),
  ('ati-negocio', 'ATI Negocio', 'Para tiendas y negocios que venden y manejan stock.', 1, 15.90, 159, 'USD', 2, TRUE, TRUE),
  ('ati-total', 'ATI Total', 'Todo EXA ATI, con inteligencia artificial a tu lado.', 1, 22.90, 229, 'USD', 3, TRUE, TRUE)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO plan_modulos (plan_codigo, modulo_codigo)
SELECT p.codigo, m.codigo
FROM planes_suscripcion p
CROSS JOIN modulos m
WHERE p.codigo IN ('ati-basico', 'ati-negocio', 'ati-total')
  AND (m.codigo IN ('comprobantes', 'control-tributario', 'declaraciones')
    OR m.codigo IN (SELECT modulo_codigo FROM plan_modulos WHERE plan_codigo = 'exa-ati'))
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS cuenta_consumos_ati (
  cuenta_id UUID NOT NULL REFERENCES cuentas(id) ON DELETE CASCADE,
  concepto VARCHAR(20) NOT NULL CHECK (concepto IN ('emision', 'whatsapp')),
  clave VARCHAR(64) NOT NULL,
  mes DATE NOT NULL,
  PRIMARY KEY (cuenta_id, concepto, clave)
);

CREATE INDEX IF NOT EXISTS cuenta_consumos_ati_mes_idx
  ON cuenta_consumos_ati (cuenta_id, concepto, mes);
