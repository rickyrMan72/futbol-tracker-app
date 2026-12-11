import { auth, db, doc, getDoc, setDoc, updateDoc, deleteDoc, arrayUnion } from './firebase-config.js';
import { mostrarNotificacion, bindModal, confirmarAccion } from './ui.js';
import { equipoIdActivo } from './mod-jugadores.js';
import { todosLosEquipos, getRolActual } from './mod-equipos.js';

let colaboradoresEventsBound = false;

function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function initColaboradores() {
    if (colaboradoresEventsBound) return;
    colaboradoresEventsBound = true;

    // Modal Unirse a Equipo
    bindModal('modal-unirse-equipo', 'btn-open-modal-unirse', 'btn-close-modal-unirse', 'btn-cancel-modal-unirse');
    
    document.getElementById('btn-save-modal-unirse').addEventListener('click', async () => {
        const codigoInput = document.getElementById('input-codigo-invitacion').value.trim().toUpperCase();
        if (codigoInput.length !== 6) {
            alert('El código debe tener 6 caracteres.');
            return;
        }

        try {
            document.getElementById('btn-save-modal-unirse').disabled = true;
            document.getElementById('btn-save-modal-unirse').innerText = "Uniéndose...";

            // Buscar invitacion (como su ID es el codigo)
            const invRef = doc(db, 'invitaciones', codigoInput);
            const invSnap = await getDoc(invRef);

            if (!invSnap.exists()) {
                alert('Código de invitación no válido o ya ha sido utilizado.');
                return;
            }

            const invData = invSnap.data();
            const { equipoId, rol } = invData;

            // Actualizar equipo
            const equipoRef = doc(db, 'equipos', equipoId);
            const updatePayload = {
                miembros: arrayUnion(auth.currentUser.uid),
                [`roles.${auth.currentUser.uid}`]: rol,
                invitacion_code: codigoInput
            };
            if (auth.currentUser.displayName) {
                updatePayload[`nombresMiembros.${auth.currentUser.uid}`] = auth.currentUser.displayName;
            }

            // Usamos el invitacion_code para pasar la validación en Firestore rules
            await updateDoc(equipoRef, updatePayload);

            // Borrar la invitación para que sea de un solo uso
            try {
                await deleteDoc(invRef);
            } catch (e) {
                console.warn("No se pudo borrar la invitación:", e);
            }

            mostrarNotificacion("¡Te has unido al equipo correctamente!");
            document.getElementById('modal-unirse-equipo').classList.add('hidden');
            document.getElementById('input-codigo-invitacion').value = '';

        } catch (err) {
            console.error("Error al unirse al equipo:", err);
            alert("Hubo un error al intentar unirte al equipo.");
        } finally {
            document.getElementById('btn-save-modal-unirse').disabled = false;
            document.getElementById('btn-save-modal-unirse').innerText = "Unirse";
        }
    });

    // Modal Miembros
    bindModal('modal-miembros-equipo', 'btn-team-members', 'btn-close-modal-miembros');

    document.getElementById('btn-team-members').addEventListener('click', () => {
        if (!equipoIdActivo) {
            alert("Selecciona un equipo primero.");
            return;
        }
        
        // Comprobar si es admin
        const equipoActual = todosLosEquipos.find(eq => eq.id === equipoIdActivo);
        if (!equipoActual) return;
        
        const myRole = getRolActual();
        const isAdmin = myRole === 'admin' || myRole === 'superadmin';

        // Ocultar sección de invitar si no es admin
        const sectionInvitar = document.getElementById('btn-generar-invitacion').parentElement.parentElement;
        if (isAdmin) {
            sectionInvitar.classList.remove('hidden');
        } else {
            sectionInvitar.classList.add('hidden');
        }

        renderListaMiembros(equipoActual);
    });

    document.addEventListener('equiposActualizados', () => {
        const modal = document.getElementById('modal-miembros-equipo');
        if (!modal || modal.classList.contains('hidden') || !equipoIdActivo) return;
        // Evitar sobrescribir si el usuario está escribiendo un nombre en ese momento
        if (modal.querySelector('.member-name-editor:not(.hidden)')) return;
        const equipoActual = todosLosEquipos.find(eq => eq.id === equipoIdActivo);
        if (equipoActual) renderListaMiembros(equipoActual);
    });

    document.getElementById('btn-generar-invitacion').addEventListener('click', async (e) => {
        e.preventDefault();
        try {
            const selectEquipo = document.getElementById('select-equipo');
            const currentEquipoId = equipoIdActivo || (selectEquipo ? selectEquipo.value : null);

            if (!currentEquipoId) {
                alert("Selecciona un equipo primero.");
                return;
            }
            
            const rol = document.getElementById('select-rol-invitacion').value;
            const caracteres = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
            let codigo = '';
            for (let i = 0; i < 6; i++) {
                codigo += caracteres.charAt(Math.floor(Math.random() * caracteres.length));
            }

            const btnGenerar = document.getElementById('btn-generar-invitacion');
            btnGenerar.disabled = true;
            btnGenerar.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin mr-1"></i> Generando...';
            
            const invRef = doc(db, 'invitaciones', codigo);
            await setDoc(invRef, {
                equipoId: currentEquipoId,
                rol: rol,
                creadoPor: auth.currentUser.uid,
                createdAt: new Date().toISOString()
            });

            const container = document.getElementById('container-codigo-generado');
            const display = document.getElementById('display-codigo-generado');
            
            display.innerText = codigo;
            container.classList.remove('hidden');
            
            mostrarNotificacion("Código de un solo uso generado.");

            btnGenerar.disabled = false;
            btnGenerar.innerHTML = '<i class="fa-solid fa-ticket mr-1"></i> Generar Código';
        } catch (err) {
            console.error("Error generando código:", err);
            alert("Error al generar: " + err.message);
            const btnGenerar = document.getElementById('btn-generar-invitacion');
            btnGenerar.disabled = false;
            btnGenerar.innerHTML = '<i class="fa-solid fa-ticket mr-1"></i> Generar Código';
        }
    });

    document.getElementById('btn-copy-codigo').addEventListener('click', () => {
        const codigo = document.getElementById('display-codigo-generado').innerText;
        navigator.clipboard.writeText(codigo).then(() => {
            mostrarNotificacion("Código copiado al portapapeles");
        });
    });
}

