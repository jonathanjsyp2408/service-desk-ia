import { useState } from 'react';
import {
  peticion, subirArchivos, validarArchivos, textoTamano, ACEPTA_ADJUNTOS, MAX_ARCHIVOS, MAX_MB,
} from './api';

const CATEGORIAS = ['incidente', 'requerimiento', 'permiso', 'asesoria'];

export default function CrearTicket({ onExpirar, onCreado }) {
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [categoria, setCategoria] = useState('');
  const [archivos, setArchivos] = useState([]);
  const [paso, setPaso] = useState(''); // '' | 'creando' | 'subiendo'
  const [error, setError] = useState('');

  function elegirArchivos(e) {
    const nuevos = [...archivos, ...Array.from(e.target.files)];
    e.target.value = ''; // permite volver a elegir el mismo archivo
    const problema = validarArchivos(nuevos);
    if (problema) {
      setError(problema);
      return;
    }
    setError('');
    setArchivos(nuevos);
  }

  function quitar(indice) {
    setArchivos(archivos.filter((_, i) => i !== indice));
  }

  async function crear(e) {
    e.preventDefault();
    setError('');
    setPaso('creando');
    try {
      const cuerpo = { titulo, descripcion };
      if (categoria) cuerpo.categoria = categoria;
      const ticket = await peticion('/tickets', { method: 'POST', body: JSON.stringify(cuerpo) });

      // Los adjuntos se suben despues de crear el ticket
      if (archivos.length) {
        setPaso('subiendo');
        try {
          await subirArchivos(`/tickets/${ticket.id}/adjuntos`, archivos);
        } catch (err) {
          console.error('No se pudieron subir los adjuntos:', err.message);
        }
      }
      onCreado(ticket);
    } catch (err) {
      if (err.status === 401) return onExpirar();
      setError(err.message);
    } finally {
      setPaso('');
    }
  }

  return (
    <div className="tarjeta">
      <h2>Nuevo ticket</h2>
      <p>Describe tu solicitud con el mayor detalle posible. El Asistente IA te responderá de inmediato.</p>
      <form onSubmit={crear}>
        <label>Título</label>
        <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} required />

        <label>Descripción</label>
        <textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} required />

        <label>Categoría (opcional)</label>
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          <option value="">Sin categoría</option>
          {CATEGORIAS.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>

        <label>Adjuntos (opcional)</label>
        <input type="file" multiple accept={ACEPTA_ADJUNTOS} onChange={elegirArchivos} />
        <div className="meta">
          Capturas, documentos o audios. Máximo {MAX_ARCHIVOS} archivos de hasta {MAX_MB} MB cada uno.
        </div>
        {archivos.length > 0 && (
          <ul className="lista-archivos">
            {archivos.map((a, i) => (
              <li key={i}>
                <span>📎 {a.name} <span className="meta">({textoTamano(a.size)})</span></span>
                <button type="button" className="enlace" onClick={() => quitar(i)}>Quitar</button>
              </li>
            ))}
          </ul>
        )}

        {error && <div className="error">{error}</div>}

        <div style={{ marginTop: 16 }}>
          <button type="submit" disabled={paso !== ''}>
            {paso === 'creando' && 'Creando y analizando con IA...'}
            {paso === 'subiendo' && 'Subiendo adjuntos...'}
            {paso === '' && 'Crear ticket'}
          </button>
        </div>
      </form>
    </div>
  );
}