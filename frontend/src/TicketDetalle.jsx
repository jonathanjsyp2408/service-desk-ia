import { useEffect, useState } from 'react';
import {
  peticion, subirArchivos, descargarArchivo, validarArchivos, textoTamano,
  ACEPTA_ADJUNTOS, MAX_ARCHIVOS, MAX_MB,
} from './api';
import {
  formatear, formatearMinutos, codigoTicket, nombreEstado, TEXTO_SLA, NIVELES, NOMBRE_CAMPO,
  TITULO_RESPUESTA, MOTIVOS_SUSPENSION,
} from './formato';

const ESTADOS = ['abierto', 'en_progreso', 'suspendido', 'resuelto', 'cerrado'];
const ESTADOS_ACTIVOS = ['abierto', 'en_progreso'];
const ESTADOS_FINALES = ['resuelto', 'cerrado'];
const PRIORIDADES = ['baja', 'media', 'alta', 'critica'];
const CATEGORIAS = ['incidente', 'requerimiento', 'permiso', 'asesoria'];

function textoHistorial(h) {
  if (!h.estado_anterior) return `Ticket creado como ${nombreEstado(h.estado_nuevo)}`;
  return `${nombreEstado(h.estado_anterior)} → ${nombreEstado(h.estado_nuevo)}`;
}

// Texto de cada persona en la lista de asignacion: analistas con su nivel
function textoPersonal(p) {
  return p.nivel_soporte ? `${p.nombre} (N${p.nivel_soporte})` : `${p.nombre} (${p.rol})`;
}

// Lista de archivos con su boton de descarga
function ListaAdjuntos({ lista, onDescargar }) {
  return (
    <ul className="lista-archivos">
      {lista.map((a) => (
        <li key={a.id}>
          <span>
            📎 {a.nombre_original}{' '}
            <span className="meta">
              ({textoTamano(a.tamano)} · {a.subido_por} · {formatear(a.creado_en)})
            </span>
          </span>
          <button type="button" className="secundario" onClick={() => onDescargar(a)}>Descargar</button>
        </li>
      ))}
    </ul>
  );
}

