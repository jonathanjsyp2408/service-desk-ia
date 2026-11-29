import { useState } from 'react';
import Login from './Login';
import Tickets from './Tickets';
import TicketDetalle from './TicketDetalle';
import CrearTicket from './CrearTicket';
import Dashboard from './Dashboard';
import Usuarios from './Usuarios';
import Plantillas from './Plantillas';
import MiPerfil from './MiPerfil';
import CambiarContrasena from './CambiarContrasena';
import RestablecerContrasena from './RestablecerContrasena';
import './App.css';

// Opciones del menu lateral segun el rol
const MENU = {
  usuario: [
    { id: 'tickets', texto: 'Mis tickets' },
    { id: 'crear', texto: 'Crear ticket' },
    { id: 'perfil', texto: 'Mi perfil' },
  ],
  analista: [
    { id: 'inicio', texto: 'Inicio' },
    { id: 'tickets', texto: 'Tickets' },
    { id: 'perfil', texto: 'Mi perfil' },
  ],
  administrador: [
    { id: 'inicio', texto: 'Inicio' },
    { id: 'tickets', texto: 'Tickets' },
    { id: 'usuarios', texto: 'Usuarios' },
    { id: 'plantillas', texto: 'Plantillas' },
    { id: 'perfil', texto: 'Mi perfil' },
  ],
};

function leerUsuario() {
  try {
    return JSON.parse(localStorage.getItem('usuario'));
  } catch {
    return null;
  }
}

// El personal entra al dashboard; el usuario, a sus tickets
function vistaInicial(u) {
  return u && u.rol !== 'usuario' ? 'inicio' : 'tickets';
}

export default function App() {
  const [usuario, setUsuario] = useState(leerUsuario);
  const [vista, setVista] = useState(() => vistaInicial(leerUsuario()));
  const [ticketId, setTicketId] = useState(null);
  const [aviso, setAviso] = useState('');
  // Token del enlace de recuperacion que llega por correo (?restablecer=...)
  const [tokenRecuperacion, setTokenRecuperacion] = useState(
    () => new URLSearchParams(window.location.search).get('restablecer')
  );

  function cerrarSesion() {
    localStorage.removeItem('token');
    localStorage.removeItem('usuario');
    setTicketId(null);
    setVista('tickets');
    setAviso('');
    setUsuario(null);
  }

  function iniciarSesion(u) {
    setUsuario(u);
    setVista(vistaInicial(u));
  }

  function ir(destino) {
    setVista(destino);
    setTicketId(null);
    setAviso('');
  }

  if (tokenRecuperacion) {
    return (
      <RestablecerContrasena
        token={tokenRecuperacion}
        onListo={() => {
          // Se quita el token de la direccion y se vuelve al inicio de sesion
          window.history.replaceState(null, '', window.location.pathname);
          setTokenRecuperacion(null);
        }}
      />
    );
  }

  if (!usuario) return <Login onLogin={iniciarSesion} />;

  // Primer ingreso con contraseña temporal: no se puede usar la plataforma hasta cambiarla
  if (usuario.debe_cambiar_contrasena) {
    return (
      <div className="contenedor" style={{ maxWidth: 460 }}>
        <div className="tarjeta">
          <div className="login-marca">
            <img src="/logo.svg" alt="" className="login-logo" />
            <div className="login-nombre">
              Jolux<span className="marca-ia">IA</span>
            </div>
          </div>
          <h3>Hola, {usuario.nombre}</h3>
          <CambiarContrasena
            obligatorio
            onExpirar={cerrarSesion}
            onListo={() => {
              const actualizado = { ...usuario, debe_cambiar_contrasena: false };
              localStorage.setItem('usuario', JSON.stringify(actualizado));
              setUsuario(actualizado);
              setVista(vistaInicial(actualizado));
            }}
          />
          <p className="meta" style={{ marginTop: 16 }}>
            <button type="button" className="enlace" onClick={cerrarSesion}>Cerrar sesión</button>
          </p>
        </div>
      </div>
    );
  }

  const opciones = MENU[usuario.rol] || [];
  const esPersonal = usuario.rol === 'analista' || usuario.rol === 'administrador';

  let contenido;
  if (ticketId) {
    contenido = (
      <TicketDetalle
        key={ticketId}
        id={ticketId}
        usuario={usuario}
        onVolver={() => setTicketId(null)}
        onExpirar={cerrarSesion}
      />
    );
  } else if (vista === 'inicio' && esPersonal) {
    contenido = <Dashboard onExpirar={cerrarSesion} />;
  } else if (vista === 'usuarios' && usuario.rol === 'administrador') {
    contenido = <Usuarios usuario={usuario} onExpirar={cerrarSesion} />;
  } else if (vista === 'plantillas' && usuario.rol === 'administrador') {
    contenido = <Plantillas onExpirar={cerrarSesion} />;
  } else if (vista === 'perfil') {
    contenido = <MiPerfil onExpirar={cerrarSesion} />;
  } else if (vista === 'crear' && usuario.rol === 'usuario') {
    contenido = (
      <CrearTicket
        onExpirar={cerrarSesion}
        onCreado={(t) => {
          // Al crear, se abre el detalle para que el usuario vea la respuesta de la IA
          setAviso(`Ticket ${t.codigo || 'SD-' + String(t.numero).padStart(4, '0')} creado correctamente.`);
          setVista('tickets');
          setTicketId(t.id);
        }}
      />
    );
  } else {
    contenido = (
      <Tickets
        usuario={usuario}
        onExpirar={cerrarSesion}
        onAbrir={(id) => { setAviso(''); setTicketId(id); }}
        aviso={aviso}
      />
    );
  }

  return (
    <div className="app">
      <aside className="menu">
        <div className="marca">
          <img src="/logo.svg" alt="" className="marca-logo" />
          <span className="marca-nombre">
            Jolux<span className="marca-ia">IA</span>
          </span>
        </div>
        {opciones.map((op) => (
          <button
            key={op.id}
            className={'menu-item' + (vista === op.id ? ' activo' : '')}
            onClick={() => ir(op.id)}
          >
            {op.texto}
          </button>
        ))}
      </aside>

      <main className="principal">
        <div className="contenedor">
          <div className="barra">
            <div />
            <div>
              {usuario.nombre} <span className="etiqueta">{usuario.rol}</span>{' '}
              <button className="secundario" onClick={cerrarSesion}>Cerrar sesión</button>
            </div>
          </div>

          {contenido}
        </div>
      </main>
    </div>
  );
}