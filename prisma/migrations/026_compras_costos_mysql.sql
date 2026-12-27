-- Compras con inventario, costo por producto y líneas de venta (MySQL)
-- Aditiva: no modifica tablas ni datos existentes. Requiere 017.
-- Rollback: 026_compras_costos_mysql_down.sql

CREATE TABLE IF NOT EXISTS compras_inventario (
  id             CHAR(36) NOT NULL,
  tenant_id      CHAR(36) NOT NULL,
  clave_acceso   VARCHAR(49) NOT NULL,
  suma_stock     TINYINT(1) NOT NULL,
  usuario_id     VARCHAR(64) NULL,
  created_at     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY compras_inventario_clave_key (tenant_id, clave_acceso),
  CONSTRAINT compras_inventario_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS proveedor_productos (
  id                CHAR(36) NOT NULL,
  tenant_id         CHAR(36) NOT NULL,
  proveedor_ruc     VARCHAR(20) NOT NULL,
  codigo_proveedor  VARCHAR(100) NOT NULL,
  producto_id       CHAR(36) NULL,
  factor            DECIMAL(18,6) NOT NULL DEFAULT 1,
  updated_at        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY proveedor_productos_codigo_key (tenant_id, proveedor_ruc, codigo_proveedor),
  CONSTRAINT proveedor_productos_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  CONSTRAINT proveedor_productos_producto_fk FOREIGN KEY (producto_id) REFERENCES productos(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS producto_costos (
  id              CHAR(36) NOT NULL,
  tenant_id       CHAR(36) NOT NULL,
  producto_id     CHAR(36) NOT NULL,
  fecha           DATE NOT NULL,
  costo_unitario  DECIMAL(14,6) NOT NULL,
  origen          VARCHAR(10) NOT NULL,
  clave_acceso    VARCHAR(49) NULL,
  created_at      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY producto_costos_vigente_idx (tenant_id, producto_id, fecha),
  CONSTRAINT producto_costos_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  CONSTRAINT producto_costos_producto_fk FOREIGN KEY (producto_id) REFERENCES productos(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS comprobante_lineas (
  comprobante_id      CHAR(36) NOT NULL,
  linea               INT NOT NULL,
  tenant_id           CHAR(36) NOT NULL,
  codigo              VARCHAR(50) NOT NULL,
  descripcion         VARCHAR(500) NOT NULL,
  cantidad            DECIMAL(18,6) NOT NULL,
  total_sin_impuesto  DECIMAL(14,6) NOT NULL,
  PRIMARY KEY (comprobante_id, linea),
  KEY comprobante_lineas_tenant_idx (tenant_id, codigo),
  CONSTRAINT comprobante_lineas_comprobante_fk FOREIGN KEY (comprobante_id) REFERENCES comprobantes(id) ON DELETE CASCADE,
  CONSTRAINT comprobante_lineas_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
