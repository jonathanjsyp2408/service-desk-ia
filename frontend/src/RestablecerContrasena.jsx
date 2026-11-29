import { useState } from 'react';
import { peticion } from './api';

// Pantalla a la que llega el usuario desde el enlace del correo (?restablecer=TOKEN)
export default function RestablecerContrasena({ token, onListo }) {
  const [nueva, setNueva] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  async function guardar(e) {
    e.preventDefault();
    setError('');
    if (nueva !== confirmar) {
      setError('La confirmación no coincide con la nueva contraseña');
      return;
    }
    setGuardando(true);
    try {
      const r = await peticion('/auth/restablecer-contrasena', {
        method: 'POST',
        body: JSON.stringify({ token, nueva }),
      });
      setMensaje(r.mensaje);
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="contenedor" style={{ maxWidth: 420 }}>
      <div className="tarjeta">
        <div className="login-marca">
          <img src="/logo.svg" alt="" className="login-logo" />
          <div className="login-nombre">
            Jolux<span className="marca-ia">IA</span>
          </div>
        </div>
        <h3>Nueva contraseña</h3>

        {mensaje ? (
          <>
            <div className="exito">{mensaje}</div>
            <div style={{ marginTop: 16 }}>
              <button onClick={onListo}>Ir a iniciar sesión</button>
            </div>
          </>
        ) : (
          <form onSubmit={guardar}>
            <label>Nueva contraseña</label>
            <input type="password" value={nueva} onChange={(e) => setNueva(e.target.value)}
              autoComplete="new-password" minLength={8} required />
            <label>Confirmar nueva contraseña</label>
            <input type="password" value={confirmar} onChange={(e) => setConfirmar(e.target.value)}
              autoComplete="new-password" minLength={8} required />
            <div className="meta">Mínimo 8 caracteres, con letras y números.</div>
            {error && <div className="error">{error}</div>}
            <div style={{ marginTop: 16, display: 'flex', gap: 8 }}>
              <button type="submit" disabled={guardando}>
                {guardando ? 'Guardando...' : 'Guardar contraseña'}
              </button>
              <button type="button" className="secundario" onClick={onListo}>Cancelar</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}