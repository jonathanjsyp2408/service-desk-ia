import { useEffect, useState } from 'react';
import { peticion } from './api';
import { formatear } from './formato';

const VACIA = { titulo: '', contenido: '', activa: true };

export default function Plantillas({ onExpirar }) {
  const [lista, setLista] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [editando, setEditando] = useState(null); // null = lista, 'nueva' = crear, id = editar
  const [form, setForm] = useState(VACIA);
  const [guardando, setGuardando] = useState(false);
  const [errorForm, setErrorForm] = useState('');

  function manejarError(err, mostrar) {
    if (err.status === 401) onExpirar();
    else mostrar(err.message);
  }

  async function cargar() {
    setCargando(true);
    setError('');
    try {
      setLista(await peticion('/plantillas?todas=1'));
    } catch (err) {
      manejarError(err, setError);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => { cargar(); }, []);

  function abrir(p) {
    setForm(p ? { titulo: p.titulo, contenido: p.contenido, activa: p.activa } : VACIA);
    setErrorForm('');
    setAviso('');
    setEditando(p ? p.id : 'nueva');
  }

  async function guardar(e) {
    e.preventDefault();
    setErrorForm('');
    setGuardando(true);
    const esNueva = editando === 'nueva';
    try {
      const r = await peticion(esNueva ? '/plantillas' : `/plantillas/${editando}`, {
        method: esNueva ? 'POST' : 'PUT',
        body: JSON.stringify(form),
      });
      setAviso(`Plantilla "${r.titulo}" ${esNueva ? 'creada' : 'actualizada'} correctamente.`);
      setEditando(null);
      cargar();
    } catch (err) {
      manejarError(err, setErrorForm);
    } finally {
      setGuardando(false);
    }
  }

  // ---------- Formulario ----------
  if (editando) {
    return (
      <div className="tarjeta">
        <h2>{editando === 'nueva' ? 'Nueva plantilla' : 'Editar plantilla'}</h2>
        <form onSubmit={guardar}>
          <label>Título *</label>
          <input value={form.titulo} maxLength={100} required
            onChange={(e) => setForm({ ...form, titulo: e.target.value })} />

          <label>Contenido *</label>
          <textarea className="texto-plantilla" value={form.contenido} maxLength={2000} required
            onChange={(e) => setForm({ ...form, contenido: e.target.value })} />
          <div className="meta">
            Puedes usar {'{nombre}'} (nombre del usuario), {'{codigo}'} (código del ticket)
            y {'{analista}'} (nombre de quien responde). Se reemplazan solos al usar la plantilla.
          </div>

          <label className="check">
            <input type="checkbox" checked={form.activa}
              onChange={(e) => setForm({ ...form, activa: e.target.checked })} />
            Plantilla activa (visible para los analistas)
          </label>

          {errorForm && <div className="error">{errorForm}</div>}

          <div style={{ marginTop: 16, display: 'flex', gap: 8 }}>
            <button type="submit" disabled={guardando}>
              {guardando ? 'Guardando...' : 'Guardar'}
            </button>
            <button type="button" className="secundario" onClick={() => setEditando(null)}>Cancelar</button>
          </div>
        </form>
      </div>
    );
  }

  // ---------- Lista ----------
  return (
    <div className="tarjeta">
      <div className="dash-encabezado">
        <h2>Plantillas de respuesta</h2>
        <button onClick={() => abrir(null)}>+ Nueva plantilla</button>
      </div>
      <p className="meta">
        Los analistas las usan en los comentarios del ticket para responder más rápido y con el mismo estilo.
      </p>

      {aviso && <div className="exito">{aviso}</div>}
      {error && <div className="error">{error}</div>}
      {cargando && <p className="meta">Cargando plantillas...</p>}

      {!cargando && lista.map((p) => (
        <div key={p.id} className="fila-usuario">
          <div>
            <strong>{p.titulo}</strong>{' '}
            <span className={'etiqueta ' + (p.activa ? 'cuenta-activa' : 'cuenta-bloqueada')}>
              {p.activa ? 'Activa' : 'Inactiva'}
            </span>
            <p className="texto-ia meta">{p.contenido}</p>
            <div className="meta">Actualizada: {formatear(p.actualizado_en)}</div>
          </div>
          <button className="secundario" onClick={() => abrir(p)}>Editar</button>
        </div>
      ))}

      {!cargando && lista.length === 0 && <p className="meta">No hay plantillas.</p>}
    </div>
  );
}