import { useEffect, useState } from 'react';
import { peticion } from './api';

const VACIO = {
  nombres: '', apellidos: '', correo: '', correo_personal: '', celular: '', extension: '',
  area: '', cargo: '', ubicacion: '', jefe_inmediato: '', tipo_vinculacion: 'empleado',
  empresa_contratista: '', fecha_fin_labores: '', rol: 'usuario', nivel_soporte: '',
  activo: true, contrasena: '',
};

const NOMBRE_ROL = { usuario: 'Usuario', analista: 'Analista', administrador: 'Administrador' };

function estadoCuenta(u) {
  if (!u.activo) return { texto: 'Inactivo', clase: 'cuenta-bloqueada' };
  if (u.contrato_terminado) return { texto: 'Contrato terminado', clase: 'cuenta-bloqueada' };
  return { texto: 'Activo', clase: 'cuenta-activa' };
}

export default function Usuarios({ usuario, onExpirar }) {
  const [lista, setLista] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [filtroRol, setFiltroRol] = useState('');
  const [editando, setEditando] = useState(null); // null = lista, 'nuevo' = crear, id = editar
  const [form, setForm] = useState(VACIO);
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
      setLista(await peticion('/usuarios'));
    } catch (err) {
      manejarError(err, setError);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => { cargar(); }, []);

  function abrirNuevo() {
    setForm(VACIO);
    setErrorForm('');
    setAviso('');
    setEditando('nuevo');
  }

  function abrirEditar(u) {
    const datos = { ...VACIO };
    for (const clave of Object.keys(VACIO)) {
      if (u[clave] !== null && u[clave] !== undefined) datos[clave] = u[clave];
    }
    datos.nivel_soporte = u.nivel_soporte ? String(u.nivel_soporte) : '';
    datos.contrasena = '';
    setForm(datos);
    setErrorForm('');
    setAviso('');
    setEditando(u.id);
  }

  function campo(nombre) {
    return (e) => {
      const valor = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      setForm((f) => ({ ...f, [nombre]: valor }));
    };
  }

  async function guardar(e) {
    e.preventDefault();
    setErrorForm('');
    setGuardando(true);
    const esNuevo = editando === 'nuevo';
    const cuerpo = {
      ...form,
      nivel_soporte: form.rol === 'analista' ? Number(form.nivel_soporte) || null : null,
    };
    if (!esNuevo && !cuerpo.contrasena) delete cuerpo.contrasena;
    try {
      const r = await peticion(esNuevo ? '/usuarios' : `/usuarios/${editando}`, {
        method: esNuevo ? 'POST' : 'PUT',
        body: JSON.stringify(cuerpo),
      });
      setAviso(`Usuario ${r.nombre} ${esNuevo ? 'creado' : 'actualizado'} correctamente.`);
      setEditando(null);
      cargar();
    } catch (err) {
      manejarError(err, setErrorForm);
    } finally {
      setGuardando(false);
    }
  }

  // ---------- Formulario (crear o editar) ----------
  if (editando) {
    const esNuevo = editando === 'nuevo';
    const esUnoMismo = editando === usuario.id;
    return (
      <div className="tarjeta">
        <h2>{esNuevo ? 'Nuevo usuario' : `Editar: ${form.nombres} ${form.apellidos}`}</h2>

        <form onSubmit={guardar}>
          <h3>Cuenta</h3>
          <div className="form-grid">
            <div>
              <label>Correo corporativo *</label>
              <input type="email" value={form.correo} onChange={campo('correo')}
                placeholder="nombre.apellido@joluxia.com" required />
            </div>
            <div>
              <label>Rol *</label>
              <select value={form.rol} onChange={campo('rol')} disabled={esUnoMismo}>
                <option value="usuario">Usuario</option>
                <option value="analista">Analista</option>
                <option value="administrador">Administrador</option>
              </select>
            </div>
            {form.rol === 'analista' && (
              <div>
                <label>Nivel de soporte *</label>
                <select value={form.nivel_soporte} onChange={campo('nivel_soporte')} required>
                  <option value="">Selecciona...</option>
                  <option value="1">Nivel 1</option>
                  <option value="2">Nivel 2</option>
                  <option value="3">Nivel 3</option>
                </select>
              </div>
            )}
            <div>
              <label>{esNuevo ? 'Contraseña temporal *' : 'Nueva contraseña temporal'}</label>
              <input type="text" value={form.contrasena} onChange={campo('contrasena')}
                minLength={8} required={esNuevo}
                placeholder={esNuevo ? 'Mínimo 8 caracteres' : 'Déjala vacía para no cambiarla'} />
            </div>
          </div>
          {!esNuevo && (
            <label className="check">
              <input type="checkbox" checked={form.activo} onChange={campo('activo')} disabled={esUnoMismo} />
              Cuenta activa
            </label>
          )}

          <h3>Datos personales y de contacto</h3>
          <div className="form-grid">
            <div>
              <label>Nombres *</label>
              <input value={form.nombres} onChange={campo('nombres')} required />
            </div>
            <div>
              <label>Apellidos *</label>
              <input value={form.apellidos} onChange={campo('apellidos')} required />
            </div>
            <div>
              <label>Celular *</label>
              <input value={form.celular} onChange={campo('celular')} placeholder="3001234567" required />
            </div>
            <div>
              <label>Extensión</label>
              <input value={form.extension} onChange={campo('extension')} />
            </div>
            <div>
              <label>Correo personal</label>
              <input type="email" value={form.correo_personal} onChange={campo('correo_personal')}
                placeholder="Para recuperar la contraseña" />
            </div>
          </div>

          <h3>Datos laborales</h3>
          <div className="form-grid">
            <div>
              <label>Área *</label>
              <input value={form.area} onChange={campo('area')} required />
            </div>
            <div>
              <label>Cargo *</label>
              <input value={form.cargo} onChange={campo('cargo')} required />
            </div>
            <div>
              <label>Ubicación</label>
              <input value={form.ubicacion} onChange={campo('ubicacion')} placeholder="Sede - Piso - Puesto" />
            </div>
            <div>
              <label>Jefe inmediato</label>
              <input value={form.jefe_inmediato} onChange={campo('jefe_inmediato')} />
            </div>
            <div>
              <label>Tipo de vinculación *</label>
              <select value={form.tipo_vinculacion} onChange={campo('tipo_vinculacion')}>
                <option value="empleado">Empleado</option>
                <option value="contratista">Contratista</option>
              </select>
            </div>
            {form.tipo_vinculacion === 'contratista' && (
              <div>
                <label>Empresa contratista *</label>
                <input value={form.empresa_contratista} onChange={campo('empresa_contratista')} required />
              </div>
            )}
            <div>
              <label>Fecha fin de labores</label>
              <input type="date" value={form.fecha_fin_labores} onChange={campo('fecha_fin_labores')} />
            </div>
          </div>
          <div className="meta">Después de la fecha fin de labores la cuenta se bloquea automáticamente.</div>

          {errorForm && <div className="error">{errorForm}</div>}

          <div style={{ marginTop: 16, display: 'flex', gap: 8 }}>
            <button type="submit" disabled={guardando}>
              {guardando ? 'Guardando...' : esNuevo ? 'Crear usuario' : 'Guardar cambios'}
            </button>
            <button type="button" className="secundario" onClick={() => setEditando(null)}>
              Cancelar
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ---------- Lista de usuarios ----------
  const texto = busqueda.trim().toLowerCase();
  const visibles = lista.filter((u) =>
    (!filtroRol || u.rol === filtroRol) &&
    (!texto || `${u.nombre} ${u.correo} ${u.area}`.toLowerCase().includes(texto))
  );

  return (
    <div className="tarjeta">
      <div className="dash-encabezado">
        <h2>Usuarios</h2>
        <button onClick={abrirNuevo}>+ Nuevo usuario</button>
      </div>

      {aviso && <div className="aviso-ia">{aviso}</div>}

      <div className="form-grid">
        <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por nombre, correo o área" />
        <select value={filtroRol} onChange={(e) => setFiltroRol(e.target.value)}>
          <option value="">Todos los roles</option>
          <option value="usuario">Usuarios</option>
          <option value="analista">Analistas</option>
          <option value="administrador">Administradores</option>
        </select>
      </div>

      {error && <div className="error">{error}</div>}
      {cargando && <p className="meta">Cargando usuarios...</p>}

      {!cargando && visibles.map((u) => {
        const estado = estadoCuenta(u);
        return (
          <div key={u.id} className="fila-usuario">
            <div>
              <strong>{u.nombre}</strong>{u.id === usuario.id && <span className="meta"> (tú)</span>}
              <div className="meta">{u.correo} · {u.celular}{u.extension ? ` · Ext. ${u.extension}` : ''}</div>
              <div className="meta">{u.area} · {u.cargo}</div>
              <div style={{ marginTop: 6 }}>
                <span className="etiqueta">{NOMBRE_ROL[u.rol]}</span>{' '}
                {u.nivel_soporte && <span className="etiqueta nivel">Nivel {u.nivel_soporte}</span>}{' '}
                {u.tipo_vinculacion === 'contratista' && <span className="etiqueta">Contratista</span>}{' '}
                <span className={'etiqueta ' + estado.clase}>{estado.texto}</span>
              </div>
            </div>
            <button className="secundario" onClick={() => abrirEditar(u)}>Editar</button>
          </div>
        );
      })}

      {!cargando && visibles.length === 0 && <p className="meta">No hay usuarios con ese filtro.</p>}
    </div>
  );
}