-- Rollback de 027_caja_gastos_cotizaciones_mysql.sql
-- Atención: se pierden los turnos de caja, los gastos y las cotizaciones. Las facturas no cambian.
DROP TABLE IF EXISTS cotizacion_lineas;
DROP TABLE IF EXISTS cotizaciones;
DROP TABLE IF EXISTS gastos;
DROP TABLE IF EXISTS caja_movimientos;
DROP TABLE IF EXISTS caja_sesiones;
