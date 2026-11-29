import { useEffect, useState } from 'react';
import { peticion } from './api';
import CambiarContrasena from './CambiarContrasena';

const NOMBRE_ROL = { usuario: 'Usuario', analista: 'Analista', administrador: 'Administrador' };

function Dato({ titulo, valor }) {
  return (
    <div>
      <span className="dato-titulo">{titulo}</span>
      {valor || '—'}
    </div>
  );
}

export default function MiPerfil({ onExpirar }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    peticion('/auth/me')
      .then(setDatos)
      .catch((err) => {
        if (err.status === 401) onExpirar();
        else setError(err.message);
      });
  }, []);

  if (!datos) {
    return (
      <div className="tarjeta">
        {error ? <div className="error">{error}</div> : <div className="vacio">Cargando tu perfil...</div>}
      </div>
    );
  }

  const rol = NOMBRE_ROL[datos.rol] + (datos.nivel_soporte ? ` · Nivel ${datos.nivel_soporte}` : '');
  const vinculacion = datos.tipo_vinculacion === 'contratista'
    ? `Contratista (${datos.empresa_contratista})`
    : 'Empleado';

  return (
    <>
      <div className="tarjeta">
        <h2>Mi perfil</h2>
        <div className="datos-solicitante">
          <Dato titulo="Nombre" valor={<strong>{datos.nombre}</strong>} />
          <Dato titulo="Correo corporativo" valor={datos.correo} />
          <Dato titulo="Rol" valor={rol} />
          <Dato titulo="Celular" valor={datos.celular} />
          <Dato titulo="Extensión" valor={datos.extension} />
          <Dato titulo="Correo personal" valor={datos.correo_personal} />
          <Dato titulo="Área" valor={datos.area} />
          <Dato titulo="Cargo" valor={datos.cargo} />
          <Dato titulo="Ubicación" valor={datos.ubicacion} />
          <Dato titulo="Jefe inmediato" valor={datos.jefe_inmediato} />
          <Dato titulo="Vinculación" valor={vinculacion} />
          {datos.fecha_fin_labores && <Dato titulo="Fecha fin de labores" valor={datos.fecha_fin_labores} />}
        </div>
        <p className="meta" style={{ marginTop: 16 }}>
          Si algún dato no es correcto, solicita la corrección al administrador de la plataforma.
        </p>
      </div>

      <div className="tarjeta">
        <h3>Cambiar contraseña</h3>
        <CambiarContrasena onExpirar={onExpirar} />
      </div>
    </>
  );
}
