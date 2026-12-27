-- Rollback de 026_compras_costos_mysql.sql (MySQL)
-- Atención: se pierden los costos y el registro de compras. El stock y el kardex no cambian.
DROP TABLE IF EXISTS comprobante_lineas;
DROP TABLE IF EXISTS producto_costos;
DROP TABLE IF EXISTS proveedor_productos;
DROP TABLE IF EXISTS compras_inventario;
