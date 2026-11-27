const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { verificarToken, requerirRol } = require('../middleware/auth');

const router = express.Router();
router.use(verificarToken);

const DOMINIO = '@' + (process.env.DOMINIO_CORPORATIVO || 'joluxia.com');
const ROLES = ['usuario', 'analista', 'administrador'];
const VINCULACIONES = ['empleado', 'contratista'];
const FORMATO_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SELECT_USUARIO = `
  SELECT u.id, u.nombre, u.correo, r.nombre AS rol, u.nivel_soporte, u.activo,
         u.debe_cambiar_contrasena, u.creado_en,
         p.nombres, p.apellidos, p.correo_personal, p.celular, p.extension,
         p.area, p.cargo, p.ubicacion, p.jefe_inmediato, p.tipo_vinculacion,
         p.empresa_contratista,
         TO_CHAR(p.fecha_fin_labores, 'YYYY-MM-DD') AS fecha_fin_labores,
         (p.fecha_fin_labores IS NOT NULL AND p.fecha_fin_labores < CURRENT_DATE) AS contrato_terminado
  FROM usuarios u
  JOIN roles r ON r.id = u.rol_id
  JOIN personas p ON p.id = u.persona_id`;

// Devuelve el texto sin espacios sobrantes, o null si viene vacio
function texto(valor) {
  return typeof valor === 'string' && valor.trim() ? valor.trim() : null;
}

// Revisa los datos del formulario de usuario. Devuelve { error } o { datos }
function validar(body) {
  const d = {
    nombres: texto(body.nombres),
    apellidos: texto(body.apellidos),
    correo: (texto(body.correo) || '').toLowerCase(),
    correo_personal: texto(body.correo_personal) ? texto(body.correo_personal).toLowerCase() : null,
    celular: texto(body.celular),
    extension: texto(body.extension),
    area: texto(body.area),
    cargo: texto(body.cargo),
    ubicacion: texto(body.ubicacion),
    jefe_inmediato: texto(body.jefe_inmediato),
    tipo_vinculacion: texto(body.tipo_vinculacion) || 'empleado',
    empresa_contratista: texto(body.empresa_contratista),
    fecha_fin_labores: texto(body.fecha_fin_labores),
    rol: texto(body.rol),
    nivel_soporte: body.nivel_soporte ? Number(body.nivel_soporte) : null,
    activo: body.activo === undefined ? true : Boolean(body.activo),
  };

  if (!d.nombres || !d.apellidos || !d.correo || !d.celular || !d.area || !d.cargo || !d.rol) {
    return { error: 'Nombres, apellidos, correo, celular, área, cargo y rol son obligatorios' };
  }
  if (!FORMATO_CORREO.test(d.correo) || !d.correo.endsWith(DOMINIO)) {
    return { error: `El correo debe ser corporativo (${DOMINIO})` };
  }
  if (d.correo_personal && !FORMATO_CORREO.test(d.correo_personal)) {
    return { error: 'El correo personal no es válido' };
  }
  if (d.correo_personal && d.correo_personal.endsWith(DOMINIO)) {
    return { error: 'El correo personal no puede ser el corporativo' };
  }
  if (!/^\d{7,15}$/.test(d.celular)) {
    return { error: 'El celular debe tener solo números (entre 7 y 15 dígitos)' };
  }
  if (!ROLES.includes(d.rol)) {
    return { error: `Rol inválido. Usa: ${ROLES.join(', ')}` };
  }
  if (!VINCULACIONES.includes(d.tipo_vinculacion)) {
    return { error: 'El tipo de vinculación debe ser empleado o contratista' };
  }
  if (d.tipo_vinculacion === 'contratista' && !d.empresa_contratista) {
    return { error: 'Para un contratista indica la empresa contratista' };
  }
  if (d.tipo_vinculacion === 'empleado') d.empresa_contratista = null;
  if (d.fecha_fin_labores && !/^\d{4}-\d{2}-\d{2}$/.test(d.fecha_fin_labores)) {
    return { error: 'La fecha fin de labores no es válida' };
  }
  if (d.rol === 'analista') {
    if (![1, 2, 3].includes(d.nivel_soporte)) {
      return { error: 'Indica el nivel de soporte del analista (1, 2 o 3)' };
    }
  } else {
    d.nivel_soporte = null;
  }
  return { datos: d };
}

function datosPersona(d) {
  return [
    d.nombres, d.apellidos, d.correo_personal, d.celular, d.extension, d.area, d.cargo,
    d.ubicacion, d.jefe_inmediato, d.tipo_vinculacion, d.empresa_contratista, d.fecha_fin_labores,
  ];
}

function responderError(res, err) {
  if (err.code === '23505') return res.status(409).json({ error: 'Ese correo corporativo ya está registrado' });
  if (err.code === '22P02') return res.status(404).json({ error: 'Usuario no encontrado' });
  if (['23514', '22007', '22008'].includes(err.code)) {
    return res.status(400).json({ error: 'Hay datos con formato inválido' });
  }
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
}