export default function TicketDetalle({ id, usuario, onVolver, onExpirar }) {
  const [ticket, setTicket] = useState(null);
  const [comentarios, setComentarios] = useState([]);
  const [adjuntos, setAdjuntos] = useState([]);
  const [personal, setPersonal] = useState([]);
  const [contacto, setContacto] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');

  const [estado, setEstado] = useState('');
  const [prioridad, setPrioridad] = useState('');
  const [categoria, setCategoria] = useState('');
  const [analistaId, setAnalistaId] = useState('');
  const [nivel, setNivel] = useState('1');
  const [proveedor, setProveedor] = useState('');
  const [solucion, setSolucion] = useState('');
  const [evidencias, setEvidencias] = useState([]);
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [respondiendo, setRespondiendo] = useState(false);

  const [nuevosArchivos, setNuevosArchivos] = useState([]);
  const [subiendo, setSubiendo] = useState(false);
  const [errorAdjuntos, setErrorAdjuntos] = useState('');

  const [plantillas, setPlantillas] = useState([]);
  const [plantillaId, setPlantillaId] = useState('');
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);

  const esPersonal = usuario.rol === 'analista' || usuario.rol === 'administrador';

  function manejarError(err) {
    if (err.status === 401) return onExpirar();
    setError(err.message);
  }

  async function cargar() {
    try {
      const t = await peticion(`/tickets/${id}`);
      setTicket(t);
      setEstado(t.estado);
      setPrioridad(t.prioridad || '');
      setCategoria(t.categoria || '');
      setAnalistaId(t.analista_id || '');
      setNivel(String(t.nivel || 1));
      setProveedor(t.proveedor || '');
      setSolucion('');
      setEvidencias([]);
      setMotivo('');
      setComentarios(await peticion(`/tickets/${id}/comentarios`));
      setAdjuntos(await peticion(`/tickets/${id}/adjuntos`));
      if (esPersonal) {
        setPersonal(await peticion('/usuarios/personal'));
        setContacto(await peticion(`/usuarios/contacto-ticket/${id}`).catch(() => null));
        setPlantillas(await peticion('/plantillas').catch(() => []));
      }
      setError('');
    } catch (err) {
      manejarError(err);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, [id]);

  // El usuario indica si la respuesta de la IA le sirvio
  async function responderIA(util) {
    setError('');
    setMensaje('');
    setRespondiendo(true);
    try {
      await peticion(`/tickets/${id}/respuesta-ia`, { method: 'POST', body: JSON.stringify({ util }) });
      await cargar();
      setMensaje(util
        ? '¡Qué bien! Tu ticket quedó resuelto.'
        : 'Entendido. Un analista revisará tu caso.');
    } catch (err) {
      manejarError(err);
    } finally {
      setRespondiendo(false);
    }
  }

  // Copia la clasificacion de la IA al formulario; el analista decide si guarda
  function aplicarSugerencia() {
    if (ticket.categoria_ia) setCategoria(ticket.categoria_ia);
    if (ticket.prioridad_ia) setPrioridad(ticket.prioridad_ia);
    setError('');
    setMensaje('Clasificación de la IA aplicada al formulario. Revisa y presiona "Guardar cambios".');
  }

  // Agrega archivos a una lista (adjuntos nuevos o evidencias) validando cantidad y tamaño
  function elegir(e, lista, setLista, setProblema) {
    const nuevos = [...lista, ...Array.from(e.target.files)];
    e.target.value = '';
    const problema = validarArchivos(nuevos);
    if (problema) {
      setProblema(problema);
      return;
    }
    setProblema('');
    setLista(nuevos);
  }

  async function descargar(a) {
    try {
      await descargarArchivo(`/tickets/adjuntos/${a.id}/descargar`, a.nombre_original);
    } catch (err) {
      if (err.status === 401) return onExpirar();
      setErrorAdjuntos(err.message);
    }
  }

  async function subirNuevos() {
    setErrorAdjuntos('');
    setSubiendo(true);
    try {
      await subirArchivos(`/tickets/${id}/adjuntos`, nuevosArchivos);
      setNuevosArchivos([]);
      setAdjuntos(await peticion(`/tickets/${id}/adjuntos`));
    } catch (err) {
      if (err.status === 401) return onExpirar();
      setErrorAdjuntos(err.message);
    } finally {
      setSubiendo(false);
    }
  }

  // Se pide la solucion cuando un ticket sin resolver pasa a resuelto o cerrado
  const pideSolucion = ticket
    && ESTADOS_FINALES.includes(estado)
    && !ESTADOS_FINALES.includes(ticket.estado);

  // Se pide el motivo cuando un ticket activo pasa a suspendido
  const pideMotivo = ticket && estado === 'suspendido' && ticket.estado !== 'suspendido';

  async function guardar() {
    setError('');
    setMensaje('');
    if (pideSolucion && solucion.trim().length < 10) {
      setError('Describe la solución aplicada (mínimo 10 caracteres) antes de guardar.');
      return;
    }
    if (pideMotivo && !motivo) {
      setError('Elige el motivo de la suspensión antes de guardar.');
      return;
    }
    setGuardando(true);
    try {
      const cuerpo = { estado, nivel: Number(nivel) };
      if (prioridad) cuerpo.prioridad = prioridad;
      if (categoria) cuerpo.categoria = categoria;
      if (analistaId) cuerpo.analista_id = analistaId;
      if (nivel === '3') cuerpo.proveedor = proveedor;
      if (pideSolucion) cuerpo.solucion = solucion;
      if (pideMotivo) cuerpo.motivo_suspension = motivo;
      await peticion(`/tickets/${id}`, { method: 'PATCH', body: JSON.stringify(cuerpo) });

      // Las evidencias se suben despues de guardar la solucion y quedan ligadas a ella
      let avisoEvidencias = '';
      if (pideSolucion && evidencias.length) {
        try {
          await subirArchivos(`/tickets/${id}/adjuntos`, evidencias, { evidencia: 'true' });
        } catch (err) {
          avisoEvidencias = ` Pero las evidencias no se pudieron subir: ${err.message}`;
        }
      }
      await cargar();
      setMensaje('Cambios guardados.' + avisoEvidencias);
    } catch (err) {
      manejarError(err);
    } finally {
      setGuardando(false);
    }
  }

  // Copia una plantilla al comentario reemplazando {nombre}, {codigo} y {analista}
  function usarPlantilla(valor) {
    setPlantillaId(valor);
    const p = plantillas.find((x) => String(x.id) === valor);
    if (!p) return;
    const nombre = ((contacto && contacto.nombre) || ticket.solicitante || '').split(' ')[0];
    setTexto(p.contenido
      .replaceAll('{nombre}', nombre)
      .replaceAll('{codigo}', codigoTicket(ticket))
      .replaceAll('{analista}', usuario.nombre));
  }

  async function comentar(e) {
    e.preventDefault();
    setError('');
    setMensaje('');
    setEnviando(true);
    try {
      await peticion(`/tickets/${id}/comentarios`, {
        method: 'POST',
        body: JSON.stringify({ mensaje: texto }),
      });
      setTexto('');
      setPlantillaId('');
      setComentarios(await peticion(`/tickets/${id}/comentarios`));
    } catch (err) {
      manejarError(err);
    } finally {
      setEnviando(false);
    }
  }

  if (cargando) return <div className="tarjeta vacio">Cargando...</div>;

  if (!ticket) {
    return (
      <div className="tarjeta">
        <button className="secundario" onClick={onVolver}>← Volver a la lista</button>
        {error && <div className="error">{error}</div>}
      </div>
    );
  }

  const hayIA = ticket.categoria_ia || ticket.prioridad_ia;
  const iaCoincide = ticket.categoria_ia === ticket.categoria && ticket.prioridad_ia === ticket.prioridad;
  const cambios = ticket.cambios || [];
  const soluciones = ticket.soluciones || [];
  const adjuntosGenerales = adjuntos.filter((a) => !a.solucion_id);
  const esperandoConfirmacion =
    ticket.tipo_respuesta_ia === 'autoservicio' && ticket.respuesta_util === null && ticket.estado === 'abierto';

  // "suspendido" solo se ofrece si el ticket esta activo o ya suspendido
  const estadosPermitidos = ESTADOS.filter((s) =>
    s !== 'suspendido' || ESTADOS_ACTIVOS.includes(ticket.estado) || ticket.estado === 'suspendido'
  );

  // Primero los analistas del mismo nivel del ticket, luego el resto
  const personalOrdenado = [...personal].sort((a, b) => {
    const aCoincide = String(a.nivel_soporte) === nivel ? 0 : 1;
    const bCoincide = String(b.nivel_soporte) === nivel ? 0 : 1;
    return aCoincide - bCoincide;
  });

  return (
    <>
      <div className="barra">
        <button className="secundario" onClick={onVolver}>← Volver a la lista</button>
      </div>

      <div className="tarjeta">
        <h2>{codigoTicket(ticket)} · {ticket.titulo}</h2>
        <div>
          <span className={`etiqueta estado-${ticket.estado}`}>{nombreEstado(ticket.estado)}</span>
          {ticket.prioridad && <span className="etiqueta">prioridad {ticket.prioridad}</span>}
          {ticket.categoria
            ? <span className="etiqueta">{ticket.categoria}</span>
            : esPersonal && <span className="etiqueta sin-clasificar">sin clasificar</span>}
          {ticket.resuelto_por_ia && <span className="etiqueta ia">Resuelto por IA</span>}
          {esPersonal && <span className="etiqueta nivel">Nivel {ticket.nivel}</span>}
          {esPersonal && ticket.sla_estado && (
            <span className={`etiqueta sla-${ticket.sla_estado}`}>SLA: {TEXTO_SLA[ticket.sla_estado]}</span>
          )}
        </div>
        <p>{ticket.descripcion}</p>
        <div className="meta">
          {esPersonal && <>Solicitante: {ticket.solicitante} · </>}
          Creado: {formatear(ticket.creado_en)}
          {ticket.analista && <> · Analista: {ticket.analista}</>}
          {ticket.cerrado_en && <> · Cerrado: {formatear(ticket.cerrado_en)}</>}
        </div>
        {esPersonal && (
          <div className="meta">
            {ticket.fecha_limite
              ? <>Fecha límite (SLA): {formatear(ticket.fecha_limite)}</>
              : <>Sin fecha límite: falta asignar tipo y prioridad</>}
            {ticket.resuelto_en && <> · Resuelto: {formatear(ticket.resuelto_en)}</>}
            {ticket.nivel === 3 && ticket.proveedor && <> · Proveedor: {ticket.proveedor}</>}
            {ticket.minutos_pausados > 0 && <> · Tiempo en pausa: {formatearMinutos(ticket.minutos_pausados)}</>}
          </div>
        )}

        {ticket.estado === 'suspendido' && (
          <div className="aviso-suspendido">
            <strong>Ticket suspendido</strong> desde {formatear(ticket.suspendido_desde)}
            {ticket.motivo_suspension_texto && <> Motivo: {ticket.motivo_suspension_texto}.</>}
            <div className="meta">
              {esPersonal
                ? 'El SLA está en pausa. Al reanudar, la fecha límite se corre el tiempo que estuvo suspendido.'
                : 'Tu caso está en pausa. Si ya tienes la información solicitada, escríbela en los comentarios.'}
            </div>
          </div>
        )}

        {error && <div className="error">{error}</div>}
        {mensaje && <div className="exito">{mensaje}</div>}
      </div>

      {esPersonal && contacto && (
        <div className="tarjeta">
          <h3>Datos del solicitante</h3>
          <div className="datos-solicitante">
            <div>
              <span className="dato-titulo">Nombre</span>
              <strong>{contacto.nombre}</strong>
            </div>
            <div>
              <span className="dato-titulo">Cargo y área</span>
              {contacto.cargo} · {contacto.area}
            </div>
            <div>
              <span className="dato-titulo">Correo corporativo</span>
              <a href={`mailto:${contacto.correo}`}>{contacto.correo}</a>
            </div>
            <div>
              <span className="dato-titulo">Celular</span>
              <a href={`tel:${contacto.celular}`}>{contacto.celular}</a>
            </div>
            <div>
              <span className="dato-titulo">Extensión</span>
              {contacto.extension || '—'}
            </div>
            <div>
              <span className="dato-titulo">Correo personal</span>
              {contacto.correo_personal
                ? <a href={`mailto:${contacto.correo_personal}`}>{contacto.correo_personal}</a>
                : '—'}
            </div>
            <div>
              <span className="dato-titulo">Ubicación</span>
              {contacto.ubicacion || '—'}
            </div>
            <div>
              <span className="dato-titulo">Jefe inmediato</span>
              {contacto.jefe_inmediato || '—'}
            </div>
            <div>
              <span className="dato-titulo">Vinculación</span>
              {contacto.tipo_vinculacion === 'contratista'
                ? `Contratista (${contacto.empresa_contratista})`
                : 'Empleado'}
            </div>
          </div>
        </div>
      )}

      <div className="tarjeta">
        <h3>Adjuntos</h3>
        {adjuntosGenerales.length === 0
          ? <div className="vacio">Este ticket no tiene archivos adjuntos.</div>
          : <ListaAdjuntos lista={adjuntosGenerales} onDescargar={descargar} />}

        {ticket.estado !== 'cerrado' && (
          <div className="subir-adjuntos">
            <label>Agregar archivos</label>
            <input type="file" multiple accept={ACEPTA_ADJUNTOS}
              onChange={(e) => elegir(e, nuevosArchivos, setNuevosArchivos, setErrorAdjuntos)} />
            <div className="meta">Máximo {MAX_ARCHIVOS} archivos de hasta {MAX_MB} MB cada uno.</div>
            {nuevosArchivos.length > 0 && (
              <>
                <ul className="lista-archivos">
                  {nuevosArchivos.map((a, i) => (
                    <li key={i}>
                      <span>📎 {a.name} <span className="meta">({textoTamano(a.size)})</span></span>
                      <button type="button" className="enlace"
                        onClick={() => setNuevosArchivos(nuevosArchivos.filter((_, j) => j !== i))}>
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
                <button type="button" onClick={subirNuevos} disabled={subiendo}>
                  {subiendo ? 'Subiendo...' : 'Subir archivos'}
                </button>
              </>
            )}
          </div>
        )}
        {errorAdjuntos && <div className="error">{errorAdjuntos}</div>}
      </div>

      {ticket.respuesta_ia && (
        <div className="tarjeta respuesta-ia">
          <h3>Respuesta del Asistente IA</h3>
          <div className="meta">
            {TITULO_RESPUESTA[ticket.tipo_respuesta_ia] || 'Respuesta'}
            {ticket.articulo_ia_codigo && <> · Basada en {ticket.articulo_ia_codigo}: {ticket.articulo_ia_titulo}</>}
          </div>
          <p className="texto-ia">{ticket.respuesta_ia}</p>

          {!esPersonal && esperandoConfirmacion && (
            <div className="botones-ia">
              <span>¿Esta respuesta resolvió tu problema?</span>
              <button onClick={() => responderIA(true)} disabled={respondiendo}>Sí, me sirvió</button>
              <button className="secundario" onClick={() => responderIA(false)} disabled={respondiendo}>
                No, necesito ayuda
              </button>
            </div>
          )}

          {esPersonal && esperandoConfirmacion && (
            <div className="meta">Esperando que el usuario confirme si la respuesta le sirvió.</div>
          )}
          {ticket.respuesta_util === true && (
            <div className="exito">Resuelto por la IA: el usuario confirmó que la respuesta le sirvió.</div>
          )}
          {ticket.respuesta_util === false && (
            <div className="aviso-ia">El usuario indicó que la respuesta no le sirvió. El caso pasa a un analista.</div>
          )}
        </div>
      )}

      {soluciones.length > 0 && (
        <div className="tarjeta solucion">
          <h3>Solución del caso</h3>
          {soluciones.map((s) => {
            const evidenciasSolucion = adjuntos.filter((a) => a.solucion_id === s.id);
            return (
              <div key={s.id} className="solucion-item">
                <div className="meta">
                  <strong>{s.autor}</strong> · {formatear(s.creado_en)}
                </div>
                <p className="texto-ia">{s.descripcion}</p>
                {evidenciasSolucion.length > 0 && (
                  <>
                    <div className="dato-titulo">Evidencias</div>
                    <ListaAdjuntos lista={evidenciasSolucion} onDescargar={descargar} />
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {esPersonal && (
        <div className="tarjeta">
          <h3>Gestionar ticket</h3>

          {hayIA ? (
            <div className="sugerencia-ia">
              <div>
                <strong>Clasificación de la IA:</strong>{' '}
                {ticket.categoria_ia && <>tipo <span className="etiqueta">{ticket.categoria_ia}</span></>}{' '}
                {ticket.prioridad_ia && <>prioridad <span className="etiqueta">{ticket.prioridad_ia}</span></>}
                <div className="meta">
                  {iaCoincide
                    ? 'La clasificación actual coincide con la de la IA.'
                    : 'La clasificación actual fue modificada por un analista.'}
                </div>
              </div>
              {!iaCoincide && (
                <button type="button" className="secundario" onClick={aplicarSugerencia}>
                  Volver a la clasificación de la IA
                </button>
              )}
            </div>
          ) : (
            <div className="sugerencia-ia sin-sugerencia">
              Este ticket no fue clasificado por la IA. Clasifícalo manualmente.
            </div>
          )}

          <div className="fila">
            <div>
              <label>Estado</label>
              <select value={estado} onChange={(e) => setEstado(e.target.value)}>
                {estadosPermitidos.map((s) => (
                  <option key={s} value={s}>{nombreEstado(s)}</option>
                ))}
              </select>
            </div>
            <div>
              <label>Tipo</label>
              <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                <option value="">Sin clasificar</option>
                {CATEGORIAS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label>Prioridad</label>
              <select value={prioridad} onChange={(e) => setPrioridad(e.target.value)}>
                <option value="">Sin prioridad</option>
                {PRIORIDADES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label>Analista</label>
              <select value={analistaId} onChange={(e) => setAnalistaId(e.target.value)}>
                <option value="">Sin asignar</option>
                {personalOrdenado.map((p) => (
                  <option key={p.id} value={p.id}>{textoPersonal(p)}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="fila">
            <div>
              <label>Nivel de soporte</label>
              <select value={nivel} onChange={(e) => setNivel(e.target.value)}>
                {NIVELES.map((n) => (
                  <option key={n.valor} value={n.valor}>{n.texto}</option>
                ))}
              </select>
            </div>
            {nivel === '3' && (
              <div>
                <label>Proveedor externo</label>
                <input
                  value={proveedor}
                  onChange={(e) => setProveedor(e.target.value)}
                  maxLength={150}
                  placeholder="Nombre del proveedor"
                />
              </div>
            )}
          </div>

          {pideMotivo && (
            <div className="caja-suspension">
              <label>Motivo de la suspensión *</label>
              <select value={motivo} onChange={(e) => setMotivo(e.target.value)}>
                <option value="">Selecciona el motivo...</option>
                {MOTIVOS_SUSPENSION.map((m) => (
                  <option key={m.valor} value={m.valor}>{m.texto}</option>
                ))}
              </select>
              <div className="meta">Mientras esté suspendido, el SLA queda en pausa.</div>
            </div>
          )}

          {pideSolucion && (
            <div className="caja-solucion">
              <label>Registro de solución *</label>
              <textarea
                value={solucion}
                onChange={(e) => setSolucion(e.target.value)}
                maxLength={4000}
                placeholder="Describe qué se hizo para resolver el caso: diagnóstico, pasos aplicados, llamadas o reuniones realizadas y resultado."
              />
              <div className="meta">El usuario verá esta solución en su ticket.</div>

              <label>Evidencias (opcional)</label>
              <input type="file" multiple accept={ACEPTA_ADJUNTOS}
                onChange={(e) => elegir(e, evidencias, setEvidencias, setError)} />
              <div className="meta">Capturas, audios de llamadas o actas de reunión.</div>
              {evidencias.length > 0 && (
                <ul className="lista-archivos">
                  {evidencias.map((a, i) => (
                    <li key={i}>
                      <span>📎 {a.name} <span className="meta">({textoTamano(a.size)})</span></span>
                      <button type="button" className="enlace"
                        onClick={() => setEvidencias(evidencias.filter((_, j) => j !== i))}>
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div style={{ marginTop: 16 }}>
            <button onClick={guardar} disabled={guardando}>
              {guardando ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </div>
        </div>
      )}

      <div className="tarjeta">
        <h3>Historial de estados</h3>
        {ticket.historial.map((h, i) => (
          <div className="meta" key={i}>
            {formatear(h.cambiado_en)} · {textoHistorial(h)}
          </div>
        ))}

        {esPersonal && (
          <>
            <h3 style={{ marginTop: 20 }}>Historial de cambios</h3>
            {cambios.length === 0 && <div className="vacio">Sin cambios de clasificación, nivel o asignación.</div>}
            {cambios.map((c, i) => (
              <div className="meta cambio" key={i}>
                {formatear(c.cambiado_en)} · {c.usuario}: {NOMBRE_CAMPO[c.campo] || c.campo}{' '}
                {c.valor_anterior || '—'} → {c.valor_nuevo || '—'}
              </div>
            ))}
          </>
        )}
      </div>

      <div className="tarjeta">
        <h3>Comentarios</h3>
        {comentarios.length === 0 && <div className="vacio">Aún no hay comentarios.</div>}
        {comentarios.map((c) => (
          <div className="comentario" key={c.id}>
            <div className="meta">
              <strong>{c.autor}</strong> <span className="etiqueta">{c.rol}</span> · {formatear(c.creado_en)}
            </div>
            <p>{c.mensaje}</p>
          </div>
        ))}

        <form onSubmit={comentar}>
          {esPersonal && plantillas.length > 0 && (
            <div className="caja-plantilla">
              <label>Usar una plantilla de respuesta</label>
              <select value={plantillaId} onChange={(e) => usarPlantilla(e.target.value)}>
                <option value="">Escribir sin plantilla</option>
                {plantillas.map((p) => (
                  <option key={p.id} value={p.id}>{p.titulo}</option>
                ))}
              </select>
              <div className="meta">El texto se copia abajo con los datos del ticket. Puedes ajustarlo antes de enviar.</div>
            </div>
          )}
          <label>Escribir un comentario</label>
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={2000} required />
          <div style={{ marginTop: 12 }}>
            <button type="submit" disabled={enviando}>
              {enviando ? 'Enviando...' : 'Comentar'}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}