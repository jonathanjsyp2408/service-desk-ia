import { useState } from 'react';
import { peticion } from './api';

// "Olvidé mi contraseña": pide el correo corporativo y envía un enlace al correo personal
export default function OlvideContrasena({ onVolver }) {
  const [correo, setCorreo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  async function enviar(e) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      const r = await peticion('/auth/olvide-contrasena', {
        method: 'POST',
        body: JSON.stringify({ correo }),
      });
      setMensaje(r.mensaje);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <h3>Recuperar contraseña</h3>
      {mensaje ? (
        <div className="exito">{mensaje}</div>
      ) : (
        <form onSubmit={enviar}>
          <p className="meta">
            Escribe tu correo corporativo. Te enviaremos un enlace a tu correo personal registrado,
            válido por 30 minutos.
          </p>
          <label>Correo corporativo</label>
          <input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)}
            placeholder="nombre.apellido@joluxia.com" required />
          {error && <div className="error">{error}</div>}
          <div style={{ marginTop: 16 }}>
            <button type="submit" disabled={enviando}>
              {enviando ? 'Enviando...' : 'Enviar enlace'}
            </button>
          </div>
        </form>
      )}
      <p className="meta" style={{ marginTop: 16 }}>
        <button type="button" className="enlace" onClick={onVolver}>← Volver a iniciar sesión</button>
      </p>
    </>
  );
}