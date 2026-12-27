-- Turnos de caja, gastos y cotizaciones (PostgreSQL)
-- Aditiva: no modifica tablas ni datos existentes. Requiere 026.
-- Rollback: 027_caja_gastos_cotizaciones_down.sql

-- abierta_por repite el usuario solo mientras el turno está abierto: la clave única impide dos turnos a la vez.
CREATE TABLE IF NOT EXISTS caja_sesiones (
  id              UUID PRIMARY KEY,
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  usuario_id      VARCHAR(64) NOT NULL,
  usuario_nombre  VARCHAR(255) NOT NULL,
  abierta_por     VARCHAR(64),
  monto_inicial   DECIMAL(14,2) NOT NULL CHECK (monto_inicial >= 0),
  abierta_en      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cerrada_en      TIMESTAMP(3),
  esperado        DECIMAL(14,2),
  contado         DECIMAL(14,2),
  nota_cierre     VARCHAR(300),
  UNIQUE (tenant_id, abierta_por)
);
CREATE INDEX IF NOT EXISTS caja_sesiones_tenant_idx ON caja_sesiones (tenant_id, abierta_en);

-- tipo: VENTA, INGRESO, RETIRO o GASTO. forma_pago usa los códigos del SRI (01 = efectivo).
CREATE TABLE IF NOT EXISTS caja_movimientos (
  id              UUID PRIMARY KEY,
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sesion_id       UUID NOT NULL REFERENCES caja_sesiones(id) ON DELETE CASCADE,
  tipo            VARCHAR(10) NOT NULL,
  forma_pago      VARCHAR(2) NOT NULL DEFAULT '01',
  monto           DECIMAL(14,2) NOT NULL CHECK (monto > 0),
  motivo          VARCHAR(255) NOT NULL,
  comprobante_id  UUID UNIQUE REFERENCES comprobantes(id) ON DELETE SET NULL,
  created_at      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS caja_movimientos_sesion_idx ON caja_movimientos (sesion_id, created_at);

-- clave_acceso queda nula al anular, para poder registrar de nuevo la misma factura.
CREATE TABLE IF NOT EXISTS gastos (
  id                  UUID PRIMARY KEY,
  tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  fecha               DATE NOT NULL,
  categoria           VARCHAR(30) NOT NULL,
  descripcion         VARCHAR(255) NOT NULL,
  proveedor           VARCHAR(255),
  documento           VARCHAR(30),
  clave_acceso        VARCHAR(49),
  base                DECIMAL(14,2) NOT NULL CHECK (base >= 0),
  iva                 DECIMAL(14,2) NOT NULL DEFAULT 0 CHECK (iva >= 0),
  total               DECIMAL(14,2) NOT NULL CHECK (total > 0),
  pagado_con          VARCHAR(15) NOT NULL,
  caja_movimiento_id  UUID REFERENCES caja_movimientos(id) ON DELETE SET NULL,
  usuario_id          VARCHAR(64),
  anulado_en          TIMESTAMP(3),
  created_at          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, clave_acceso)
);
CREATE INDEX IF NOT EXISTS gastos_tenant_fecha_idx ON gastos (tenant_id, fecha);

-- «Vencida» y «Facturada» se calculan: no se guardan en estado.
CREATE TABLE IF NOT EXISTS cotizaciones (
  id                      UUID PRIMARY KEY,
  tenant_id               UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  numero                  INTEGER NOT NULL,
  fecha                   DATE NOT NULL,
  valida_hasta            DATE NOT NULL,
  cliente_tipo_id         VARCHAR(5),
  cliente_identificacion  VARCHAR(20),
  cliente_nombre          VARCHAR(300) NOT NULL,
  cliente_email           VARCHAR(255),
  cliente_direccion       VARCHAR(300),
  notas                   VARCHAR(1000),
  subtotal                DECIMAL(14,2) NOT NULL,
  descuento               DECIMAL(14,2) NOT NULL,
  iva                     DECIMAL(14,2) NOT NULL,
  total                   DECIMAL(14,2) NOT NULL,
  estado                  VARCHAR(12) NOT NULL DEFAULT 'ABIERTA',
  comprobante_id          UUID REFERENCES comprobantes(id) ON DELETE SET NULL,
  usuario_id              VARCHAR(64),
  created_at              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, numero)
);

-- iva guarda el código de tarifa del SRI: 0, 6 y 7 son todas de 0 % pero no equivalen.
CREATE TABLE IF NOT EXISTS cotizacion_lineas (
  cotizacion_id  UUID NOT NULL REFERENCES cotizaciones(id) ON DELETE CASCADE,
  linea          INTEGER NOT NULL,
  codigo         VARCHAR(50) NOT NULL,
  descripcion    VARCHAR(300) NOT NULL,
  cantidad       DECIMAL(18,6) NOT NULL,
  precio         DECIMAL(14,6) NOT NULL,
  descuento      DECIMAL(14,2) NOT NULL DEFAULT 0,
  iva            VARCHAR(2) NOT NULL,
  PRIMARY KEY (cotizacion_id, linea)
);
