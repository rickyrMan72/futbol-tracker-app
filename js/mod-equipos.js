import { db, collection, addDoc, onSnapshot, deleteDoc, doc, updateDoc, query, where, auth } from './firebase-config.js';
import { mostrarNotificacion, bindModal, confirmarAccion, setupEscudoPicker } from './ui.js';
import { setEquipoActivo, equipoIdActivo } from './mod-jugadores.js';
import { renderizarSesiones } from './mod-sesiones.js';
import { renderizarPartidos } from './mod-partidos.js';

export const SUPERADMIN_EMAIL = 'aquinogaona@gmail.com';
export let todosLosEquipos = [];

let unsubEquipos = null;
let equiposEventsBound = false;
let superadminInspectedId = '';
let superadminSearchTerm = '';
let superadminShowAllInSelect = localStorage.getItem('superadminShowAllInSelect') === 'true';
let equipoEscudoPicker = null;

function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function esSuperadmin() {
    return Boolean(auth.currentUser && auth.currentUser.email === SUPERADMIN_EMAIL);
}

export function esEquipoSoloLectura(equipoId = equipoIdActivo) {
    if (!esSuperadmin() || !equipoId || !auth.currentUser) return false;
    const eq = todosLosEquipos.find(e => e.id === equipoId);
    if (!eq) return false;
    return !Array.isArray(eq.miembros) || !eq.miembros.includes(auth.currentUser.uid);
}

export function esEquipoTecnificacion(equipoId = equipoIdActivo) {
    if (!equipoId) return false;
    const eq = todosLosEquipos.find(e => e.id === equipoId);
    return eq?.modalidad === 'Tecnificación';
}

export function obtenerInfoCreadorEquipo(eq) {
    if (!eq) return { nombre: '', email: '', uid: '', texto: 'Desconocido' };
    const rolesObj = eq.roles || {};
    const adminUid = Object.keys(rolesObj).find(u => rolesObj[u] === 'admin');
    const creatorUid = eq.ownerId || adminUid || (Array.isArray(eq.miembros) ? eq.miembros[0] : '') || '';
    const nombre = String(eq.creadoPorNombre || (creatorUid && eq.nombresMiembros?.[creatorUid]) || '').trim();
    const email = String(eq.creadoPorEmail || '').trim();

    let texto = 'Sin identificar';
    if (nombre && email) {
        texto = `${nombre} (${email})`;
    } else if (email) {
        texto = email;
    } else if (nombre) {
        texto = nombre;
    } else if (creatorUid) {
        texto = `ID: ${creatorUid.substring(0, 6)}...${creatorUid.substring(creatorUid.length - 4)}`;
    }

    return { nombre, email, uid: creatorUid, texto };
}

function obtenerMisEquipos() {
    const uid = auth.currentUser?.uid;
    if (!uid) return [];
    return todosLosEquipos.filter(eq => Array.isArray(eq.miembros) && eq.miembros.includes(uid));
}

// Función para setear y renderizar todo
function cambiarEquipoActivo(id) {
    if (id && !esEquipoSoloLectura(id) && superadminInspectedId === id) {
        superadminInspectedId = '';
    }
    setEquipoActivo(id);
    actualizarPermisosUI();
    actualizarBotonesAccion(id);
    renderizarSesiones();
    renderizarPartidos();
    renderPanelSuperadminEquipos();
}

