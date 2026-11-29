-- 10_recuperacion.sql
-- "Olvide mi contrasena": enlaces de recuperacion enviados al correo personal.
-- Solo se guarda la huella (SHA-256) del token, nunca el token; vence en 30 minutos y sirve una vez.

BEGIN;

CREATE TABLE recuperacion_contrasena (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    expira_en TIMESTAMP NOT NULL,
    usado_en TIMESTAMP,
    creado_en TIMESTAMP NOT NULL DEFAULT LOCALTIMESTAMP
);

CREATE INDEX recuperacion_usuario_idx ON recuperacion_contrasena (usuario_id);

COMMIT;