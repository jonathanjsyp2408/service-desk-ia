const API = 'http://localhost:3000/api';

// Reglas de los adjuntos (las mismas que valida el backend)
export const ACEPTA_ADJUNTOS = '.png,.jpg,.jpeg,.pdf,.doc,.docx,.xls,.xlsx,.txt,.mp3,.m4a';
export const MAX_ARCHIVOS = 5;
export const MAX_MB = 10;

export function getToken() {
  return localStorage.getItem('token');
}

function cabeceraSesion() {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// Convierte la respuesta del backend en datos o en un error con su mensaje
async function leerRespuesta(res) {
  const datos = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(datos.error || 'Error en la petición');
    error.status = res.status;
    throw error;
  }
  return datos;
}

// Función única para hablar con el backend: agrega el token si hay sesión
export async function peticion(ruta, opciones = {}) {
  const headers = { 'Content-Type': 'application/json', ...cabeceraSesion() };
  let res;
  try {
    res = await fetch(`${API}${ruta}`, { ...opciones, headers });
  } catch {
    throw new Error('No se pudo conectar con el servidor');
  }
  return leerRespuesta(res);
}

// Revisa los archivos antes de enviarlos. Devuelve un mensaje de error o null
export function validarArchivos(archivos) {
  if (archivos.length > MAX_ARCHIVOS) return `Puedes adjuntar máximo ${MAX_ARCHIVOS} archivos a la vez`;
  const grande = archivos.find((a) => a.size > MAX_MB * 1024 * 1024);
  if (grande) return `"${grande.name}" pesa más de ${MAX_MB} MB`;
  return null;
}

// Sube archivos (FormData). "extra" agrega campos, por ejemplo { evidencia: 'true' }
export async function subirArchivos(ruta, archivos, extra = {}) {
  const datos = new FormData();
  for (const a of archivos) datos.append('archivos', a);
  for (const [clave, valor] of Object.entries(extra)) datos.append(clave, valor);
  let res;
  try {
    res = await fetch(`${API}${ruta}`, { method: 'POST', body: datos, headers: cabeceraSesion() });
  } catch {
    throw new Error('No se pudo conectar con el servidor');
  }
  return leerRespuesta(res);
}

// Descarga un archivo protegido: se pide con el token y se guarda con su nombre original
export async function descargarArchivo(ruta, nombre) {
  let res;
  try {
    res = await fetch(`${API}${ruta}`, { headers: cabeceraSesion() });
  } catch {
    throw new Error('No se pudo conectar con el servidor');
  }
  if (!res.ok) return leerRespuesta(res);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL(url);
}

// Tamaño legible: 850 KB, 2,4 MB
export function textoTamano(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('es-CO', { maximumFractionDigits: 1 })} MB`;
}