// GET /api/usuarios/personal -> analistas y administradores activos (para asignar tickets)
router.get('/personal', requerirRol('analista', 'administrador'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.nombre, r.nombre AS rol, u.nivel_soporte
       FROM usuarios u
       JOIN roles r ON r.id = u.rol_id
       LEFT JOIN personas p ON p.id = u.persona_id
       WHERE r.nombre IN ('analista', 'administrador')
         AND u.activo
         AND (p.fecha_fin_labores IS NULL OR p.fecha_fin_labores >= CURRENT_DATE)
       ORDER BY u.nivel_soporte NULLS LAST, u.nombre`
    );
    res.json(rows);
  } catch (err) {
    responderError(res, err);
  }
});

// GET /api/usuarios -> lista completa (solo administrador)
router.get('/', requerirRol('administrador'), async (req, res) => {
  try {
    const { rows } = await pool.query(`${SELECT_USUARIO} ORDER BY r.nombre, u.nombre`);
    res.json(rows);
  } catch (err) {
    responderError(res, err);
  }
});

// GET /api/usuarios/:id/contacto -> datos del solicitante (analistas y administradores)
router.get('/:id/contacto', requerirRol('analista', 'administrador'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT u.nombre, u.correo, p.correo_personal, p.celular, p.extension, p.area, p.cargo,
              p.ubicacion, p.jefe_inmediato, p.tipo_vinculacion, p.empresa_contratista
       FROM usuarios u
       JOIN personas p ON p.id = u.persona_id
       WHERE u.id = $1`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(rows[0]);
  } catch (err) {
    responderError(res, err);
  }
});

// POST /api/usuarios -> crear persona y cuenta (solo administrador)
router.post('/', requerirRol('administrador'), async (req, res) => {
  const { error, datos: d } = validar(req.body);
  if (error) return res.status(400).json({ error });

  const contrasena = typeof req.body.contrasena === 'string' ? req.body.contrasena : '';
  if (contrasena.length < 8) {
    return res.status(400).json({ error: 'La contraseña temporal debe tener al menos 8 caracteres' });
  }

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');

    const persona = await client.query(
      `INSERT INTO personas (nombres, apellidos, correo_personal, celular, extension, area, cargo,
                             ubicacion, jefe_inmediato, tipo_vinculacion, empresa_contratista, fecha_fin_labores)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id`,
      datosPersona(d)
    );

    const hash = await bcrypt.hash(contrasena, 10);
    const nuevo = await client.query(
      `INSERT INTO usuarios (nombre, correo, contrasena_hash, rol_id, persona_id, nivel_soporte, activo, debe_cambiar_contrasena)
       VALUES ($1, $2, $3, (SELECT id FROM roles WHERE nombre = $4), $5, $6, $7, TRUE)
       RETURNING id`,
      [`${d.nombres} ${d.apellidos}`, d.correo, hash, d.rol, persona.rows[0].id, d.nivel_soporte, d.activo]
    );

    await client.query('COMMIT');

    const { rows } = await pool.query(`${SELECT_USUARIO} WHERE u.id = $1`, [nuevo.rows[0].id]);
    res.status(201).json(rows[0]);
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    responderError(res, err);
  } finally {
    if (client) client.release();
  }
});

// PUT /api/usuarios/:id -> editar datos, rol, nivel, estado y opcionalmente la contrasena (solo administrador)
router.put('/:id', requerirRol('administrador'), async (req, res) => {
  const { error, datos: d } = validar(req.body);
  if (error) return res.status(400).json({ error });

  if (req.params.id === req.usuario.id && (d.rol !== 'administrador' || !d.activo)) {
    return res.status(400).json({ error: 'No puedes quitarte el rol de administrador ni desactivar tu propia cuenta' });
  }

  const contrasena = typeof req.body.contrasena === 'string' ? req.body.contrasena : '';
  if (contrasena && contrasena.length < 8) {
    return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 8 caracteres' });
  }

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');

    const actual = await client.query(
      'SELECT persona_id FROM usuarios WHERE id = $1 FOR UPDATE',
      [req.params.id]
    );
    if (!actual.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    await client.query(
      `UPDATE personas SET nombres = $1, apellidos = $2, correo_personal = $3, celular = $4, extension = $5,
              area = $6, cargo = $7, ubicacion = $8, jefe_inmediato = $9, tipo_vinculacion = $10,
              empresa_contratista = $11, fecha_fin_labores = $12
       WHERE id = $13`,
      [...datosPersona(d), actual.rows[0].persona_id]
    );

    await client.query(
      `UPDATE usuarios SET nombre = $1, correo = $2, rol_id = (SELECT id FROM roles WHERE nombre = $3),
              nivel_soporte = $4, activo = $5
       WHERE id = $6`,
      [`${d.nombres} ${d.apellidos}`, d.correo, d.rol, d.nivel_soporte, d.activo, req.params.id]
    );

    // Si el administrador escribe una contrasena nueva, queda como temporal
    if (contrasena) {
      const hash = await bcrypt.hash(contrasena, 10);
      await client.query(
        'UPDATE usuarios SET contrasena_hash = $1, debe_cambiar_contrasena = TRUE WHERE id = $2',
        [hash, req.params.id]
      );
    }

    await client.query('COMMIT');

    const { rows } = await pool.query(`${SELECT_USUARIO} WHERE u.id = $1`, [req.params.id]);
    res.json(rows[0]);
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    responderError(res, err);
  } finally {
    if (client) client.release();
  }
});

// GET /api/usuarios/contacto-ticket/:ticketId -> datos de contacto de quien creo el ticket
router.get('/contacto-ticket/:ticketId', requerirRol('analista', 'administrador'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT u.nombre, u.correo, p.correo_personal, p.celular, p.extension, p.area, p.cargo,
              p.ubicacion, p.jefe_inmediato, p.tipo_vinculacion, p.empresa_contratista
       FROM tickets t
       JOIN usuarios u ON u.id = t.usuario_id
       JOIN personas p ON p.id = u.persona_id
       WHERE t.id = $1`,
      [req.params.ticketId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Ticket no encontrado' });
    res.json(rows[0]);
  } catch (err) {
    responderError(res, err);
  }
});

module.exports = router;