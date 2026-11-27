-- 06_soluciones.sql
-- Registro de solucion: lo que hizo el analista al resolver o cerrar un ticket.

BEGIN;

CREATE TABLE soluciones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES tickets(id),
    autor_id UUID NOT NULL REFERENCES usuarios(id),
    descripcion TEXT NOT NULL,
    creado_en TIMESTAMP NOT NULL DEFAULT LOCALTIMESTAMP
);

CREATE INDEX soluciones_ticket_idx ON soluciones (ticket_id);

COMMIT;