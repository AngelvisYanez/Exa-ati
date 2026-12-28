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

-- Cuenta de PayPhone de cada empresa. El token se guarda cifrado y nunca se devuelve.
CREATE TABLE IF NOT EXISTS pasarela_cobro (
  tenant_id      UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  store_id       VARCHAR(100) NOT NULL,
  token_cifrado  TEXT NOT NULL,
  usuario_id     VARCHAR(64),
  updated_at     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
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

-- Un intento por cada vez que el cliente abre la pasarela.
-- estado: PREPARADO, CONFIRMANDO, PAGADO, RECHAZADO o POR_VERIFICAR.
CREATE TABLE IF NOT EXISTS cobro_intentos (
  id                     UUID PRIMARY KEY,
  tenant_id              UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  link_id                UUID NOT NULL REFERENCES cobro_links(id) ON DELETE CASCADE,
  client_transaction_id  VARCHAR(30) NOT NULL UNIQUE,
  payphone_id            VARCHAR(30),
  autorizacion           VARCHAR(50),
  estado                 VARCHAR(15) NOT NULL DEFAULT 'PREPARADO',
  detalle                VARCHAR(300),
  created_at             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS cobro_intentos_link_idx ON cobro_intentos (link_id, estado);
