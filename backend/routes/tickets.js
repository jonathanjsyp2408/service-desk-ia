const express = require('express');
const pool = require('../db');
const { verificarToken, requerirRol } = require('../middleware/auth');
const { procesarTicket } = require('../ia');

const router = express.Router();
router.use(verificarToken); // todas las rutas de tickets exigen sesión

const ESTADOS = ['abierto', 'en_progreso', 'suspendido', 'resuelto', 'cerrado'];
const ESTADOS_ACTIVOS = ['abierto', 'en_progreso'];
const ESTADOS_FINALES = ['resuelto', 'cerrado'];
const PRIORIDADES = ['baja', 'media', 'alta', 'critica'];
const NIVELES = [1, 2, 3];
const MOTIVOS_SUSPENSION = {
  usuario_no_responde: 'El usuario no responde',
  usuario_no_disponible: 'El usuario terminó turno o no está disponible',
  espera_proveedor: 'En espera de proveedor',
  espera_aprobacion: 'En espera de aprobación',
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esPersonal = (rol) => rol === 'analista' || rol === 'administrador';

// Error con codigo HTTP: se lanza dentro de una transaccion y el catch responde
class ErrorHttp extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

// Estado del SLA calculado en la consulta:
// cumplido / incumplido (ya resuelto), pausado (suspendido), vencido,
// por_vencer (75 % del tiempo), en_tiempo
const SLA_ESTADO = `
  CASE
    WHEN t.fecha_limite IS NULL THEN NULL
    WHEN t.resuelto_en IS NOT NULL THEN
      CASE WHEN t.resuelto_en <= t.fecha_limite THEN 'cumplido' ELSE 'incumplido' END
    WHEN t.estado = 'suspendido' THEN 'pausado'
    WHEN LOCALTIMESTAMP > t.fecha_limite THEN 'vencido'
    WHEN LOCALTIMESTAMP >= t.creado_en + (t.fecha_limite - t.creado_en) * 0.75 THEN 'por_vencer'
    ELSE 'en_tiempo'
  END`;

const SELECT_TICKET = `
  SELECT t.id, t.numero, t.codigo, t.titulo, t.descripcion, t.estado, t.prioridad,
         t.categoria_ia, t.prioridad_ia, t.nivel, t.proveedor,
         t.creado_en, t.cerrado_en, t.resuelto_en, t.fecha_limite,
         ${SLA_ESTADO} AS sla_estado,
         t.motivo_suspension, t.suspendido_desde,
         FLOOR(EXTRACT(EPOCH FROM t.tiempo_pausado) / 60)::int AS minutos_pausados,
         t.respuesta_ia, t.tipo_respuesta_ia, t.respuesta_util, t.resuelto_por_ia,
         kb.codigo AS articulo_ia_codigo, kb.titulo AS articulo_ia_titulo,
         t.usuario_id, t.analista_id,
         c.nombre AS categoria,
         u.nombre AS solicitante,
         a.nombre AS analista
  FROM tickets t
  JOIN usuarios u ON u.id = t.usuario_id
  LEFT JOIN usuarios a ON a.id = t.analista_id
  LEFT JOIN categorias c ON c.id = t.categoria_id
  LEFT JOIN base_conocimiento kb ON kb.id = t.articulo_ia_id`;

// Siguiente codigo del tipo (INC-0007, REQ-0001...). El UPDATE bloquea la fila,
// asi dos tickets creados al mismo tiempo nunca reciben el mismo numero.
async function siguienteCodigo(client, categoriaId) {
  const { rows } = await client.query(
    `UPDATE categorias SET ultimo_numero = ultimo_numero + 1
     WHERE id = $1 RETURNING prefijo, ultimo_numero`,
    [categoriaId]
  );
  return `${rows[0].prefijo}-${String(rows[0].ultimo_numero).padStart(4, '0')}`;
}

// Fecha limite = creacion + horas del SLA (segun tipo y prioridad) + tiempo que estuvo en pausa
async function recalcularFechaLimite(client, ticketId) {
  await client.query(
    `UPDATE tickets t SET fecha_limite = (
       SELECT t.creado_en + make_interval(hours => s.horas) + t.tiempo_pausado
       FROM sla s
       WHERE s.categoria_id = t.categoria_id AND s.prioridad = t.prioridad
     )
     WHERE t.id = $1`,
    [ticketId]
  );
}

async function idCategoria(db, nombre) {
  const c = await db.query('SELECT id FROM categorias WHERE nombre = $1', [String(nombre).toLowerCase()]);
  return c.rows[0] ? c.rows[0].id : null;
}

// POST /api/tickets  -> crear ticket (solo rol usuario).
// La IA lo clasifica y redacta la primera respuesta al crearlo.
router.post('/', requerirRol('usuario'), async (req, res) => {
  const { titulo, descripcion, categoria } = req.body;
  if (!titulo || !descripcion) {
    return res.status(400).json({ error: 'titulo y descripcion son obligatorios' });
  }

  let client;
  try {
    // Categoria elegida por el usuario (opcional)
    let categoriaId = null;
    if (categoria) {
      categoriaId = await idCategoria(pool, categoria);
      if (!categoriaId) return res.status(400).json({ error: 'Categoría inválida' });
    }

    // IA: clasificacion + respuesta. Si falla devuelve null y el ticket se crea igual.
    const ia = await procesarTicket(titulo.trim(), descripcion.trim());
    if (!categoriaId && ia) categoriaId = await idCategoria(pool, ia.categoria);
    const prioridad = ia ? ia.prioridad : null;

    client = await pool.connect();
    await client.query('BEGIN');

    const { rows } = await client.query(
      `INSERT INTO tickets (usuario_id, categoria_id, titulo, descripcion, prioridad,
                            categoria_ia, prioridad_ia, respuesta_ia, tipo_respuesta_ia, articulo_ia_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [req.usuario.id, categoriaId, titulo.trim(), descripcion.trim(), prioridad,
       ia ? ia.categoria : null, ia ? ia.prioridad : null,
       ia ? ia.respuesta : null, ia ? ia.tipo_respuesta : null, ia ? ia.articulo_id : null]
    );
    const ticketId = rows[0].id;

    if (categoriaId) {
      const codigo = await siguienteCodigo(client, categoriaId);
      await client.query('UPDATE tickets SET codigo = $1 WHERE id = $2', [codigo, ticketId]);
    }
    await recalcularFechaLimite(client, ticketId);

    await client.query(
      `INSERT INTO historial_estados (ticket_id, estado_anterior, estado_nuevo)
       VALUES ($1, NULL, 'abierto')`,
      [ticketId]
    );
    await client.query('COMMIT');

    const t = await pool.query(SELECT_TICKET + ' WHERE t.id = $1', [ticketId]);
    res.status(201).json(t.rows[0]);
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  } finally {
    if (client) client.release();
  }
});

// GET /api/tickets  -> el usuario ve los suyos; analista/admin ven todos
router.get('/', async (req, res) => {
  try {
    const cond = [];
    const params = [];

    if (!esPersonal(req.usuario.rol)) {
      params.push(req.usuario.id);
      cond.push(`t.usuario_id = $${params.length}`);
    }
    if (req.query.estado) {
      if (!ESTADOS.includes(req.query.estado)) {
        return res.status(400).json({ error: `Estado inválido. Usa: ${ESTADOS.join(', ')}` });
      }
      params.push(req.query.estado);
      cond.push(`t.estado = $${params.length}`);
    }

    const where = cond.length ? ' WHERE ' + cond.join(' AND ') : '';
    const { rows } = await pool.query(SELECT_TICKET + where + ' ORDER BY t.creado_en DESC', params);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/tickets/:id  -> detalle con historial de estados, de cambios y soluciones
router.get('/:id', async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Ticket no encontrado' });

    const { rows } = await pool.query(SELECT_TICKET + ' WHERE t.id = $1', [req.params.id]);
    const ticket = rows[0];

    // Un usuario normal solo puede ver sus propios tickets
    if (!ticket || (!esPersonal(req.usuario.rol) && ticket.usuario_id !== req.usuario.id)) {
      return res.status(404).json({ error: 'Ticket no encontrado' });
    }

    const h = await pool.query(
      `SELECT estado_anterior, estado_nuevo, cambiado_en
       FROM historial_estados WHERE ticket_id = $1 ORDER BY cambiado_en`,
      [req.params.id]
    );
    const cambios = await pool.query(
      `SELECT hc.campo, hc.valor_anterior, hc.valor_nuevo, hc.cambiado_en, u.nombre AS usuario
       FROM historial_cambios hc
       LEFT JOIN usuarios u ON u.id = hc.usuario_id
       WHERE hc.ticket_id = $1 ORDER BY hc.cambiado_en`,
      [req.params.id]
    );
    const soluciones = await pool.query(
      `SELECT s.id, s.descripcion, s.creado_en, u.nombre AS autor
       FROM soluciones s
       JOIN usuarios u ON u.id = s.autor_id
       WHERE s.ticket_id = $1 ORDER BY s.creado_en`,
      [req.params.id]
    );
    res.json({
      ...ticket,
      motivo_suspension_texto: MOTIVOS_SUSPENSION[ticket.motivo_suspension] || null,
      historial: h.rows,
      cambios: cambios.rows,
      soluciones: soluciones.rows,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /api/tickets/:id/respuesta-ia  -> el usuario indica si la respuesta de la IA le sirvio.
// Solo aplica a respuestas de autoservicio, una sola vez y con el ticket abierto.
router.post('/:id/respuesta-ia', requerirRol('usuario'), async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Ticket no encontrado' });
  if (typeof req.body.util !== 'boolean') {
    return res.status(400).json({ error: 'Indica util: true o false' });
  }
  const util = req.body.util;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const act = await client.query(
      `SELECT usuario_id, estado, tipo_respuesta_ia, respuesta_util
       FROM tickets WHERE id = $1 FOR UPDATE`,
      [req.params.id]
    );
    const t = act.rows[0];
    if (!t || t.usuario_id !== req.usuario.id) throw new ErrorHttp(404, 'Ticket no encontrado');
    if (t.tipo_respuesta_ia !== 'autoservicio') {
      throw new ErrorHttp(400, 'Este ticket no tiene una respuesta de autoservicio');
    }
    if (t.respuesta_util !== null) throw new ErrorHttp(400, 'Ya respondiste sobre esta respuesta');
    if (t.estado !== 'abierto') throw new ErrorHttp(400, 'El ticket ya no está abierto');

    if (util) {
      await client.query(
        `UPDATE tickets SET respuesta_util = TRUE, resuelto_por_ia = TRUE,
                estado = 'resuelto', resuelto_en = LOCALTIMESTAMP
         WHERE id = $1`,
        [req.params.id]
      );
      await client.query(
        `INSERT INTO historial_estados (ticket_id, estado_anterior, estado_nuevo)
         VALUES ($1, 'abierto', 'resuelto')`,
        [req.params.id]
      );
    } else {
      await client.query('UPDATE tickets SET respuesta_util = FALSE WHERE id = $1', [req.params.id]);
    }
    await client.query(
      `INSERT INTO historial_cambios (ticket_id, usuario_id, campo, valor_anterior, valor_nuevo)
       VALUES ($1, $2, 'respuesta_ia', NULL, $3)`,
      [req.params.id, req.usuario.id, util ? 'Le sirvió: resuelto por la IA' : 'No le sirvió: pasa a un analista']
    );
    await client.query('COMMIT');

    const r = await pool.query(SELECT_TICKET + ' WHERE t.id = $1', [req.params.id]);
    res.json(r.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err instanceof ErrorHttp) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  } finally {
    client.release();
  }
});

// PATCH /api/tickets/:id  -> analista/admin: estado, prioridad, categoria, analista_id, nivel, proveedor
// - Al pasar a resuelto o cerrado desde un estado activo o suspendido, "solucion" es obligatoria.
// - Al suspender, "motivo_suspension" es obligatorio y el SLA queda en pausa.
// - Al reanudar, la fecha limite se corre el tiempo que estuvo suspendido.
router.patch('/:id', requerirRol('analista', 'administrador'), async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Ticket no encontrado' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const {
      estado, prioridad, categoria, analista_id, nivel, proveedor, solucion, motivo_suspension,
    } = req.body;

    // Datos actuales del ticket (FOR UPDATE: nadie mas lo modifica mientras tanto)
    const act = await client.query(
      `SELECT t.estado, t.prioridad, t.categoria_id, t.codigo, t.nivel, t.proveedor,
              t.resuelto_en, t.analista_id, t.motivo_suspension,
              c.nombre AS categoria, a.nombre AS analista
       FROM tickets t
       LEFT JOIN categorias c ON c.id = t.categoria_id
       LEFT JOIN usuarios a ON a.id = t.analista_id
       WHERE t.id = $1
       FOR UPDATE OF t`,
      [req.params.id]
    );
    const actual = act.rows[0];
    if (!actual) throw new ErrorHttp(404, 'Ticket no encontrado');

    const sets = [];
    const vals = [];
    const add = (col, val) => { vals.push(val); sets.push(`${col} = $${vals.length}`); };
    const cambios = []; // [campo, valor_anterior, valor_nuevo]
    let recalcularSla = false;
    let cambioEstado = false;
    let textoSolucion = '';

    // Estado
    if (estado !== undefined && estado !== actual.estado) {
      if (!ESTADOS.includes(estado)) {
        throw new ErrorHttp(400, `Estado inválido. Usa: ${ESTADOS.join(', ')}`);
      }

      // Registro de solucion: obligatorio al resolver o cerrar un ticket que no estaba resuelto
      const resuelve = ESTADOS_FINALES.includes(estado) && !ESTADOS_FINALES.includes(actual.estado);
      if (resuelve) {
        textoSolucion = typeof solucion === 'string' ? solucion.trim() : '';
        if (textoSolucion.length < 10) {
          throw new ErrorHttp(400, 'Para resolver o cerrar el ticket describe la solución aplicada (mínimo 10 caracteres)');
        }
        if (textoSolucion.length > 4000) {
          throw new ErrorHttp(400, 'La solución es demasiado larga (máximo 4000 caracteres)');
        }
      }

      // Suspender: solo tickets activos y con motivo; el SLA queda en pausa
      if (estado === 'suspendido') {
        if (!ESTADOS_ACTIVOS.includes(actual.estado)) {
          throw new ErrorHttp(400, 'Solo se pueden suspender tickets abiertos o en progreso');
        }
        if (!MOTIVOS_SUSPENSION[motivo_suspension]) {
          throw new ErrorHttp(400, 'Elige el motivo de la suspensión');
        }
        add('motivo_suspension', motivo_suspension);
        sets.push('suspendido_desde = LOCALTIMESTAMP');
        cambios.push(['suspension', null, MOTIVOS_SUSPENSION[motivo_suspension]]);
      }

      // Reanudar: se suma el tiempo en pausa y se corre la fecha limite
      if (actual.estado === 'suspendido') {
        sets.push('tiempo_pausado = tiempo_pausado + (LOCALTIMESTAMP - suspendido_desde)');
        sets.push('suspendido_desde = NULL');
        sets.push('motivo_suspension = NULL');
        cambios.push(['suspension', MOTIVOS_SUSPENSION[actual.motivo_suspension] || null, 'Reanudado']);
        recalcularSla = true;
      }

      cambioEstado = true;
      add('estado', estado);
      sets.push(estado === 'cerrado' ? 'cerrado_en = NOW()' : 'cerrado_en = NULL');
      if (ESTADOS_FINALES.includes(estado)) {
        if (!actual.resuelto_en) sets.push('resuelto_en = LOCALTIMESTAMP');
      } else {
        sets.push('resuelto_en = NULL'); // se reabrio
      }
    }

    // Prioridad
    if (prioridad !== undefined && prioridad !== actual.prioridad) {
      if (!PRIORIDADES.includes(prioridad)) {
        throw new ErrorHttp(400, `Prioridad inválida. Usa: ${PRIORIDADES.join(', ')}`);
      }
      add('prioridad', prioridad);
      cambios.push(['prioridad', actual.prioridad, prioridad]);
      recalcularSla = true;
    }

    // Tipo (categoria): si cambia, el ticket recibe un codigo nuevo
    if (categoria !== undefined && String(categoria).toLowerCase() !== actual.categoria) {
      const nuevaId = await idCategoria(client, categoria);
      if (!nuevaId) throw new ErrorHttp(400, 'Categoría inválida');
      const nuevoCodigo = await siguienteCodigo(client, nuevaId);
      add('categoria_id', nuevaId);
      add('codigo', nuevoCodigo);
      cambios.push(['categoria', actual.categoria, String(categoria).toLowerCase()]);
      cambios.push(['codigo', actual.codigo, nuevoCodigo]);
      recalcularSla = true;
    }

    // Analista asignado
    if (analista_id !== undefined && analista_id !== actual.analista_id) {
      if (!UUID_RE.test(String(analista_id))) throw new ErrorHttp(400, 'analista_id inválido');
      const a = await client.query(
        `SELECT u.id, u.nombre FROM usuarios u JOIN roles r ON r.id = u.rol_id
         WHERE u.id = $1 AND r.nombre IN ('analista', 'administrador')`,
        [analista_id]
      );
      if (!a.rows[0]) throw new ErrorHttp(400, 'El analista no existe o no tiene rol de analista');
      add('analista_id', analista_id);
      cambios.push(['analista', actual.analista, a.rows[0].nombre]);
    }

    // Nivel de soporte (1 Service Desk, 2 en sitio/especializado, 3 proveedor externo)
    let nivelNuevo = actual.nivel;
    if (nivel !== undefined) {
      nivelNuevo = Number(nivel);
      if (!NIVELES.includes(nivelNuevo)) throw new ErrorHttp(400, 'Nivel inválido. Usa: 1, 2 o 3');
      if (nivelNuevo !== actual.nivel) {
        add('nivel', nivelNuevo);
        cambios.push(['nivel', String(actual.nivel), String(nivelNuevo)]);
      }
    }

    // Proveedor: obligatorio en nivel 3; en niveles 1 y 2 se borra
    if (nivelNuevo === 3) {
      const prov = proveedor !== undefined ? String(proveedor).trim() : (actual.proveedor || '');
      if (!prov) throw new ErrorHttp(400, 'Indica el proveedor externo para el nivel 3');
      if (prov.length > 150) throw new ErrorHttp(400, 'El nombre del proveedor es demasiado largo');
      if (prov !== actual.proveedor) {
        add('proveedor', prov);
        cambios.push(['proveedor', actual.proveedor, prov]);
      }
    } else if (actual.proveedor) {
      add('proveedor', null);
    }

    if (sets.length === 0) throw new ErrorHttp(400, 'No hay cambios para aplicar');

    vals.push(req.params.id);
    await client.query(`UPDATE tickets SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals);

    if (cambioEstado) {
      await client.query(
        `INSERT INTO historial_estados (ticket_id, estado_anterior, estado_nuevo)
         VALUES ($1, $2, $3)`,
        [req.params.id, actual.estado, estado]
      );
    }

    // Se guarda la solucion con su autor y fecha
    if (textoSolucion) {
      await client.query(
        'INSERT INTO soluciones (ticket_id, autor_id, descripcion) VALUES ($1, $2, $3)',
        [req.params.id, req.usuario.id, textoSolucion]
      );
      cambios.push(['solucion', null, 'Solución registrada']);
    }

    for (const [campo, anterior, nuevo] of cambios) {
      await client.query(
        `INSERT INTO historial_cambios (ticket_id, usuario_id, campo, valor_anterior, valor_nuevo)
         VALUES ($1, $2, $3, $4, $5)`,
        [req.params.id, req.usuario.id, campo, anterior, nuevo]
      );
    }
    if (recalcularSla) await recalcularFechaLimite(client, req.params.id);

    await client.query('COMMIT');

    const t = await pool.query(SELECT_TICKET + ' WHERE t.id = $1', [req.params.id]);
    res.json(t.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err instanceof ErrorHttp) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  } finally {
    client.release();
  }
});

module.exports = router;