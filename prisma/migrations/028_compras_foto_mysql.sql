-- Compras leídas de una foto (MySQL)
-- Aditiva: no modifica tablas ni datos existentes. Requiere 027.
-- Rollback: 028_compras_foto_mysql_down.sql

CREATE TABLE IF NOT EXISTS compras_foto (
  tenant_id         CHAR(36) NOT NULL,
  clave             VARCHAR(49) NOT NULL,
  proveedor_ruc     VARCHAR(13) NOT NULL,
  proveedor_nombre  VARCHAR(255) NOT NULL,
  numero            VARCHAR(17) NOT NULL,
  fecha             DATE NOT NULL,
  iva               DECIMAL(14,2) NOT NULL,
  total             DECIMAL(14,2) NOT NULL,
  lineas            MEDIUMTEXT NOT NULL,
  created_at        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (tenant_id, clave),
  CONSTRAINT compras_foto_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
