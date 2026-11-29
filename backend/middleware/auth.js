const jwt = require('jsonwebtoken');
const pool = require('../db');

// Rutas que se pueden usar aunque la contrasena temporal no se haya cambiado
const RUTAS_LIBRES = ['/api/auth/me', '/api/auth/cambiar-contrasena'];

// Verifica el token, que la cuenta siga activa y con contrato vigente,
// y que el usuario ya haya cambiado su contrasena temporal
async function verificarToken(req, res, next) {
  const header = req.headers.authorization || '';
  const [tipo, token] = header.split(' ');

  if (tipo !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Token requerido' });
  }

  let datos;
  try {
    datos = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Token inválido o expirado' });
  }

  try {
    const { rows } = await pool.query(
      `SELECT u.activo, u.debe_cambiar_contrasena, r.nombre AS rol,
              (p.fecha_fin_labores IS NOT NULL AND p.fecha_fin_labores < CURRENT_DATE) AS contrato_terminado
       FROM usuarios u
       JOIN roles r ON r.id = u.rol_id
       LEFT JOIN personas p ON p.id = u.persona_id
       WHERE u.id = $1`,
      [datos.id]
    );
    const cuenta = rows[0];
    if (!cuenta || !cuenta.activo || cuenta.contrato_terminado) {
      return res.status(401).json({ error: 'Tu cuenta está bloqueada. Comunícate con el administrador.' });
    }

    // Con contrasena temporal solo se permite consultar el perfil y cambiarla
    const ruta = req.originalUrl.split('?')[0];
    if (cuenta.debe_cambiar_contrasena && !RUTAS_LIBRES.includes(ruta)) {
      return res.status(403).json({ error: 'Debes cambiar tu contraseña temporal antes de continuar' });
    }

    // Se usa el rol actual de la base de datos, no el guardado en el token
    req.usuario = { id: datos.id, rol: cuenta.rol };
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
}

// Restringe una ruta a uno o varios roles
function requerirRol(...rolesPermitidos) {
  return (req, res, next) => {
    if (!rolesPermitidos.includes(req.usuario.rol)) {
      return res.status(403).json({ error: 'No tienes permisos para esta acción' });
    }
    next();
  };
}

module.exports = { verificarToken, requerirRol };