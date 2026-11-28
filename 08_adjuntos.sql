-- 08_adjuntos.sql
-- Archivos adjuntos de los tickets y evidencias de la solucion.
-- El archivo se guarda en backend/uploads con un nombre aleatorio;
-- aqui queda su nombre original, tipo, tamano y quien lo subio.

BEGIN;

CREATE TABLE adjuntos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES tickets(id),
    solucion_id UUID REFERENCES soluciones(id),
    subido_por UUID NOT NULL REFERENCES usuarios(id),
    nombre_original VARCHAR(255) NOT NULL,
    nombre_archivo VARCHAR(100) NOT NULL UNIQUE,
    tipo_mime VARCHAR(150),
    tamano INT NOT NULL,
    creado_en TIMESTAMP NOT NULL DEFAULT LOCALTIMESTAMP
);

CREATE INDEX adjuntos_ticket_idx ON adjuntos (ticket_id);

COMMIT;