export function initEquipos() {
    if (!auth.currentUser) return;

    if (unsubEquipos) {
        unsubEquipos();
        unsubEquipos = null;
    }

    const q = esSuperadmin()
        ? collection(db, 'equipos')
        : query(collection(db, 'equipos'), where('miembros', 'array-contains', auth.currentUser.uid));

    unsubEquipos = onSnapshot(q, (snapshot) => {
        todosLosEquipos = [];
        snapshot.forEach((docSnap) => todosLosEquipos.push({ id: docSnap.id, ...docSnap.data() }));
        
        // Sort by name
        todosLosEquipos.sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));
        
        actualizarSelectEquipos();
        renderPanelSuperadminEquipos();
        document.dispatchEvent(new Event('equiposActualizados'));
    }, (err) => { if (err.code !== 'permission-denied' || auth.currentUser) console.error(err); });

    const chkAll = document.getElementById('chk-superadmin-select-all');
    if (chkAll) {
        chkAll.checked = superadminShowAllInSelect;
    }

    if (equiposEventsBound) return;
    equiposEventsBound = true;

    equipoEscudoPicker = setupEscudoPicker({
        fileInputId: 'input-equipo-escudo-file',
        urlInputId: 'input-equipo-escudo',
        valueInputId: 'input-equipo-escudo-value',
        previewImgId: 'preview-equipo-escudo',
        placeholderId: 'icon-equipo-escudo',
        clearBtnId: 'btn-clear-equipo-escudo',
        statusId: 'status-equipo-escudo'
    });

    const closeModEq = bindModal('modal-equipo', 'btn-open-modal-equipo', 'btn-close-modal-equipo', 'btn-cancel-modal-equipo', () => {
        document.getElementById('form-equipo').reset();
        delete document.getElementById('form-equipo').dataset.editId;
        equipoEscudoPicker?.reset();
        document.querySelector('#modal-equipo h3').innerText = "Añadir Equipo";
    });

    document.getElementById('btn-open-modal-equipo').addEventListener('click', () => {
        if (!document.getElementById('form-equipo').dataset.editId) {
            document.querySelector('#modal-equipo h3').innerText = "Añadir Equipo";
        } else {
            document.querySelector('#modal-equipo h3').innerText = "Editar Equipo";
        }
    });
    
    document.getElementById('btn-save-modal-equipo').addEventListener('click', async () => {
        const data = {
            nombre: document.getElementById('input-equipo-nombre').value,
            modalidad: document.getElementById('input-equipo-modalidad').value,
            temporada: document.getElementById('input-equipo-temporada').value || '',
            escudo: equipoEscudoPicker ? equipoEscudoPicker.getValue() : (document.getElementById('input-equipo-escudo').value || '')
        };
        if (!data.nombre) return alert("Falta el nombre del equipo");
        
        try { 
            const editId = document.getElementById('form-equipo').dataset.editId;
            if (editId) {
                const eqActual = todosLosEquipos.find(e => e.id === editId);
                const uid = auth.currentUser?.uid;
                if (eqActual && uid && eqActual.roles?.[uid] === 'admin' && !eqActual.creadoPorEmail && auth.currentUser.email) {
                    data.ownerId = eqActual.ownerId || uid;
                    data.creadoPorEmail = auth.currentUser.email;
                    data.creadoPorNombre = eqActual.creadoPorNombre || auth.currentUser.displayName || '';
                }
                await updateDoc(doc(db, 'equipos', editId), data);
                mostrarNotificacion("Equipo actualizado"); 
            } else {
                if (!auth.currentUser) throw new Error("No autenticado");
                const uid = auth.currentUser.uid;
                data.ownerId = uid;
                data.creadoPorNombre = auth.currentUser.displayName || '';
                data.creadoPorEmail = auth.currentUser.email || '';
                data.miembros = [uid];
                data.roles = { [uid]: 'admin' };
                if (auth.currentUser.displayName) {
                    data.nombresMiembros = { [uid]: auth.currentUser.displayName };
                }
                data.createdAt = Date.now();
                const docRef = await addDoc(collection(db, 'equipos'), data); 
                mostrarNotificacion("Equipo añadido"); 
                // Set the newly created team as active
                const select = document.getElementById('select-equipo');
                select.value = docRef.id;
                cambiarEquipoActivo(docRef.id);
            }
            closeModEq(); 
        } catch(e) { 
            mostrarNotificacion("Error al guardar equipo", true); 
        }
    });

    document.getElementById('select-equipo').addEventListener('change', (e) => {
        const selectedId = e.target.value;
        if (selectedId && esEquipoSoloLectura(selectedId)) {
            superadminInspectedId = selectedId;
        } else {
            superadminInspectedId = '';
        }
        cambiarEquipoActivo(selectedId);
    });

    document.getElementById('btn-del-equipo').addEventListener('click', async () => {
        const select = document.getElementById('select-equipo');
        const equipoId = select.value;
        if (!equipoId) return;
        if (esEquipoSoloLectura(equipoId)) {
            mostrarNotificacion("Modo Superadmin en solo lectura: no puedes eliminar equipos de otros usuarios.", true);
            return;
        }
        
        if (await confirmarAccion('¿Eliminar este equipo y perder acceso a todos sus datos?')) {
            try {
                await deleteDoc(doc(db, 'equipos', equipoId));
                mostrarNotificacion('Equipo eliminado');
                select.value = "";
                cambiarEquipoActivo("");
            } catch (err) {
                mostrarNotificacion('Error al eliminar', true);
            }
        }
    });

    document.getElementById('btn-edit-equipo').addEventListener('click', () => {
        const select = document.getElementById('select-equipo');
        const equipoId = select.value;
        if (!equipoId) return;
        if (esEquipoSoloLectura(equipoId)) {
            mostrarNotificacion("Modo Superadmin en solo lectura: no puedes editar equipos de otros usuarios.", true);
            return;
        }

        const equipo = todosLosEquipos.find(eq => eq.id === equipoId);
        if (equipo) {
            document.getElementById('input-equipo-nombre').value = equipo.nombre;
            document.getElementById('input-equipo-modalidad').value = equipo.modalidad;
            document.getElementById('input-equipo-temporada').value = equipo.temporada || '';
            if (equipoEscudoPicker) {
                equipoEscudoPicker.setValue(equipo.escudo || '');
            } else {
                document.getElementById('input-equipo-escudo').value = equipo.escudo || '';
            }
            document.getElementById('form-equipo').dataset.editId = equipoId;
            document.querySelector('#modal-equipo h3').innerText = "Editar Equipo";
            document.getElementById('modal-equipo').classList.remove('hidden');
        }
    });

    document.getElementById('btn-exit-superadmin-readonly')?.addEventListener('click', () => {
        superadminInspectedId = '';
        const misEquipos = obtenerMisEquipos();
        const nextId = misEquipos.length > 0 ? misEquipos[0].id : '';
        actualizarSelectEquipos(nextId);
        cambiarEquipoActivo(nextId);
        mostrarNotificacion(nextId ? 'Has vuelto a tus equipos' : 'Vista de solo lectura cerrada');
    });

    document.getElementById('input-superadmin-search-equipo')?.addEventListener('input', (e) => {
        superadminSearchTerm = e.target.value.trim().toLowerCase();
        renderPanelSuperadminEquipos();
    });

    document.getElementById('chk-superadmin-select-all')?.addEventListener('change', (e) => {
        superadminShowAllInSelect = e.target.checked;
        localStorage.setItem('superadminShowAllInSelect', superadminShowAllInSelect ? 'true' : 'false');
        actualizarSelectEquipos();
    });

    const inspeccionarEquipoSuperadmin = (eqId) => {
        if (!eqId) return;
        const eq = todosLosEquipos.find(item => item.id === eqId);
        if (!eq) return;

        const esAjeno = !Array.isArray(eq.miembros) || !eq.miembros.includes(auth.currentUser?.uid);
        superadminInspectedId = esAjeno ? eqId : '';
        actualizarSelectEquipos(eqId);
        cambiarEquipoActivo(eqId);

        const navDash = document.querySelector('.nav-link[data-target="view-dashboard"]');
        if (navDash) navDash.click();

        mostrarNotificacion(esAjeno ? `Viendo «${eq.nombre}» en modo solo lectura` : `Equipo activo: ${eq.nombre}`);
    };

    document.getElementById('superadmin-equipos-list')?.addEventListener('click', (e) => {
        const btnInspect = e.target.closest('.btn-superadmin-inspect');
        if (!btnInspect) return;
        inspeccionarEquipoSuperadmin(btnInspect.getAttribute('data-id'));
    });

    document.addEventListener('superadminInspectEquipo', (e) => {
        inspeccionarEquipoSuperadmin(e.detail?.equipoId);
    });
}

