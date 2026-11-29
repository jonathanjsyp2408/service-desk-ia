const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { verificarToken } = require('../middleware/auth');
const { enviarCorreo } = require('../correo');

const router = express.Router();

const MINUTOS_ENLACE = 30;
const MAX_SOLICITUDES_HORA = 3;

// El enlace lleva un token aleatorio; en la base de datos solo se guarda su huella (SHA-256)
const huella = (token) => crypto.createHash('sha256').update(token).digest('hex');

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

// POST /api/auth/olvide-contrasena  -> { correo }  (correo corporativo)
// Envia al correo personal un enlace que vence en 30 minutos y sirve una sola vez.
// Siempre responde lo mismo, para no revelar que correos existen.
router.post('/olvide-contrasena', async (req, res) => {
  const respuesta = {
    mensaje: 'Si el correo está registrado, te enviamos un enlace a tu correo personal. Revisa también la carpeta de spam.',
  };
  const correo = String(req.body.correo || '').trim().toLowerCase();
  if (!correo) return res.status(400).json({ error: 'Escribe tu correo corporativo' });

  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.nombre, u.activo, p.correo_personal,
              (p.fecha_fin_labores IS NOT NULL AND p.fecha_fin_labores < CURRENT_DATE) AS contrato_terminado
       FROM usuarios u
       LEFT JOIN personas p ON p.id = u.persona_id
       WHERE u.correo = $1`,
      [correo]
    );
    const u = rows[0];
    if (!u || !u.activo || u.contrato_terminado || !u.correo_personal) return res.json(respuesta);

    // Maximo 3 solicitudes por hora para el mismo usuario
    const recientes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM recuperacion_contrasena
       WHERE usuario_id = $1 AND creado_en > LOCALTIMESTAMP - INTERVAL '1 hour'`,
      [u.id]
    );
    if (recientes.rows[0].total >= MAX_SOLICITUDES_HORA) return res.json(respuesta);

    // Los enlaces anteriores sin usar dejan de servir
    await pool.query(
      'UPDATE recuperacion_contrasena SET usado_en = LOCALTIMESTAMP WHERE usuario_id = $1 AND usado_en IS NULL',
      [u.id]
    );

    const token = crypto.randomBytes(32).toString('hex');
    await pool.query(
      `INSERT INTO recuperacion_contrasena (usuario_id, token_hash, expira_en)
       VALUES ($1, $2, LOCALTIMESTAMP + make_interval(mins => $3))`,
      [u.id, huella(token), MINUTOS_ENLACE]
    );

    const enlace = `${process.env.APP_URL || 'http://localhost:5173'}/?restablecer=${token}`;
    await enviarCorreo({
      para: u.correo_personal,
      asunto: 'JoluxIA - Restablecer tu contraseña',
      texto: `Hola ${u.nombre}. Recibimos una solicitud para restablecer tu contraseña de JoluxIA. `
        + `Abre este enlace (vence en ${MINUTOS_ENLACE} minutos y sirve una sola vez): ${enlace} `
        + 'Si no lo solicitaste, ignora este mensaje.',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px">
          <h2 style="color:#2563eb">JoluxIA</h2>
          <p>Hola ${u.nombre},</p>
          <p>Recibimos una solicitud para restablecer tu contraseña.</p>
          <p>
            <a href="${enlace}" style="background:#2563eb;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">
              Restablecer contraseña
            </a>
          </p>
          <p style="color:#555;font-size:13px">
            El enlace vence en ${MINUTOS_ENLACE} minutos y sirve una sola vez.
            Si no solicitaste este cambio, ignora este mensaje: tu contraseña sigue igual.
          </p>
        </div>`,
    });
    res.json(respuesta);
  } catch (err) {
    // Se registra el error en la terminal, pero al usuario se le responde igual
    console.error('Error en olvide-contrasena:', err.message);
    res.json(respuesta);
  }
});

// POST /api/auth/restablecer-contrasena  -> { token, nueva }
router.post('/restablecer-contrasena', async (req, res) => {
  const { token, nueva } = req.body;
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).json({ error: 'El enlace no es válido. Solicita uno nuevo.' });
  }
  const problema = problemaContrasena(nueva);
  if (problema) return res.status(400).json({ error: problema });

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT id, usuario_id FROM recuperacion_contrasena
       WHERE token_hash = $1 AND usado_en IS NULL AND expira_en > LOCALTIMESTAMP
       FOR UPDATE`,
      [huella(token)]
    );
    if (!rows[0]) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'El enlace no es válido o ya venció. Solicita uno nuevo.' });
    }

    const hash = await bcrypt.hash(nueva, 10);
    await client.query(
      'UPDATE usuarios SET contrasena_hash = $1, debe_cambiar_contrasena = FALSE WHERE id = $2',
      [hash, rows[0].usuario_id]
    );
    await client.query('UPDATE recuperacion_contrasena SET usado_en = LOCALTIMESTAMP WHERE id = $1', [rows[0].id]);
    await client.query('COMMIT');
    res.json({ mensaje: 'Tu contraseña fue actualizada. Ya puedes iniciar sesión.' });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  } finally {
    if (client) client.release();
  }
});

module.exports = router;