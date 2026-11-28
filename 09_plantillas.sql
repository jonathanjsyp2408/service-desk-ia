-- 09_plantillas.sql
-- Plantillas de respuesta para los analistas.
-- {nombre}, {codigo} y {analista} se reemplazan al usarlas en un ticket.

BEGIN;

CREATE TABLE plantillas_respuesta (
    id SERIAL PRIMARY KEY,
    titulo VARCHAR(100) NOT NULL UNIQUE,
    contenido TEXT NOT NULL,
    activa BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMP NOT NULL DEFAULT LOCALTIMESTAMP,
    actualizado_en TIMESTAMP NOT NULL DEFAULT LOCALTIMESTAMP
);

INSERT INTO plantillas_respuesta (titulo, contenido) VALUES
('Recepción del caso',
'Hola {nombre}, recibimos su caso {codigo}. Mi nombre es {analista} y estaré a cargo de su atención. Le informaremos cualquier avance por este medio.'),

('Solicitud de información adicional',
'Hola {nombre}, para avanzar con su caso {codigo} necesitamos la siguiente información:
- Nombre del equipo o programa afectado.
- Mensaje de error que aparece (si es posible, adjunte una captura).
- Desde cuándo se presenta el problema.
Quedamos atentos a su respuesta.
Atentamente, {analista}'),

('Intento de contacto sin respuesta',
'Hola {nombre}, intentamos comunicarnos con usted por teléfono para revisar el caso {codigo}, pero no fue posible. Por favor indíquenos un horario en el que podamos contactarle.
Atentamente, {analista}'),

('Escalamiento a nivel 2',
'Hola {nombre}, su caso {codigo} requiere una revisión especializada, por lo que fue escalado al nivel 2 de soporte. Un especialista se comunicará con usted.
Atentamente, {analista}'),

('Escalamiento a proveedor externo',
'Hola {nombre}, su caso {codigo} fue escalado al proveedor externo responsable del servicio. Le mantendremos informado sobre los avances.
Atentamente, {analista}'),

('Solicitud de aprobación',
'Hola {nombre}, su solicitud {codigo} requiere la aprobación de su jefe inmediato. Ya enviamos la solicitud y continuaremos el proceso cuando la recibamos.
Atentamente, {analista}'),

('Caso resuelto',
'Hola {nombre}, su caso {codigo} fue resuelto. Por favor verifique que todo funcione correctamente. Si el problema continúa, responda este mensaje y lo revisaremos. Gracias por su paciencia.
Atentamente, {analista}'),

('Cierre por falta de respuesta',
'Hola {nombre}, no hemos recibido respuesta sobre el caso {codigo}, por lo que procederemos a cerrarlo. Si aún necesita ayuda, puede crear un nuevo ticket en la plataforma.
Atentamente, {analista}');

COMMIT;