// Funciones de formato compartidas por las pantallas de tickets

export function formatear(fecha) {
  return fecha ? new Date(fecha).toLocaleString('es-CO') : '';
}

// Codigo por tipo (INC-0007, REQ-0001...). Si no esta clasificado, numero interno SD.
export function codigoTicket(t) {
  return t.codigo || 'SD-' + String(t.numero).padStart(4, '0');
}

export function nombreEstado(estado) {
  return estado.replace('_', ' ');
}

// Convierte minutos en texto corto: "45 min", "3 h 20 min", "2 d 5 h"
export function formatearMinutos(minutos) {
  const m = Number(minutos) || 0;
  if (m < 60) return `${m} min`;
  const horas = Math.floor(m / 60);
  if (horas < 24) return `${horas} h${m % 60 ? ` ${m % 60} min` : ''}`;
  const dias = Math.floor(horas / 24);
  return `${dias} d${horas % 24 ? ` ${horas % 24} h` : ''}`;
}

export const TEXTO_SLA = {
  en_tiempo: 'En tiempo',
  por_vencer: 'Por vencer',
  vencido: 'Vencido',
  cumplido: 'Cumplido',
  incumplido: 'Incumplido',
  pausado: 'Pausado',
};

export const MOTIVOS_SUSPENSION = [
  { valor: 'usuario_no_responde', texto: 'El usuario no responde' },
  { valor: 'usuario_no_disponible', texto: 'El usuario terminó turno o no está disponible' },
  { valor: 'espera_proveedor', texto: 'En espera de proveedor' },
  { valor: 'espera_aprobacion', texto: 'En espera de aprobación' },
];

export const NIVELES = [
  { valor: '1', texto: 'Nivel 1 · Service Desk' },
  { valor: '2', texto: 'Nivel 2 · Soporte en sitio o especializado' },
  { valor: '3', texto: 'Nivel 3 · Proveedor externo' },
];

export const NOMBRE_CAMPO = {
  categoria: 'Tipo',
  codigo: 'Código',
  prioridad: 'Prioridad',
  nivel: 'Nivel',
  proveedor: 'Proveedor',
  analista: 'Analista',
  respuesta_ia: 'Respuesta de la IA',
  solucion: 'Solución',
  suspension: 'Suspensión',
};

export const TITULO_RESPUESTA = {
  autoservicio: 'Pasos para resolverlo',
  informativa: 'Información sobre la solicitud',
  escalamiento: 'Caso escalado de inmediato',
};