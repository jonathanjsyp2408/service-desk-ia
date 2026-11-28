// Plantillas de respuesta para los analistas (el administrador las crea y edita)
const express = require('express');
const pool = require('../db');
const { verificarToken, requerirRol } = require('../middleware/auth');

const router = express.Router();
router.use(verificarToken);

function validar(body) {
  const titulo = typeof body.titulo === 'string' ? body.titulo.trim() : '';
  const contenido = typeof body.contenido === 'string' ? body.contenido.trim() : '';
  if (!titulo || !contenido) return { error: 'El título y el contenido son obligatorios' };
  if (titulo.length > 100) return { error: 'El título puede tener máximo 100 caracteres' };
  if (contenido.length > 2000) return { error: 'El contenido puede tener máximo 2000 caracteres' };
  return { titulo, contenido, activa: body.activa === undefined ? true : Boolean(body.activa) };
}

function responderError(res, err) {
  if (err.code === '23505') return res.status(409).json({ error: 'Ya existe una plantilla con ese título' });
  if (err.code === '22P02') return res.status(404).json({ error: 'Plantilla no encontrada' });
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
}

// GET /api/plantillas -> plantillas activas (analistas y administradores).
// Con ?todas=1 el administrador ve tambien las inactivas.
router.get('/', requerirRol('analista', 'administrador'), async (req, res) => {
  try {
    const todas = req.query.todas === '1' && req.usuario.rol === 'administrador';
    const { rows } = await pool.query(
      `SELECT id, titulo, contenido, activa, actualizado_en
       FROM plantillas_respuesta
       ${todas ? '' : 'WHERE activa'}
       ORDER BY titulo`
    );
    res.json(rows);
  } catch (err) {
    responderError(res, err);
  }
});

// POST /api/plantillas -> crear (solo administrador)
router.post('/', requerirRol('administrador'), async (req, res) => {
  const d = validar(req.body);
  if (d.error) return res.status(400).json({ error: d.error });
  try {
    const { rows } = await pool.query(
      `INSERT INTO plantillas_respuesta (titulo, contenido, activa)
       VALUES ($1, $2, $3)
       RETURNING id, titulo, contenido, activa, actualizado_en`,
      [d.titulo, d.contenido, d.activa]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    responderError(res, err);
  }
});

// PUT /api/plantillas/:id -> editar o activar/desactivar (solo administrador)
router.put('/:id', requerirRol('administrador'), async (req, res) => {
  const d = validar(req.body);
  if (d.error) return res.status(400).json({ error: d.error });
  try {
    const { rows } = await pool.query(
      `UPDATE plantillas_respuesta
       SET titulo = $1, contenido = $2, activa = $3, actualizado_en = LOCALTIMESTAMP
       WHERE id = $4
       RETURNING id, titulo, contenido, activa, actualizado_en`,
      [d.titulo, d.contenido, d.activa, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Plantilla no encontrada' });
    res.json(rows[0]);
  } catch (err) {
    responderError(res, err);
  }
});

module.exports = router;