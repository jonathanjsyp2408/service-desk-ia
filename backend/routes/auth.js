const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { verificarToken } = require('../middleware/auth');

const router = express.Router();

// Ya no hay registro publico: los usuarios los crea el administrador (routes/usuarios.js)

// Reglas de una contrasena nueva. Devuelve un mensaje de error o null
function problemaContrasena(nueva) {
  if (typeof nueva !== 'string' || nueva.length < 8) return 'La nueva contraseña debe tener al menos 8 caracteres';
  if (nueva.length > 72) return 'La nueva contraseña es demasiado larga';
  if (!/[A-Za-z]/.test(nueva) || !/\d/.test(nueva)) return 'La nueva contraseña debe tener letras y números';
  return null;
}

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { correo, contrasena } = req.body;

    if (!correo || !contrasena) {
      return res.status(400).json({ error: 'correo y contrasena son obligatorios' });
    }

    const { rows } = await pool.query(
      `SELECT u.id, u.nombre, u.correo, u.contrasena_hash, u.activo, u.debe_cambiar_contrasena,
              r.nombre AS rol,
              (p.fecha_fin_labores IS NOT NULL AND p.fecha_fin_labores < CURRENT_DATE) AS contrato_terminado
       FROM usuarios u
       JOIN roles r ON r.id = u.rol_id
       LEFT JOIN personas p ON p.id = u.persona_id
       WHERE u.correo = $1`,
      [String(correo).trim().toLowerCase()]
    );

    const usuario = rows[0];
    const coincide = usuario && await bcrypt.compare(String(contrasena), usuario.contrasena_hash);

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
      usuario: {
        id: usuario.id,
        nombre: usuario.nombre,
        correo: usuario.correo,
        rol: usuario.rol,
        debe_cambiar_contrasena: usuario.debe_cambiar_contrasena,
      },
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
      `SELECT u.id, u.nombre, u.correo, r.nombre AS rol, u.nivel_soporte, u.debe_cambiar_contrasena,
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

// POST /api/auth/cambiar-contrasena  -> { actual, nueva }
// Sirve para el cambio obligatorio del primer ingreso y para "Mi perfil"
router.post('/cambiar-contrasena', verificarToken, async (req, res) => {
  try {
    const { actual, nueva } = req.body;
    if (typeof actual !== 'string' || !actual) {
      return res.status(400).json({ error: 'Escribe tu contraseña actual' });
    }
    const problema = problemaContrasena(nueva);
    if (problema) return res.status(400).json({ error: problema });
    if (nueva === actual) {
      return res.status(400).json({ error: 'La nueva contraseña debe ser diferente a la actual' });
    }

    const { rows } = await pool.query('SELECT contrasena_hash FROM usuarios WHERE id = $1', [req.usuario.id]);
    if (!rows[0] || !(await bcrypt.compare(actual, rows[0].contrasena_hash))) {
      return res.status(400).json({ error: 'La contraseña actual no es correcta' });
    }

    const hash = await bcrypt.hash(nueva, 10);
    await pool.query(
      'UPDATE usuarios SET contrasena_hash = $1, debe_cambiar_contrasena = FALSE WHERE id = $2',
      [hash, req.usuario.id]
    );
    res.json({ mensaje: 'Contraseña actualizada correctamente' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;
