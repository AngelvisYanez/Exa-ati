CREATE TABLE IF NOT EXISTS demo_sesiones (
  id UUID PRIMARY KEY,
  inicio_ms BIGINT NOT NULL UNIQUE,
  cupos INTEGER NOT NULL CHECK (cupos > 0),
  enlace VARCHAR(2048) NOT NULL,
  abierta BOOLEAN NOT NULL
);

CREATE TABLE IF NOT EXISTS demo_reservas (
  id UUID PRIMARY KEY,
  sesion_id UUID NOT NULL REFERENCES demo_sesiones(id),
  solicitud_id UUID NOT NULL,
  nombre VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL,
  telefono VARCHAR(20) NOT NULL,
  correo_estado VARCHAR(10) NOT NULL CHECK (correo_estado IN ('pendiente', 'enviado', 'fallido')),
  creada_ms BIGINT NOT NULL,
  UNIQUE (sesion_id, email),
  UNIQUE (sesion_id, solicitud_id)
);