function renderListaMiembros(equipo) {
    const ul = document.getElementById('lista-miembros');
    ul.innerHTML = '';

    if (!equipo.miembros) return;

    const nombresMap = equipo.nombresMiembros || {};

    equipo.miembros.forEach(uid => {
        const rol = (equipo.roles && equipo.roles[uid]) ? equipo.roles[uid] : 'viewer';
        
        let colorRol = 'bg-slate-100 text-slate-600';
        let nombreRol = 'Observador';
        
        if (rol === 'admin') {
            colorRol = 'bg-purple-100 text-purple-700';
            nombreRol = 'Admin';
        } else if (rol === 'editor') {
            colorRol = 'bg-blue-100 text-blue-700';
            nombreRol = 'Editor';
        }

        const isMe = uid === auth.currentUser.uid;
        const shortUid = `${uid.substring(0, 6)}...${uid.substring(uid.length - 4)}`;
        const nombreGuardado = typeof nombresMap[uid] === 'string' ? nombresMap[uid].trim() : '';
        const avatarContent = nombreGuardado
            ? `<span class="text-sm font-bold text-indigo-700">${escapeHtml(nombreGuardado.charAt(0).toUpperCase())}</span>`
            : `<i class="fa-solid fa-user"></i>`;
        const avatarBg = nombreGuardado ? 'bg-indigo-100' : 'bg-slate-200 text-slate-500';
        
        const li = document.createElement('li');
        li.className = 'px-6 py-4 flex flex-col gap-2.5';
        
        li.innerHTML = `
            <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-3 min-w-0">
                    <div class="w-10 h-10 rounded-full ${avatarBg} flex items-center justify-center font-bold shrink-0">
                        ${avatarContent}
                    </div>
                    <div class="min-w-0">
                        <p class="font-bold text-sm text-slate-800 truncate">
                            ${nombreGuardado ? escapeHtml(nombreGuardado) : shortUid}
                            ${isMe ? '<span class="text-xs font-normal text-slate-500 ml-1">(Tú)</span>' : ''}
                            ${!nombreGuardado && !isMe ? '<span class="text-xs font-normal text-amber-600 ml-1">(Sin nombre)</span>' : ''}
                        </p>
                        <div class="flex flex-wrap items-center gap-2 mt-0.5">
                            <span class="text-xs font-medium px-2 py-0.5 rounded ${colorRol}">${nombreRol}</span>
                            ${nombreGuardado ? `<span class="text-[11px] font-mono text-slate-400" title="ID de usuario">${shortUid}</span>` : ''}
                        </div>
                    </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" class="require-admin btn-edit-member-name px-2.5 h-8 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-600 border border-slate-200 transition-colors text-xs font-medium flex items-center gap-1.5" data-uid="${uid}" title="${nombreGuardado ? 'Cambiar nombre' : 'Añadir nombre'}">
                        <i class="fa-solid fa-pen"></i>
                        <span class="hidden sm:inline">${nombreGuardado ? 'Renombrar' : 'Añadir nombre'}</span>
                    </button>
                    ${!isMe ? `<button type="button" class="require-admin w-8 h-8 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors btn-remove-member flex items-center justify-center" data-uid="${uid}" title="Expulsar"><i class="fa-solid fa-user-minus"></i></button>` : ''}
                </div>
            </div>
            <div class="member-name-editor hidden flex items-center gap-2 pl-[52px]">
                <input type="text" maxlength="60" value="${escapeHtml(nombreGuardado)}" placeholder="Nombre del miembro (ej: Carlos - 2º Entrenador)" class="input-member-name flex-1 min-w-0 px-3 py-1.5 border border-slate-300 rounded-lg text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500">
                <button type="button" class="btn-save-member-name px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 shrink-0" title="Guardar nombre">
                    <i class="fa-solid fa-check"></i> Guardar
                </button>
                <button type="button" class="btn-cancel-member-name px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-medium transition-colors shrink-0" title="Cancelar">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>
        `;
        
        ul.appendChild(li);
    });

    // Eventos para añadir/editar nombre del miembro
    ul.querySelectorAll('.btn-edit-member-name').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const myRole = getRolActual();
            if (myRole !== 'admin' && myRole !== 'superadmin') {
                alert("Solo los administradores pueden asignar nombres.");
                return;
            }

            // Cerrar otros editores abiertos
            ul.querySelectorAll('.member-name-editor').forEach(ed => ed.classList.add('hidden'));

            const li = e.currentTarget.closest('li');
            const editor = li.querySelector('.member-name-editor');
            const input = li.querySelector('.input-member-name');
            editor.classList.remove('hidden');
            input.focus();
            input.select();
        });
    });

    const guardarNombreMiembro = async (li, targetUid) => {
        const input = li.querySelector('.input-member-name');
        const btnSave = li.querySelector('.btn-save-member-name');
        const nuevoNombre = input.value.trim();

        const nuevosNombres = { ...(equipo.nombresMiembros || {}) };
        if (nuevoNombre) {
            nuevosNombres[targetUid] = nuevoNombre;
        } else {
            delete nuevosNombres[targetUid];
        }

        try {
            btnSave.disabled = true;
            await updateDoc(doc(db, 'equipos', equipo.id), {
                nombresMiembros: nuevosNombres
            });
            equipo.nombresMiembros = nuevosNombres;
            mostrarNotificacion(nuevoNombre ? "Nombre guardado" : "Nombre eliminado");
            renderListaMiembros(equipo);
        } catch (err) {
            console.error("Error al guardar nombre del miembro:", err);
            mostrarNotificacion("Error al guardar el nombre", true);
            btnSave.disabled = false;
        }
    };

    ul.querySelectorAll('.btn-save-member-name').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const li = e.currentTarget.closest('li');
            const targetUid = li.querySelector('.btn-edit-member-name').getAttribute('data-uid');
            await guardarNombreMiembro(li, targetUid);
        });
    });

    ul.querySelectorAll('.btn-cancel-member-name').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const li = e.currentTarget.closest('li');
            const editor = li.querySelector('.member-name-editor');
            const targetUid = li.querySelector('.btn-edit-member-name').getAttribute('data-uid');
            const originalName = (equipo.nombresMiembros && equipo.nombresMiembros[targetUid]) ? equipo.nombresMiembros[targetUid] : '';
            li.querySelector('.input-member-name').value = originalName;
            editor.classList.add('hidden');
        });
    });

    ul.querySelectorAll('.input-member-name').forEach(input => {
        input.addEventListener('keydown', async (e) => {
            const li = e.currentTarget.closest('li');
            if (e.key === 'Enter') {
                e.preventDefault();
                const targetUid = li.querySelector('.btn-edit-member-name').getAttribute('data-uid');
                await guardarNombreMiembro(li, targetUid);
            } else if (e.key === 'Escape') {
                e.preventDefault();
                li.querySelector('.btn-cancel-member-name').click();
            }
        });
    });

    // Añadir eventos a los botones de expulsar
    const btnsRemove = ul.querySelectorAll('.btn-remove-member');
    btnsRemove.forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const myRole = getRolActual();
            if (myRole !== 'admin' && myRole !== 'superadmin') {
                alert("Solo los administradores pueden expulsar miembros.");
                return;
            }

            const targetUid = e.currentTarget.getAttribute('data-uid');
            if (await confirmarAccion("¿Seguro que quieres expulsar a este usuario?")) {
                try {
                    const equipoRef = doc(db, 'equipos', equipo.id);
                    
                    // Tenemos que copiar los roles, borrar el que quitamos y guardar (o se puede hacer con FieldValue.delete())
                    // Sin embargo, las reglas restringen, así que actualizamos roles con lo que queda.
                    const nuevosMiembros = equipo.miembros.filter(m => m !== targetUid);
                    const nuevosRoles = { ...equipo.roles };
                    delete nuevosRoles[targetUid];
                    const nuevosNombres = { ...(equipo.nombresMiembros || {}) };
                    delete nuevosNombres[targetUid];

                    await updateDoc(equipoRef, {
                        miembros: nuevosMiembros,
                        roles: nuevosRoles,
                        nombresMiembros: nuevosNombres
                    });

                    mostrarNotificacion("Miembro expulsado");
                    // Ocultar modal para que no se raye o recargarlo
                    document.getElementById('modal-miembros-equipo').classList.add('hidden');
                } catch (err) {
                    console.error("Error al expulsar", err);
                    alert("Error al expulsar al miembro.");
                }
            }
        });
    });
}
