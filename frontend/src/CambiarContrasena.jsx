import { useState } from 'react';
import { peticion } from './api';

// Formulario para cambiar la contraseña: se usa en el primer ingreso (obligatorio) y en "Mi perfil"
export default function CambiarContrasena({ obligatorio, onListo, onExpirar }) {
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function guardar(e) {
    e.preventDefault();
    setError('');
    setExito('');
    if (nueva !== confirmar) {
      setError('La confirmación no coincide con la nueva contraseña');
      return;
    }
    setGuardando(true);
    try {
      await peticion('/auth/cambiar-contrasena', {
        method: 'POST',
        body: JSON.stringify({ actual, nueva }),
      });
      setActual('');
      setNueva('');
      setConfirmar('');
      setExito('Contraseña actualizada correctamente.');
      if (onListo) onListo();
    } catch (err) {
      if (err.status === 401) return onExpirar();
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar}>
      {obligatorio && (
        <div className="aviso-ia">
          Por seguridad, debes cambiar la contraseña temporal que te asignó el administrador antes de continuar.
        </div>
      )}

      <label>{obligatorio ? 'Contraseña temporal' : 'Contraseña actual'}</label>
      <input type="password" value={actual} onChange={(e) => setActual(e.target.value)}
        autoComplete="current-password" required />

      <label>Nueva contraseña</label>
      <input type="password" value={nueva} onChange={(e) => setNueva(e.target.value)}
        autoComplete="new-password" minLength={8} required />

      <label>Confirmar nueva contraseña</label>
      <input type="password" value={confirmar} onChange={(e) => setConfirmar(e.target.value)}
        autoComplete="new-password" minLength={8} required />
      <div className="meta">Mínimo 8 caracteres, con letras y números.</div>

      {error && <div className="error">{error}</div>}
      {exito && <div className="exito">{exito}</div>}

      <div style={{ marginTop: 16 }}>
        <button type="submit" disabled={guardando}>
          {guardando ? 'Guardando...' : 'Cambiar contraseña'}
        </button>
      </div>
    </form>
  );
}