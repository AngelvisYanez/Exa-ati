CREATE TABLE IF NOT EXISTS demo_sesiones (
  id CHAR(36) PRIMARY KEY,
  inicio_ms BIGINT NOT NULL UNIQUE,
  cupos INTEGER NOT NULL CHECK (cupos > 0),
  enlace VARCHAR(2048) NOT NULL,
  abierta BOOLEAN NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS demo_reservas (
  id CHAR(36) PRIMARY KEY,
  sesion_id CHAR(36) NOT NULL,
  solicitud_id CHAR(36) NOT NULL,
  nombre VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL,
  telefono VARCHAR(20) NOT NULL,
  correo_estado VARCHAR(10) NOT NULL CHECK (correo_estado IN ('pendiente', 'enviado', 'fallido')),
  creada_ms BIGINT NOT NULL,
  UNIQUE (sesion_id, email),
  UNIQUE (sesion_id, solicitud_id),
  FOREIGN KEY (sesion_id) REFERENCES demo_sesiones(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
