-- 07_suspension.sql
-- Estado "suspendido": motivo, desde cuando y tiempo total en pausa (para correr el SLA).

BEGIN;

ALTER TABLE tickets
    ADD COLUMN suspendido_desde TIMESTAMP,
    ADD COLUMN motivo_suspension VARCHAR(30)
        CHECK (motivo_suspension IN ('usuario_no_responde', 'usuario_no_disponible',
                                     'espera_proveedor', 'espera_aprobacion')),
    ADD COLUMN tiempo_pausado INTERVAL NOT NULL DEFAULT INTERVAL '0';

COMMIT;