function actualizarBannerSoloLectura() {
    const banner = document.getElementById('superadmin-readonly-banner');
    const textEl = document.getElementById('superadmin-readonly-text');
    if (!banner || !textEl) return;

    if (esEquipoSoloLectura(equipoIdActivo)) {
        const eq = todosLosEquipos.find(e => e.id === equipoIdActivo);
        const creador = obtenerInfoCreadorEquipo(eq);
        textEl.textContent = `Modo Superadmin — Viendo «${eq?.nombre || 'Equipo'}» · Creado por: ${creador.texto}`;
        banner.classList.remove('hidden');
    } else {
        banner.classList.add('hidden');
        textEl.textContent = '';
    }
}

function renderPanelSuperadminEquipos() {
    const tbody = document.getElementById('superadmin-equipos-list');
    const countBadge = document.getElementById('superadmin-equipos-count');
    if (!tbody) return;

    if (!esSuperadmin()) {
        tbody.innerHTML = '';
        if (countBadge) countBadge.textContent = '0 equipos';
        return;
    }

    const filtrados = todosLosEquipos.filter(eq => {
        if (!superadminSearchTerm) return true;
        const creador = obtenerInfoCreadorEquipo(eq);
        const haystack = [
            eq.nombre,
            eq.temporada,
            eq.modalidad,
            creador.nombre,
            creador.email,
            creador.uid,
            creador.texto
        ].filter(Boolean).join(' ').toLowerCase();
        return haystack.includes(superadminSearchTerm);
    });

    if (countBadge) {
        countBadge.textContent = `${todosLosEquipos.length} ${todosLosEquipos.length === 1 ? 'equipo' : 'equipos'}`;
    }

    if (filtrados.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-8 text-center text-slate-400">No se encontraron equipos que coincidan con la búsqueda.</td></tr>`;
        return;
    }

    const uidActual = auth.currentUser?.uid;
    tbody.innerHTML = filtrados.map(eq => {
        const esMio = Boolean(uidActual && Array.isArray(eq.miembros) && eq.miembros.includes(uidActual));
        const esActivo = eq.id === equipoIdActivo;
        const creador = obtenerInfoCreadorEquipo(eq);
        const fechaCreacion = eq.createdAt
            ? new Date(eq.createdAt).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })
            : 'Fecha desconocida';
        const numMiembros = Array.isArray(eq.miembros) ? eq.miembros.length : 0;
        const escudoHTML = eq.escudo
            ? `<img src="${escapeHtml(eq.escudo)}" class="w-9 h-9 object-contain rounded-lg border border-slate-200 bg-white shrink-0" alt="">`
            : `<div class="w-9 h-9 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center shrink-0 border border-slate-200"><i class="fa-solid fa-shield-halved text-sm"></i></div>`;

        return `
            <tr class="${esActivo ? 'bg-amber-50/50' : 'hover:bg-slate-50'} transition-colors">
                <td class="px-4 py-3">
                    <div class="flex items-center gap-3 min-w-[180px]">
                        ${escudoHTML}
                        <div class="min-w-0">
                            <div class="font-bold text-slate-800 truncate max-w-[210px]" title="${escapeHtml(eq.nombre)}">${escapeHtml(eq.nombre || 'Sin nombre')}</div>
                            <div class="text-xs text-slate-500">${escapeHtml(eq.modalidad || '-')}${eq.temporada ? ` · ${escapeHtml(eq.temporada)}` : ''}</div>
                        </div>
                    </div>
                </td>
                <td class="px-4 py-3">
                    <div class="text-sm font-semibold text-slate-800 truncate max-w-[230px]" title="${escapeHtml(creador.texto)}">
                        ${escapeHtml(creador.nombre || creador.email || creador.texto)}
                    </div>
                    <div class="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                        ${(creador.nombre && creador.email) ? `<span class="truncate max-w-[190px]">${escapeHtml(creador.email)}</span>` : ''}
                        <span><i class="fa-regular fa-calendar mr-1 text-slate-400"></i>${escapeHtml(fechaCreacion)}</span>
                    </div>
                </td>
                <td class="px-4 py-3 text-center whitespace-nowrap">
                    <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                        <i class="fa-solid fa-users text-slate-400"></i> ${numMiembros}
                    </span>
                </td>
                <td class="px-4 py-3 text-center whitespace-nowrap">
                    ${esMio
                        ? `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"><i class="fa-solid fa-check"></i> Tu equipo</span>`
                        : `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200"><i class="fa-solid fa-eye"></i> Solo lectura</span>`
                    }
                </td>
                <td class="px-4 py-3 text-right whitespace-nowrap">
                    <button type="button" class="btn-superadmin-inspect px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${esActivo ? 'bg-slate-800 text-white' : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200'}" data-id="${eq.id}">
                        <i class="fa-solid ${esActivo ? 'fa-check' : 'fa-eye'}"></i>
                        ${esActivo ? 'Viendo ahora' : 'Ver equipo'}
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

