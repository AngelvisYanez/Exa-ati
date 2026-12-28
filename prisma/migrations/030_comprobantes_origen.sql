-- Módulo que emitió el comprobante: POS o ECOMMERCE (PostgreSQL)
-- El código guarda y filtra por esta columna, pero ninguna migración la creaba: sin ella fallan
-- las ventas del punto de venta y las facturas de eCommerce.
-- Aditiva y repetible: si la columna ya existe, no cambia nada. Los comprobantes anteriores quedan en NULL.
-- Rollback: 030_comprobantes_origen_down.sql
ALTER TABLE comprobantes ADD COLUMN IF NOT EXISTS origen VARCHAR(20);
