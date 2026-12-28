-- Compras leídas de una foto y links de cobro (PostgreSQL)
-- Aditiva: no modifica tablas ni datos existentes. Requiere 027.
-- Rollback: 028_compras_foto_links_cobro_down.sql

-- Encabezado y líneas revisadas de una compra sin XML. La foto no se guarda.
-- clave = FOTO-{RUC}-{número de 15 dígitos}: la misma que ocupa compras_inventario.clave_acceso.
CREATE TABLE IF NOT EXISTS compras_foto (
  tenant_id         UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  clave             VARCHAR(49) NOT NULL,
  proveedor_ruc     VARCHAR(13) NOT NULL,
  proveedor_nombre  VARCHAR(255) NOT NULL,
  numero            VARCHAR(17) NOT NULL,
  fecha             DATE NOT NULL,
  iva               DECIMAL(14,2) NOT NULL CHECK (iva >= 0),
  total             DECIMAL(14,2) NOT NULL CHECK (total > 0),
  lineas            TEXT NOT NULL,
  created_at        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, clave)
);

-- Cuenta BENDO de cada empresa. El secreto se guarda cifrado y nunca se devuelve.
CREATE TABLE IF NOT EXISTS pasarela_cobro (
  tenant_id        UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  client_id        VARCHAR(200) NOT NULL,
  secreto_cifrado  TEXT NOT NULL,
  punto_venta      VARCHAR(120) NOT NULL,
  usuario_id       VARCHAR(64),
  updated_at       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- estado: ACTIVO, PAGADO o ANULADO. «Vencido» se calcula.
CREATE TABLE IF NOT EXISTS cobro_links (
  id          UUID PRIMARY KEY,
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  cuenta_id   UUID NOT NULL,
  token       VARCHAR(48) NOT NULL UNIQUE,
  monto       DECIMAL(14,2) NOT NULL CHECK (monto > 0),
  estado      VARCHAR(10) NOT NULL DEFAULT 'ACTIVO',
  vence_en    TIMESTAMP(3) NOT NULL,
  pagado_en   TIMESTAMP(3),
  usuario_id  VARCHAR(64),
  created_at  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS cobro_links_cuenta_idx ON cobro_links (tenant_id, cuenta_id, created_at);

-- Página de pago de BENDO abierta por el cliente. `aviso` identifica su webhook.
-- estado: PREPARANDO, ABIERTO, PAGADO, CERRADO, POR_VERIFICAR o DESCARTADO.
CREATE TABLE IF NOT EXISTS cobro_intentos (
  id                     UUID PRIMARY KEY,
  tenant_id              UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  link_id                UUID NOT NULL REFERENCES cobro_links(id) ON DELETE CASCADE,
  aviso                  VARCHAR(48) NOT NULL UNIQUE,
  bendo_link_id          VARCHAR(120),
  checkout_url           TEXT,
  vence_en               TIMESTAMP(3) NOT NULL,
  transaccion            VARCHAR(120),
  autorizacion           VARCHAR(120),
  estado                 VARCHAR(15) NOT NULL DEFAULT 'PREPARANDO',
  detalle                VARCHAR(300),
  created_at             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS cobro_intentos_link_idx ON cobro_intentos (link_id, estado);
