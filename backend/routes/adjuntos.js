// Archivos adjuntos de los tickets (capturas, documentos, audios) y evidencias de la solucion
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const pool = require('../db');
const { verificarToken } = require('../middleware/auth');

const router = express.Router();
router.use(verificarToken);

// Carpeta donde se guardan los archivos (no se sube a Git)
const CARPETA = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(CARPETA, { recursive: true });

const EXTENSIONES = ['.png', '.jpg', '.jpeg', '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.txt', '.mp3', '.m4a'];
const MAX_MB = 10;
const MAX_ARCHIVOS = 5;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esPersonal = (rol) => rol === 'analista' || rol === 'administrador';

// Cada archivo se guarda con un nombre aleatorio; el nombre original queda en la base de datos
const subir = multer({
  storage: multer.diskStorage({
    destination: CARPETA,
    filename: (req, file, cb) => {
      cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase());
    },
  }),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: MAX_ARCHIVOS },
  fileFilter: (req, file, cb) => {
    // Los nombres con tildes llegan en latin1: se convierten a UTF-8
    file.originalname = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const ext = path.extname(file.originalname).toLowerCase();
    if (!EXTENSIONES.includes(ext)) {
      return cb(new Error(`Tipo de archivo no permitido: ${file.originalname}. Usa PNG, JPG, PDF, Word, Excel, TXT, MP3 o M4A.`));
    }
    cb(null, true);
  },
});

function mensajeError(err) {
  if (err.code === 'LIMIT_FILE_SIZE') return `Cada archivo puede pesar máximo ${MAX_MB} MB`;
  if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
    return `Puedes adjuntar máximo ${MAX_ARCHIVOS} archivos a la vez`;
  }
  return err.message || 'No se pudo subir el archivo';
}

// Verifica que el ticket exista y que el usuario pueda verlo (dueño o personal)
async function cargarTicket(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Ticket no encontrado' });
    const { rows } = await pool.query('SELECT id, usuario_id, estado FROM tickets WHERE id = $1', [req.params.id]);
    const t = rows[0];
    if (!t || (!esPersonal(req.usuario.rol) && t.usuario_id !== req.usuario.id)) {
      return res.status(404).json({ error: 'Ticket no encontrado' });
    }
    req.ticket = t;
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
}

// POST /api/tickets/:id/adjuntos  -> subir hasta 5 archivos (campo "archivos").
// Si viene evidencia=true (solo personal), quedan ligados a la ultima solucion del ticket.
router.post('/:id/adjuntos', cargarTicket, (req, res) => {
  if (req.ticket.estado === 'cerrado') {
    return res.status(400).json({ error: 'El ticket está cerrado: ya no se pueden adjuntar archivos' });
  }

  subir.array('archivos', MAX_ARCHIVOS)(req, res, async (err) => {
    const archivos = req.files || [];
    const borrar = () => archivos.forEach((f) => fs.unlink(f.path, () => {}));

    if (err) {
      borrar();
      return res.status(400).json({ error: mensajeError(err) });
    }
    if (archivos.length === 0) {
      return res.status(400).json({ error: 'Selecciona al menos un archivo' });
    }

    let client;
    try {
      let solucionId = null;
      if (req.body.evidencia === 'true') {
        if (!esPersonal(req.usuario.rol)) {
          borrar();
          return res.status(403).json({ error: 'Solo el personal puede adjuntar evidencias' });
        }
        const s = await pool.query(
          'SELECT id FROM soluciones WHERE ticket_id = $1 ORDER BY creado_en DESC LIMIT 1',
          [req.ticket.id]
        );
        solucionId = s.rows[0] ? s.rows[0].id : null;
      }

      client = await pool.connect();
      await client.query('BEGIN');
      const guardados = [];
      for (const f of archivos) {
        const { rows } = await client.query(
          `INSERT INTO adjuntos (ticket_id, solucion_id, subido_por, nombre_original, nombre_archivo, tipo_mime, tamano)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, nombre_original, tipo_mime, tamano, creado_en, solucion_id`,
          [req.ticket.id, solucionId, req.usuario.id, f.originalname.slice(0, 255), f.filename, f.mimetype, f.size]
        );
        guardados.push(rows[0]);
      }
      await client.query('COMMIT');
      res.status(201).json(guardados);
    } catch (e) {
      if (client) await client.query('ROLLBACK').catch(() => {});
      borrar();
      console.error(e);
      res.status(500).json({ error: 'Error interno del servidor' });
    } finally {
      if (client) client.release();
    }
  });
});

// GET /api/tickets/:id/adjuntos  -> lista de adjuntos del ticket
router.get('/:id/adjuntos', cargarTicket, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT a.id, a.nombre_original, a.tipo_mime, a.tamano, a.creado_en, a.solucion_id,
              u.nombre AS subido_por
       FROM adjuntos a
       JOIN usuarios u ON u.id = a.subido_por
       WHERE a.ticket_id = $1
       ORDER BY a.creado_en`,
      [req.ticket.id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/tickets/adjuntos/:adjuntoId/descargar  -> descarga (solo dueño del ticket o personal)
router.get('/adjuntos/:adjuntoId/descargar', async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.adjuntoId)) return res.status(404).json({ error: 'Archivo no encontrado' });
    const { rows } = await pool.query(
      `SELECT a.nombre_original, a.nombre_archivo, t.usuario_id
       FROM adjuntos a JOIN tickets t ON t.id = a.ticket_id
       WHERE a.id = $1`,
      [req.params.adjuntoId]
    );
    const a = rows[0];
    if (!a || (!esPersonal(req.usuario.rol) && a.usuario_id !== req.usuario.id)) {
      return res.status(404).json({ error: 'Archivo no encontrado' });
    }
    const ruta = path.join(CARPETA, a.nombre_archivo);
    if (!fs.existsSync(ruta)) return res.status(404).json({ error: 'El archivo ya no está disponible' });
    res.download(ruta, a.nombre_original);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;