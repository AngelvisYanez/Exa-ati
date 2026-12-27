-- Turnos de caja, gastos y cotizaciones (MySQL)
-- Aditiva: no modifica tablas ni datos existentes. Requiere 026.
-- Rollback: 027_caja_gastos_cotizaciones_mysql_down.sql

CREATE TABLE IF NOT EXISTS caja_sesiones (
  id              CHAR(36) NOT NULL,
  tenant_id       CHAR(36) NOT NULL,
  usuario_id      VARCHAR(64) NOT NULL,
  usuario_nombre  VARCHAR(255) NOT NULL,
  abierta_por     VARCHAR(64) NULL,
  monto_inicial   DECIMAL(14,2) NOT NULL,
  abierta_en      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  cerrada_en      TIMESTAMP(3) NULL,
  esperado        DECIMAL(14,2) NULL,
  contado         DECIMAL(14,2) NULL,
  nota_cierre     VARCHAR(300) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY caja_sesiones_abierta_key (tenant_id, abierta_por),
  KEY caja_sesiones_tenant_idx (tenant_id, abierta_en),
  CONSTRAINT caja_sesiones_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS caja_movimientos (
  id              CHAR(36) NOT NULL,
  tenant_id       CHAR(36) NOT NULL,
  sesion_id       CHAR(36) NOT NULL,
  tipo            VARCHAR(10) NOT NULL,
  forma_pago      VARCHAR(2) NOT NULL DEFAULT '01',
  monto           DECIMAL(14,2) NOT NULL,
  motivo          VARCHAR(255) NOT NULL,
  comprobante_id  CHAR(36) NULL,
  created_at      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY caja_movimientos_comprobante_key (comprobante_id),
  KEY caja_movimientos_sesion_idx (sesion_id, created_at),
  CONSTRAINT caja_movimientos_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  CONSTRAINT caja_movimientos_sesion_fk FOREIGN KEY (sesion_id) REFERENCES caja_sesiones(id) ON DELETE CASCADE,
  CONSTRAINT caja_movimientos_comprobante_fk FOREIGN KEY (comprobante_id) REFERENCES comprobantes(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS gastos (
  id                  CHAR(36) NOT NULL,
  tenant_id           CHAR(36) NOT NULL,
  fecha               DATE NOT NULL,
  categoria           VARCHAR(30) NOT NULL,
  descripcion         VARCHAR(255) NOT NULL,
  proveedor           VARCHAR(255) NULL,
  documento           VARCHAR(30) NULL,
  clave_acceso        VARCHAR(49) NULL,
  base                DECIMAL(14,2) NOT NULL,
  iva                 DECIMAL(14,2) NOT NULL DEFAULT 0,
  total               DECIMAL(14,2) NOT NULL,
  pagado_con          VARCHAR(15) NOT NULL,
  caja_movimiento_id  CHAR(36) NULL,
  usuario_id          VARCHAR(64) NULL,
  anulado_en          TIMESTAMP(3) NULL,
  created_at          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY gastos_clave_key (tenant_id, clave_acceso),
  KEY gastos_tenant_fecha_idx (tenant_id, fecha),
  CONSTRAINT gastos_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  CONSTRAINT gastos_movimiento_fk FOREIGN KEY (caja_movimiento_id) REFERENCES caja_movimientos(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cotizaciones (
  id                      CHAR(36) NOT NULL,
  tenant_id               CHAR(36) NOT NULL,
  numero                  INT NOT NULL,
  fecha                   DATE NOT NULL,
  valida_hasta            DATE NOT NULL,
  cliente_tipo_id         VARCHAR(5) NULL,
  cliente_identificacion  VARCHAR(20) NULL,
  cliente_nombre          VARCHAR(300) NOT NULL,
  cliente_email           VARCHAR(255) NULL,
  cliente_direccion       VARCHAR(300) NULL,
  notas                   VARCHAR(1000) NULL,
  subtotal                DECIMAL(14,2) NOT NULL,
  descuento               DECIMAL(14,2) NOT NULL,
  iva                     DECIMAL(14,2) NOT NULL,
  total                   DECIMAL(14,2) NOT NULL,
  estado                  VARCHAR(12) NOT NULL DEFAULT 'ABIERTA',
  comprobante_id          CHAR(36) NULL,
  usuario_id              VARCHAR(64) NULL,
  created_at              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY cotizaciones_numero_key (tenant_id, numero),
  CONSTRAINT cotizaciones_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  CONSTRAINT cotizaciones_comprobante_fk FOREIGN KEY (comprobante_id) REFERENCES comprobantes(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cotizacion_lineas (
  cotizacion_id  CHAR(36) NOT NULL,
  linea          INT NOT NULL,
  codigo         VARCHAR(50) NOT NULL,
  descripcion    VARCHAR(300) NOT NULL,
  cantidad       DECIMAL(18,6) NOT NULL,
  precio         DECIMAL(14,6) NOT NULL,
  descuento      DECIMAL(14,2) NOT NULL DEFAULT 0,
  iva            VARCHAR(2) NOT NULL,
  PRIMARY KEY (cotizacion_id, linea),
  CONSTRAINT cotizacion_lineas_cotizacion_fk FOREIGN KEY (cotizacion_id) REFERENCES cotizaciones(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
