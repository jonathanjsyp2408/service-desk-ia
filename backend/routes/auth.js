const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { verificarToken } = require('../middleware/auth');

const router = express.Router();

// Ya no hay registro publico: los usuarios los crea el administrador (routes/usuarios.js)

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { correo, contrasena } = req.body;

    if (!correo || !contrasena) {
      return res.status(400).json({ error: 'correo y contrasena son obligatorios' });
    }

    const { rows } = await pool.query(
      `SELECT u.id, u.nombre, u.correo, u.contrasena_hash, u.activo, r.nombre AS rol,
              (p.fecha_fin_labores IS NOT NULL AND p.fecha_fin_labores < CURRENT_DATE) AS contrato_terminado
       FROM usuarios u
       JOIN roles r ON r.id = u.rol_id
       LEFT JOIN personas p ON p.id = u.persona_id
       WHERE u.correo = $1`,
      [correo.trim().toLowerCase()]
    );

    const usuario = rows[0];
    const coincide = usuario && await bcrypt.compare(contrasena, usuario.contrasena_hash);

    if (!coincide) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    if (!usuario.activo || usuario.contrato_terminado) {
      return res.status(403).json({
        error: 'Tu cuenta está bloqueada. Comunícate con el administrador de la plataforma.',
      });
    }

    const token = jwt.sign(
      { id: usuario.id, rol: usuario.rol },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
    );

    res.json({
      token,
      usuario: { id: usuario.id, nombre: usuario.nombre, correo: usuario.correo, rol: usuario.rol },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/auth/me  (datos de la cuenta y de contacto del usuario conectado)
router.get('/me', verificarToken, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.nombre, u.correo, r.nombre AS rol, u.nivel_soporte,
              p.correo_personal, p.celular, p.extension, p.area, p.cargo, p.ubicacion,
              p.jefe_inmediato, p.tipo_vinculacion, p.empresa_contratista,
              TO_CHAR(p.fecha_fin_labores, 'YYYY-MM-DD') AS fecha_fin_labores
       FROM usuarios u
       JOIN roles r ON r.id = u.rol_id
       LEFT JOIN personas p ON p.id = u.persona_id
       WHERE u.id = $1`,
      [req.usuario.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;