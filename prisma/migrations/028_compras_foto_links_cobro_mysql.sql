-- Compras leídas de una foto y links de cobro (MySQL)
-- Aditiva: no modifica tablas ni datos existentes. Requiere 027.
-- Rollback: 028_compras_foto_links_cobro_mysql_down.sql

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

CREATE TABLE IF NOT EXISTS pasarela_cobro (
  tenant_id        CHAR(36) NOT NULL,
  client_id        VARCHAR(200) NOT NULL,
  secreto_cifrado  TEXT NOT NULL,
  punto_venta      VARCHAR(120) NOT NULL,
  usuario_id       VARCHAR(64) NULL,
  updated_at       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (tenant_id),
  CONSTRAINT pasarela_cobro_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cobro_links (
  id          CHAR(36) NOT NULL,
  tenant_id   CHAR(36) NOT NULL,
  cuenta_id   CHAR(36) NOT NULL,
  token       VARCHAR(48) NOT NULL,
  monto       DECIMAL(14,2) NOT NULL,
  estado      VARCHAR(10) NOT NULL DEFAULT 'ACTIVO',
  vence_en    DATETIME(3) NOT NULL,
  pagado_en   DATETIME(3) NULL,
  usuario_id  VARCHAR(64) NULL,
  created_at  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY cobro_links_token_key (token),
  KEY cobro_links_cuenta_idx (tenant_id, cuenta_id, created_at),
  CONSTRAINT cobro_links_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cobro_intentos (
  id                     CHAR(36) NOT NULL,
  tenant_id              CHAR(36) NOT NULL,
  link_id                CHAR(36) NOT NULL,
  aviso                  VARCHAR(48) NOT NULL,
  bendo_link_id          VARCHAR(120) NULL,
  checkout_url           TEXT NULL,
  vence_en               DATETIME(3) NOT NULL,
  transaccion            VARCHAR(120) NULL,
  autorizacion           VARCHAR(120) NULL,
  estado                 VARCHAR(15) NOT NULL DEFAULT 'PREPARANDO',
  detalle                VARCHAR(300) NULL,
  created_at             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at             DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY cobro_intentos_aviso_key (aviso),
  KEY cobro_intentos_link_idx (link_id, estado),
  CONSTRAINT cobro_intentos_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  CONSTRAINT cobro_intentos_link_fk FOREIGN KEY (link_id) REFERENCES cobro_links(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
