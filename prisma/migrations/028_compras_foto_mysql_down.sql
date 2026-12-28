-- Rollback de 028_compras_foto_mysql.sql
-- Atención: se pierde el detalle de las compras por foto.
-- El stock y los costos no cambian.
DROP TABLE IF EXISTS compras_foto;
