-- Compras leídas de una foto (PostgreSQL)
-- Aditiva: no modifica tablas ni datos existentes. Requiere 027.
-- Rollback: 028_compras_foto_down.sql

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