function actualizarBotonesAccion(equipoId) {
    const btnEdit = document.getElementById('btn-edit-equipo');
    const btnDel = document.getElementById('btn-del-equipo');
    const soloLectura = esEquipoSoloLectura(equipoId);
    if (btnEdit) btnEdit.disabled = !equipoId || soloLectura;
    if (btnDel) btnDel.disabled = !equipoId || soloLectura;

    const imgContainer = document.getElementById('equipo-escudo-container');
    const imgElement = document.getElementById('equipo-escudo-img');
    
    if (equipoId) {
        const equipo = todosLosEquipos.find(eq => eq.id === equipoId);
        if (equipo && equipo.escudo) {
            imgElement.src = equipo.escudo;
            imgElement.classList.remove('hidden');
            imgContainer.classList.remove('hidden');
        } else {
            imgElement.src = '';
            imgContainer.classList.add('hidden');
        }
    } else {
        imgElement.src = '';
        imgContainer.classList.add('hidden');
    }
}

function actualizarSelectEquipos(preferredId = null) {
    const select = document.getElementById('select-equipo');
    const valorActual = preferredId !== null ? preferredId : select.value;

    const misEquipos = obtenerMisEquipos();
    const uid = auth.currentUser?.uid;
    const otrosEquipos = esSuperadmin()
        ? todosLosEquipos.filter(eq => !uid || !Array.isArray(eq.miembros) || !eq.miembros.includes(uid))
        : [];
    
    select.innerHTML = '<option value="">Selecciona un equipo...</option>';

    const crearOpcionEquipo = (eq, extraSuffix = '') => {
        const opt = document.createElement('option');
        opt.value = eq.id;
        const textoTemp = eq.temporada ? ` (${eq.temporada})` : '';
        opt.textContent = `${eq.nombre}${textoTemp} - ${eq.modalidad}${extraSuffix}`;
        return opt;
    };

    if (esSuperadmin() && (superadminShowAllInSelect || superadminInspectedId)) {
        if (misEquipos.length > 0) {
            const grpMios = document.createElement('optgroup');
            grpMios.label = 'Mis Equipos';
            misEquipos.forEach(eq => grpMios.appendChild(crearOpcionEquipo(eq)));
            select.appendChild(grpMios);
        }

        const otrosParaMostrar = superadminShowAllInSelect
            ? otrosEquipos
            : otrosEquipos.filter(eq => eq.id === superadminInspectedId || eq.id === valorActual);

        if (otrosParaMostrar.length > 0) {
            const grpOtros = document.createElement('optgroup');
            grpOtros.label = 'Otros Equipos (Solo lectura)';
            otrosParaMostrar.forEach(eq => {
                const creador = obtenerInfoCreadorEquipo(eq);
                const labelCreador = creador.nombre || creador.email || '';
                grpOtros.appendChild(crearOpcionEquipo(eq, labelCreador ? ` [Solo lectura · ${labelCreador}]` : ' [Solo lectura]'));
            });
            select.appendChild(grpOtros);
        }
    } else {
        misEquipos.forEach(eq => select.appendChild(crearOpcionEquipo(eq)));
    }

    const existeValorActual = Boolean(valorActual && todosLosEquipos.find(eq => eq.id === valorActual) && (
        misEquipos.some(eq => eq.id === valorActual) ||
        (esSuperadmin() && (superadminShowAllInSelect || valorActual === superadminInspectedId))
    ));
    
    if (existeValorActual) {
        select.value = valorActual;
        cambiarEquipoActivo(valorActual);
    } else if (misEquipos.length > 0) {
        // Automatically select the user's first team when none is selected
        select.value = misEquipos[0].id;
        cambiarEquipoActivo(misEquipos[0].id);
    } else {
        select.value = "";
        cambiarEquipoActivo("");
    }
}

export function getRolActual() {
    if (!auth.currentUser) return 'viewer';
    const equipo = todosLosEquipos.find(eq => eq.id === equipoIdActivo);
    if (!equipo) {
        return esSuperadmin() ? 'admin' : 'viewer';
    }
    // Si el superadmin está viendo un equipo ajeno (donde no es miembro), aplica modo solo lectura
    if (!Array.isArray(equipo.miembros) || !equipo.miembros.includes(auth.currentUser.uid)) {
        return 'viewer';
    }
    if (!equipo.roles) return 'viewer';
    return equipo.roles[auth.currentUser.uid] || 'viewer';
}

export function actualizarPermisosUI() {
    const rol = getRolActual();
    document.body.classList.remove('role-superadmin', 'role-admin', 'role-editor', 'role-viewer');
    document.body.classList.add(`role-${rol}`);
    if (esSuperadmin()) {
        document.body.classList.add('role-superadmin');
    }
    document.body.classList.toggle('modalidad-tecnificacion', esEquipoTecnificacion());
    actualizarBannerSoloLectura();
}
