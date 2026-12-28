-- Rollback de 028_compras_foto_links_cobro_mysql.sql
-- Atención: se pierden los links de cobro, las credenciales de PayPhone de las empresas y el detalle de las compras por foto.
-- Los pagos registrados, el stock y los costos no cambian.
DROP TABLE IF EXISTS cobro_intentos;
DROP TABLE IF EXISTS cobro_links;
DROP TABLE IF EXISTS pasarela_cobro;
DROP TABLE IF EXISTS compras_foto;
