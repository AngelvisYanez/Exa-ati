-- Compras con inventario, costo por producto y líneas de venta (PostgreSQL)
-- Aditiva: no modifica tablas ni datos existentes. Requiere 017.
-- Rollback: 026_compras_costos_down.sql

-- Una fila por factura de proveedor ya revisada. Se identifica por clave de acceso
-- para que borrar y reimportar el comprobante no permita sumar el stock dos veces.
CREATE TABLE IF NOT EXISTS compras_inventario (
  id             UUID PRIMARY KEY,
  tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  clave_acceso   VARCHAR(49) NOT NULL,
  suma_stock     BOOLEAN NOT NULL,
  usuario_id     VARCHAR(64),
  created_at     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, clave_acceso)
);

-- Equivalencia entre el código del proveedor y el producto propio.
-- producto_id nulo = línea que no es inventario. factor = unidades propias por unidad facturada.
CREATE TABLE IF NOT EXISTS proveedor_productos (
  id                UUID PRIMARY KEY,
  tenant_id         UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  proveedor_ruc     VARCHAR(20) NOT NULL,
  codigo_proveedor  VARCHAR(100) NOT NULL,
  producto_id       UUID REFERENCES productos(id) ON DELETE CASCADE,
  factor            DECIMAL(18,6) NOT NULL DEFAULT 1,
  updated_at        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, proveedor_ruc, codigo_proveedor)
);

-- Historial de costos sin IVA. A cada venta se le aplica el último costo con fecha igual o anterior.
CREATE TABLE IF NOT EXISTS producto_costos (
  id              UUID PRIMARY KEY,
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  producto_id     UUID NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  fecha           DATE NOT NULL,
  costo_unitario  DECIMAL(14,6) NOT NULL CHECK (costo_unitario >= 0),
  origen          VARCHAR(10) NOT NULL,
  clave_acceso    VARCHAR(49),
  created_at      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS producto_costos_vigente_idx ON producto_costos (tenant_id, producto_id, fecha);

-- Líneas de facturas y notas de crédito emitidas, extraídas de su XML.
CREATE TABLE IF NOT EXISTS comprobante_lineas (
  comprobante_id      UUID NOT NULL REFERENCES comprobantes(id) ON DELETE CASCADE,
  linea               INTEGER NOT NULL,
  tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  codigo              VARCHAR(50) NOT NULL,
  descripcion         VARCHAR(500) NOT NULL,
  cantidad            DECIMAL(18,6) NOT NULL,
  total_sin_impuesto  DECIMAL(14,6) NOT NULL,
  PRIMARY KEY (comprobante_id, linea)
);
CREATE INDEX IF NOT EXISTS comprobante_lineas_tenant_idx ON comprobante_lineas (tenant_id, codigo);
