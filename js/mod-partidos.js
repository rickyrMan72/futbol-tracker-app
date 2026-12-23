import { db, collection, addDoc, onSnapshot, getDocs, deleteDoc, doc, updateDoc, query, where, auth } from './firebase-config.js';
import { mostrarNotificacion, bindModal, confirmarAccion, setupEscudoPicker } from './ui.js';
import { todosLosJugadores, equipoIdActivo } from './mod-jugadores.js';
import { todosLosEquipos } from './mod-equipos.js';
import { calcularJugadoresEnCampo } from './mod-directo.js';
import { getGlobalAcciones, getGlobalAccionesRival } from './mod-configuracion.js';
import { initModalEstadisticasPartido, abrirEstadisticas } from './components/modal-estadisticas-partido.js';
import {
    recalcularResultadoPartido as recalcularResultadoPartidoBase,
    abrirModalAccionPartido as abrirModalAccionPartidoBase
} from './components/modal-accion-partido.js';
import {
    valoracionesMediasJugadores,
    resetValoracionesMedias,
    actualizarEstadisticasDashboard,
    obtenerEstadisticasJugador as obtenerEstadisticasJugadorBase
} from './components/partidos-analytics.js';

export let todosLosPartidos = [];
export { valoracionesMediasJugadores, actualizarEstadisticasDashboard };

let unsubPartidos = null;
const contenedor = document.getElementById('lista-partidos-container');

let mostrarHistoricos = false;
let viewModePartidos = localStorage.getItem('partidosViewMode') || 'cards';
let partidosEventsBound = false;
let partidoEnEdicion = null;
let partidoEscudoPicker = null;

export function recalcularResultadoPartido(partidoId) {
    return recalcularResultadoPartidoBase(partidoId, todosLosPartidos);
}

export function abrirModalAccionPartido(par, efemeride = null, onSaved = null) {
    return abrirModalAccionPartidoBase(par, efemeride, onSaved, todosLosPartidos);
}

export function obtenerEstadisticasJugador(jugadorId, eqId = null) {
    return obtenerEstadisticasJugadorBase(jugadorId, eqId, todosLosPartidos);
}

function actualizarBotonHistoricos() {
    const btn = document.getElementById('btn-toggle-historicos');
    if (!btn) return;
    if (mostrarHistoricos) {
        btn.innerHTML = '<i class="fa-solid fa-eye-slash mr-2"></i> Ocultar Históricos';
        btn.classList.add('bg-slate-200', 'text-slate-800');
        btn.classList.remove('bg-slate-100', 'text-slate-700');
    } else {
        btn.innerHTML = '<i class="fa-solid fa-clock-rotate-left mr-2"></i> Ver Históricos';
        btn.classList.remove('bg-slate-200', 'text-slate-800');
        btn.classList.add('bg-slate-100', 'text-slate-700');
    }
}

export function initPartidos() {
    const btnViewCards = document.getElementById('btn-partidos-view-cards');
    const btnViewList = document.getElementById('btn-partidos-view-list');

    const updateViewButtons = () => {
        if (!btnViewCards || !btnViewList) return;
        if (viewModePartidos === 'cards') {
            btnViewCards.className = 'flex-1 sm:flex-none px-3 py-1.5 bg-white shadow-sm text-slate-800 rounded-md text-sm font-medium transition-all';
            btnViewList.className = 'flex-1 sm:flex-none px-3 py-1.5 text-slate-500 hover:text-slate-700 rounded-md text-sm font-medium transition-all';
        } else {
            btnViewList.className = 'flex-1 sm:flex-none px-3 py-1.5 bg-white shadow-sm text-slate-800 rounded-md text-sm font-medium transition-all';
            btnViewCards.className = 'flex-1 sm:flex-none px-3 py-1.5 text-slate-500 hover:text-slate-700 rounded-md text-sm font-medium transition-all';
        }
    };

    updateViewButtons();

    if (!partidosEventsBound) {
        partidosEventsBound = true;

        if (btnViewCards) {
            btnViewCards.addEventListener('click', () => {
                viewModePartidos = 'cards';
                localStorage.setItem('partidosViewMode', 'cards');
                updateViewButtons();
                dibujarPartidos();
            });
        }

        if (btnViewList) {
            btnViewList.addEventListener('click', () => {
                viewModePartidos = 'list';
                localStorage.setItem('partidosViewMode', 'list');
                updateViewButtons();
                dibujarPartidos();
            });
        }

        document.getElementById('btn-toggle-historicos')?.addEventListener('click', () => {
            mostrarHistoricos = !mostrarHistoricos;
            actualizarBotonHistoricos();
            dibujarPartidos();
        });

        initModalEstadisticasPartido();

        partidoEscudoPicker = setupEscudoPicker({
            fileInputId: 'input-partido-escudo-rival-file',
            urlInputId: 'input-partido-escudo-rival',
            valueInputId: 'input-partido-escudo-rival-value',
            previewImgId: 'preview-partido-escudo-rival',
            placeholderId: 'icon-partido-escudo-rival',
            clearBtnId: 'btn-clear-partido-escudo-rival',
            statusId: 'status-partido-escudo-rival'
        });
    }

    const prepPartido = () => {
        if (!document.getElementById('form-partido').dataset.editId) {
            document.getElementById('input-partido-fecha').value = new Date().toISOString().split('T')[0];
            document.getElementById('input-partido-hora').value = "10:00";

            const jugadoresEquipo = todosLosJugadores.filter(j => j.equipoId === equipoIdActivo);
            renderizarListaConvocatoria(jugadoresEquipo, null);
            document.querySelector('#modal-partido h3').innerText = "Nuevo Partido";
        }
    };

    const closeModPartido = bindModal('modal-partido', 'btn-open-modal-partido', 'btn-close-modal-partido', 'btn-cancel-modal-partido', () => {
        document.getElementById('form-partido').reset();
        delete document.getElementById('form-partido').dataset.editId;
        partidoEnEdicion = null;
        partidoEscudoPicker?.reset();
        prepPartido();
    });

    document.getElementById('btn-open-modal-partido').addEventListener('click', prepPartido);

    document.getElementById('btn-save-modal-partido').addEventListener('click', async () => {
        const eqIdDestino = (partidoEnEdicion && partidoEnEdicion.equipoId) || equipoIdActivo;
        if (!eqIdDestino) {
            alert("Selecciona un equipo primero.");
            return;
        }

        const convocados = Array.from(document.querySelectorAll('.chk-convocado:checked:not(:disabled)')).map(cb => cb.value);
        const titulares = Array.from(document.querySelectorAll('.chk-titular:checked:not(:disabled)')).map(cb => cb.value);
        const sancionados = Array.from(document.querySelectorAll('#partido-jugadores-list [data-baja-motivo="Sancionado"]'))
            .map(el => el.dataset.jugadorId)
            .filter(Boolean);
        const lesionados = Array.from(document.querySelectorAll('#partido-jugadores-list [data-baja-motivo="Lesionado"]'))
            .map(el => el.dataset.jugadorId)
            .filter(Boolean);

        const data = {
            rival: document.getElementById('input-partido-rival').value,
            esLocal: document.getElementById('input-partido-local').checked,
            escudoRival: partidoEscudoPicker ? partidoEscudoPicker.getValue() : (document.getElementById('input-partido-escudo-rival').value || ''),
            fecha: document.getElementById('input-partido-fecha').value,
            hora: document.getElementById('input-partido-hora').value,
            lugar: document.getElementById('input-partido-lugar').value,
            comentarios: document.getElementById('input-partido-comentarios').value,
            convocados: convocados,
            titulares: titulares,
            sancionados: sancionados,
            lesionados: lesionados,
            equipoId: eqIdDestino
        };

        if (!data.rival || !data.fecha || !data.hora) return alert("Faltan campos obligatorios");

        try {
            const editId = document.getElementById('form-partido').dataset.editId;
            if (editId) {
                const existingPartido = (partidoEnEdicion && partidoEnEdicion.id === editId ? partidoEnEdicion : null) ||
                                       todosLosPartidos.find(p => p.id === editId) || {};

                // Cargar efemérides existentes del partido para mantener las sustituciones exactas
                let efemerides = [];
                try {
                    const efSnap = await getDocs(collection(db, 'partidos', editId, 'efemerides'));
                    efSnap.forEach(d => efemerides.push({ id: d.id, ...d.data() }));
                } catch(err) {
                    console.warn("No se pudieron cargar efemérides:", err);
                }

                const partidoParaCalculo = {
                    ...existingPartido,
                    ...data,
                    titulares,
                    convocados
                };

                data.enCampo = calcularJugadoresEnCampo(partidoParaCalculo, efemerides);
                data.equipoId = existingPartido.equipoId || eqIdDestino;

                await updateDoc(doc(db, 'partidos', editId), data);
                mostrarNotificacion("Partido y alineación actualizados");
            } else {
                // Initialize match state (Fútbol 11 max 11, Fútbol 7 max 7)
                const equipo = todosLosEquipos.find(eq => eq.id === data.equipoId);
                const maxJug = ((equipo && equipo.modalidad === 'Fútbol 7') || data.modalidad === 'Fútbol 7') ? 7 : 11;
                data.enCampo = titulares.slice(0, maxJug);
                data.cronometro = {
                    estado: 'pausado',
                    ultimoInicioTimer: 0,
                    tiempoAcumulado: 0,
                    periodo: '1ª Parte'
                };
                data.configAcciones = getGlobalAcciones();
                data.configAccionesRival = getGlobalAccionesRival();
                if (!auth.currentUser) throw new Error("No autenticado");
                await addDoc(collection(db, 'partidos'), data);
                mostrarNotificacion("Partido guardado");
            }
            closeModPartido();
        } catch(e) { mostrarNotificacion("Error al guardar", true); }
    });
}

function esPartidoFinalizadoConvocatoria(par) {
    if (!par) return false;
    if (par.cronometro?.periodo === 'Finalizado') return true;
    if (!par.fecha) return false;
    const hoyStr = new Date().toISOString().split('T')[0];
    return par.fecha < hoyStr;
}

function renderizarListaConvocatoria(jugadoresEquipo, par = null) {
    const listEl = document.getElementById('partido-jugadores-list');
    if (!listEl) return;

    if (!jugadoresEquipo || jugadoresEquipo.length === 0) {
        listEl.innerHTML = '<p class="text-sm text-slate-500 text-center py-4">No hay jugadores en este equipo.</p>';
        return;
    }

    const isFinalizado = esPartidoFinalizadoConvocatoria(par);
    const convSet = new Set(par?.convocados || []);
    const titSet = new Set(par?.titulares || []);
    const sancSet = new Set(par?.sancionados || []);
    const lesSet = new Set(par?.lesionados || []);

    const ordenados = [...jugadoresEquipo].sort((a, b) => (parseInt(a.dorsal, 10) || 0) - (parseInt(b.dorsal, 10) || 0));

    const disponibles = [];
    const noDisponibles = [];

    ordenados.forEach(jug => {
        const esConv = convSet.has(jug.id);
        const esTit = titSet.has(jug.id);
        let motivoBaja = null;

        if (!isFinalizado) {
            if (jug.estado === 'Sancionado') motivoBaja = 'Sancionado';
            else if (jug.estado === 'Lesionado') motivoBaja = 'Lesionado';
        } else if (!esConv && !esTit) {
            if (sancSet.has(jug.id)) motivoBaja = 'Sancionado';
            else if (lesSet.has(jug.id)) motivoBaja = 'Lesionado';
        }

        const entry = { jug, esConv, esTit, motivoBaja };
        if (motivoBaja) noDisponibles.push(entry);
        else disponibles.push(entry);
    });

    const renderRow = ({ jug, esConv, esTit, motivoBaja }) => {
        const isDisabled = Boolean(motivoBaja);
        const checkedConv = !isDisabled && esConv;
        const checkedTit = !isDisabled && esTit;

        let badgeHtml = '';
        if (motivoBaja === 'Sancionado') {
            const pSanc = !isFinalizado && jug.estado === 'Sancionado' ? Math.max(0, parseInt(jug.partidosSancion || '0', 10) || 0) : 0;
            badgeHtml = `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200 text-[10px] font-bold shrink-0" title="${pSanc > 0 ? `${pSanc} ${pSanc === 1 ? 'partido' : 'partidos'} de sanción` : 'Sancionado'}"><i class="fa-solid fa-ban text-[9px]"></i> Sancionado${pSanc > 0 ? ` · ${pSanc} PJ` : ''}</span>`;
        } else if (motivoBaja === 'Lesionado') {
            badgeHtml = `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-bold shrink-0"><i class="fa-solid fa-truck-medical text-[9px]"></i> Lesionado</span>`;
        } else if (jug.estado === 'Tocado') {
            badgeHtml = `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-semibold shrink-0"><i class="fa-solid fa-bandage text-[9px]"></i> Tocado</span>`;
        }

        return `
            <label class="flex justify-between items-center text-sm p-2 rounded border-b border-slate-100 border-opacity-50 ${isDisabled ? 'bg-slate-50 opacity-60 cursor-not-allowed' : 'hover:bg-slate-100 cursor-pointer'}" data-jugador-id="${jug.id}" ${motivoBaja ? `data-baja-motivo="${motivoBaja}"` : ''}>
                <div class="flex items-center gap-2 min-w-0 pr-2">
                    <span class="truncate ${isDisabled ? 'line-through text-slate-500' : 'text-slate-800'}">#${jug.dorsal} ${jug.nombre}</span>
                    ${badgeHtml}
                </div>
                <div class="flex gap-4 min-w-max">
                    <input type="checkbox" value="${jug.id}" class="chk-convocado w-5 h-5 rounded border-slate-300 text-amber-500 focus:ring-amber-500 ${isDisabled ? 'opacity-40 cursor-not-allowed' : ''}" ${checkedConv ? 'checked' : ''} ${isDisabled ? 'disabled' : ''}>
                    <input type="checkbox" value="${jug.id}" class="chk-titular w-5 h-5 rounded border-slate-300 text-red-500 focus:ring-red-500 ${isDisabled ? 'opacity-40 cursor-not-allowed' : ''}" ${checkedTit ? 'checked' : ''} ${(isDisabled || !checkedConv) ? 'disabled' : ''}>
                </div>
            </label>
        `;
    };

    let html = disponibles.map(renderRow).join('');
    if (noDisponibles.length > 0) {
        html += `
            <div class="pt-3 pb-1 px-2 text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 border-t border-slate-200 mt-2">
                <i class="fa-solid fa-user-slash text-[10px]"></i>
                <span>No disponibles (${noDisponibles.length})</span>
            </div>
            ${noDisponibles.map(renderRow).join('')}
        `;
    }

    listEl.innerHTML = html;
    añadirEventosCheckboxes();
}

function añadirEventosCheckboxes() {
    // Si se desmarca convocado, se desmarca titular
    // Si se marca titular, se marca y habilita automáticamente convocado
    const rows = document.querySelectorAll('#partido-jugadores-list label');
    rows.forEach(row => {
        const convChk = row.querySelector('.chk-convocado');
        const titChk = row.querySelector('.chk-titular');
        if (!convChk || !titChk || convChk.disabled) return;

        convChk.addEventListener('change', (e) => {
            titChk.disabled = !e.target.checked;
            if (!e.target.checked) {
                titChk.checked = false;
            }
        });

        titChk.addEventListener('change', (e) => {
            if (e.target.checked) {
                convChk.checked = true;
                titChk.disabled = false;
            }
        });
    });
}

export function renderizarPartidos() {
    const msgNoEquipo = document.getElementById('msg-no-equipo-partido');
    const btnAddPartido = document.getElementById('btn-open-modal-partido');

    if (unsubPartidos) {
        unsubPartidos();
        unsubPartidos = null;
    }

    if (!equipoIdActivo) {
        todosLosPartidos = [];
        contenedor.classList.add('hidden');
        if (msgNoEquipo) msgNoEquipo.classList.remove('hidden');
        if (btnAddPartido) btnAddPartido.disabled = true;
        const elProxPartido = document.getElementById('dash-proximo-partido');
        const elProxPartidoSub = document.getElementById('dash-proximo-partido-sub');
        if (elProxPartido) elProxPartido.innerText = "Sin programar";
        if (elProxPartidoSub) elProxPartidoSub.innerText = "Selecciona un equipo";
        const badgePartidos = document.getElementById('dash-partidos-count-badge');
        if (badgePartidos) badgePartidos.innerText = "0 partidos jugados";
        resetValoracionesMedias();
        document.dispatchEvent(new Event('valoracionesActualizadas'));
        document.dispatchEvent(new Event('partidosActualizados'));
        return;
    }

    if (auth.currentUser) {
        const q = query(collection(db, 'partidos'), where('equipoId', '==', equipoIdActivo));
        unsubPartidos = onSnapshot(q, (snapshot) => {
            todosLosPartidos = [];
            snapshot.forEach((doc) => todosLosPartidos.push({ id: doc.id, ...doc.data() }));
            todosLosPartidos.sort((a, b) => {
                const dateA = new Date(`${a.fecha}T${a.hora}`);
                const dateB = new Date(`${b.fecha}T${b.hora}`);
                return dateA - dateB;
            });
            dibujarPartidos();
            document.dispatchEvent(new Event('partidosActualizados'));
        }, (err) => { if (err.code !== 'permission-denied' || auth.currentUser) console.error(err); });
    }
}

function bindPartidoEvents(el, par, isFinalizadoMatch) {
    el.querySelector('.btn-del-par')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (await confirmarAccion('¿Eliminar partido?')) {
            try {
                await deleteDoc(doc(db, 'partidos', par.id));
                mostrarNotificacion("Partido eliminado");
            } catch(err) {
                mostrarNotificacion("Error al eliminar", true);
            }
        }
    });

    el.querySelector('.btn-play-par')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const event = new CustomEvent('open-directo', { detail: par.id });
        document.dispatchEvent(event);
    });

    if (isFinalizadoMatch) {
        const statsBtnEl = el.querySelector('.btn-stats-par');
        if (statsBtnEl) {
            statsBtnEl.addEventListener('click', (e) => {
                e.stopPropagation();
                abrirEstadisticas(par, () => todosLosPartidos);
            });
        }
    }

    el.querySelector('.btn-edit-par')?.addEventListener('click', (e) => {
        e.stopPropagation();
        abrirEdicionPartido(par);
    });
}

export function abrirEdicionPartido(par) {
    partidoEnEdicion = par;
    if (!par) return;
    document.getElementById('input-partido-rival').value = par.rival || '';
    document.getElementById('input-partido-local').checked = par.esLocal !== false;
    if (partidoEscudoPicker) {
        partidoEscudoPicker.setValue(par.escudoRival || '');
    } else {
        document.getElementById('input-partido-escudo-rival').value = par.escudoRival || '';
    }
    document.getElementById('input-partido-fecha').value = par.fecha || '';
    document.getElementById('input-partido-hora').value = par.hora || '';
    document.getElementById('input-partido-lugar').value = par.lugar || '';
    document.getElementById('input-partido-comentarios').value = par.comentarios || '';

    const eqId = par.equipoId || equipoIdActivo;
    const jugadoresEquipo = todosLosJugadores.filter(j => j.equipoId === eqId);
    renderizarListaConvocatoria(jugadoresEquipo, par);

    document.getElementById('form-partido').dataset.editId = par.id;
    document.querySelector('#modal-partido h3').innerText = "Editar Partido / Convocatoria";
    document.getElementById('modal-partido').classList.remove('hidden');
}

function dibujarPartidos() {
    const msgNoEquipo = document.getElementById('msg-no-equipo-partido');
    const btnAddPartido = document.getElementById('btn-open-modal-partido');

    if (!contenedor) return;

    contenedor.classList.remove('hidden');
    if (msgNoEquipo) msgNoEquipo.classList.add('hidden');
    if (btnAddPartido) btnAddPartido.disabled = false;

    const equipoActual = todosLosEquipos.find(eq => eq.id === equipoIdActivo);
    const partidosEquipo = todosLosPartidos || [];

    const ahora = new Date();
    const hoyStr = ahora.toISOString().split('T')[0];

    // Convertir fechas para saber cual es el próximo
    const partidosFuturos = partidosEquipo.filter(p => {
        if (!p.fecha) return false;
        const horaStr = p.hora || '00:00';
        return new Date(`${p.fecha}T${horaStr}`) >= ahora;
    });
    const idProximo = partidosFuturos.length > 0 ? partidosFuturos[0].id : null;

    try {
        actualizarEstadisticasDashboard(partidosEquipo, ahora);
    } catch(e) {
        console.warn("Error al actualizar dashboard:", e);
    }

    let partidosToShow = partidosEquipo;
    if (!mostrarHistoricos) {
        partidosToShow = partidosEquipo.filter(p => {
            if (!p.fecha) return true;
            const horaStr = p.hora || '00:00';
            const fechaPartido = new Date(`${p.fecha}T${horaStr}`);
            const isPast = fechaPartido < ahora;
            const isToday = p.fecha === hoyStr;
            return !isPast || isToday;
        });
    }

    if (partidosToShow.length === 0) {
        contenedor.className = 'space-y-4 flex-1 overflow-y-auto overflow-x-hidden pb-6 px-3 -mx-3';
        if (partidosEquipo.length > 0 && !mostrarHistoricos) {
            contenedor.innerHTML = `
                <div class="col-span-full py-12 text-center text-slate-400">
                    <i class="fa-solid fa-clock-rotate-left text-4xl mb-3 text-slate-300 block"></i>
                    <p class="text-base font-medium text-slate-600">No hay partidos próximos programados</p>
                    <p class="text-xs text-slate-400 mt-1">Tienes ${partidosEquipo.length} partido(s) en el historial de este equipo.</p>
                    <button id="btn-empty-ver-historicos" class="mt-4 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 shadow-sm">
                        <i class="fa-solid fa-eye"></i> Ver Partidos Históricos
                    </button>
                </div>
            `;
            document.getElementById('btn-empty-ver-historicos')?.addEventListener('click', () => {
                mostrarHistoricos = true;
                actualizarBotonHistoricos();
                dibujarPartidos();
            });
        } else {
            contenedor.innerHTML = `<div class="col-span-full py-10 text-center text-slate-400">No hay partidos para mostrar</div>`;
        }
        return;
    }

    if (viewModePartidos === 'list') {
        contenedor.className = 'w-full flex-1 overflow-y-auto overflow-x-auto pb-6 px-1';
        contenedor.innerHTML = `
            <div class="min-w-full inline-block align-middle">
                <div class="overflow-hidden border border-slate-200 rounded-xl shadow-sm bg-white">
                    <table class="min-w-full divide-y divide-slate-200 text-left text-sm text-slate-600">
                        <thead class="bg-slate-50 text-slate-700 uppercase text-[11px] font-bold tracking-wider">
                            <tr>
                                <th scope="col" class="px-4 py-3 text-center">Estado</th>
                                <th scope="col" class="px-4 py-3">Fecha / Hora</th>
                                <th scope="col" class="px-4 py-3">Partido</th>
                                <th scope="col" class="px-4 py-3 text-center">Resultado</th>
                                <th scope="col" class="px-4 py-3">Lugar / Condición</th>
                                <th scope="col" class="px-4 py-3 text-center">Plantilla</th>
                                <th scope="col" class="px-4 py-3 text-right">Acciones</th>
                            </tr>
                        </thead>
                        <tbody id="table-partidos-body" class="divide-y divide-slate-100 bg-white">
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        const tbody = contenedor.querySelector('#table-partidos-body');

        partidosToShow.forEach(par => {
            try {
                const horaStr = par.hora || '00:00';
                const fechaStr = par.fecha || '';
                const fechaValida = fechaStr ? new Date(`${fechaStr}T${horaStr}`) : null;
                const isPast = fechaValida ? fechaValida < ahora : false;
                const isToday = fechaStr === hoyStr;
                const isNext = par.id === idProximo;
                const isFinalizadoMatch = par.cronometro?.periodo === 'Finalizado' || (isPast && !isToday);

                let actionIcon = '<i class="fa-solid fa-play ml-0.5"></i>';
                let actionTitle = 'Jugar / Ver Directo';
                let actionColorClass = 'bg-emerald-500 hover:bg-emerald-600';

                if (isFinalizadoMatch) {
                    actionIcon = '<i class="fa-solid fa-clipboard-list"></i>';
                    actionTitle = 'Planilla Original';
                    actionColorClass = 'bg-blue-500 hover:bg-blue-600';
                }

                let statusBadge = '';
                let rowClasses = 'hover:bg-slate-50 transition-colors group';

                if (isPast && !isToday) {
                    rowClasses += ' opacity-75 bg-slate-50/40';
                    statusBadge = '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap"><i class="fa-solid fa-flag-checkered mr-1 text-[10px]"></i> Finalizado</span>';
                } else if (isNext) {
                    rowClasses += ' bg-amber-50/20 border-l-4 border-l-amber-500 font-medium';
                    statusBadge = '<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300 shadow-sm whitespace-nowrap"><i class="fa-solid fa-star mr-1 text-[10px] text-amber-600"></i> Próximo</span>';
                } else if (isToday) {
                    rowClasses += ' bg-blue-50/20 border-l-4 border-l-blue-500 font-medium';
                    statusBadge = '<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-300 whitespace-nowrap"><i class="fa-solid fa-bell mr-1 text-[10px] text-blue-600"></i> Hoy</span>';
                } else {
                    statusBadge = '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap"><i class="fa-regular fa-calendar-check mr-1 text-[10px]"></i> Programado</span>';
                }

                const escudoLocalSm = equipoActual?.escudo ? `<img src="${equipoActual.escudo}" class="w-6 h-6 object-contain rounded-full shrink-0" alt="Local">` : `<div class="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 text-xs shrink-0"><i class="fa-solid fa-shield"></i></div>`;
                const escudoRivalSm = par.escudoRival ? `<img src="${par.escudoRival}" class="w-6 h-6 object-contain rounded-full shrink-0" alt="Rival">` : `<div class="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 text-xs shrink-0"><i class="fa-solid fa-shield"></i></div>`;

                const nomLocal = equipoActual?.nombre || 'Mi Equipo';
                const nomRival = par.rival || 'Rival';

                const eqIzdaSm = par.esLocal === false ? escudoRivalSm : escudoLocalSm;
                const eqIzdaNm = par.esLocal === false ? nomRival : nomLocal;
                const eqDchaSm = par.esLocal === false ? escudoLocalSm : escudoRivalSm;
                const eqDchaNm = par.esLocal === false ? nomLocal : nomRival;

                let fechaFormatted = '-';
                if (par.fecha) {
                    if (par.fecha.includes('-')) {
                        fechaFormatted = par.fecha.split('-').reverse().join('/');
                    } else {
                        fechaFormatted = par.fecha;
                    }
                }

                const numConvocados = Array.isArray(par.convocados) ? par.convocados.length : 0;
                const numTitulares = Array.isArray(par.titulares) ? par.titulares.length : 0;

                const tr = document.createElement('tr');
                tr.className = rowClasses;
                tr.innerHTML = `
                    <td class="px-4 py-3 text-center whitespace-nowrap">
                        ${statusBadge}
                    </td>
                    <td class="px-4 py-3 whitespace-nowrap">
                        <div class="font-bold text-slate-800 flex items-center gap-1.5"><i class="fa-regular fa-calendar text-slate-400 text-xs"></i> ${fechaFormatted}</div>
                        <div class="text-xs text-slate-500 font-medium flex items-center gap-1.5 mt-0.5"><i class="fa-regular fa-clock text-slate-400 text-xs"></i> ${par.hora || '--:--'}</div>
                    </td>
                    <td class="px-4 py-3 whitespace-nowrap">
                        <div class="flex items-center gap-2">
                            <div class="flex items-center gap-1.5 ${par.esLocal !== false ? 'text-slate-900 font-extrabold' : 'text-slate-600 font-medium'}">
                                ${eqIzdaSm}
                                <span class="truncate max-w-[130px] sm:max-w-[170px]" title="${eqIzdaNm}">${eqIzdaNm}</span>
                            </div>
                            <span class="text-xs font-bold text-slate-400 px-0.5">vs</span>
                            <div class="flex items-center gap-1.5 ${par.esLocal === false ? 'text-slate-900 font-extrabold' : 'text-slate-600 font-medium'}">
                                ${eqDchaSm}
                                <span class="truncate max-w-[130px] sm:max-w-[170px]" title="${eqDchaNm}">${eqDchaNm}</span>
                            </div>
                        </div>
                    </td>
                    <td class="px-4 py-3 text-center whitespace-nowrap">
                        ${par.resultado ? `<span class="inline-block px-2.5 py-1 bg-blue-50 text-blue-700 font-black rounded-lg border border-blue-200 text-sm">${par.resultado}</span>` : `<span class="text-slate-300 font-bold text-xs">-</span>`}
                    </td>
                    <td class="px-4 py-3 whitespace-nowrap">
                        <div>
                            ${par.esLocal !== false ? '<span class="inline-flex items-center text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded"><i class="fa-solid fa-house text-[10px] mr-1"></i> Local</span>' : '<span class="inline-flex items-center text-[11px] font-bold text-purple-700 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded"><i class="fa-solid fa-bus text-[10px] mr-1"></i> Visitante</span>'}
                        </div>
                        ${par.lugar ? `<div class="text-xs text-slate-500 truncate max-w-[160px] mt-0.5" title="${par.lugar}"><i class="fa-solid fa-location-dot text-slate-400 mr-1 text-[10px]"></i>${par.lugar}</div>` : ''}
                    </td>
                    <td class="px-4 py-3 text-center whitespace-nowrap">
                        <div class="inline-flex items-center justify-center gap-3 text-xs text-slate-600 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
                            <span title="Convocados" class="flex items-center gap-1"><i class="fa-solid fa-clipboard-user text-amber-500"></i> <b>${numConvocados}</b></span>
                            <span class="text-slate-300">|</span>
                            <span title="Titulares" class="flex items-center gap-1"><i class="fa-solid fa-users text-rose-500"></i> <b>${numTitulares}</b></span>
                        </div>
                    </td>
                    <td class="px-4 py-3 text-right whitespace-nowrap">
                        <div class="flex items-center justify-end gap-1.5">
                            <button class="btn-play-par w-8 h-8 ${actionColorClass} text-white rounded-lg transition-colors shadow-sm flex items-center justify-center text-xs" data-id="${par.id}" title="${actionTitle}">
                                ${actionIcon}
                            </button>
                            ${isFinalizadoMatch ? `<button class="btn-stats-par w-8 h-8 bg-purple-500 hover:bg-purple-600 text-white rounded-lg transition-colors shadow-sm flex items-center justify-center text-xs" data-id="${par.id}" title="Estadísticas"><i class="fa-solid fa-chart-simple"></i></button>` : ''}
                            <button class="require-editor btn-edit-par w-8 h-8 bg-white hover:bg-slate-100 text-blue-600 rounded-lg border border-slate-200 shadow-sm transition-colors flex items-center justify-center text-xs" data-id="${par.id}" title="Editar"><i class="fa-solid fa-pen"></i></button>
                            <button class="require-editor btn-del-par w-8 h-8 bg-white hover:bg-red-50 text-red-600 rounded-lg border border-slate-200 shadow-sm transition-colors flex items-center justify-center text-xs" data-id="${par.id}" title="Eliminar"><i class="fa-solid fa-trash"></i></button>
                        </div>
                    </td>
                `;

                bindPartidoEvents(tr, par, isFinalizadoMatch);
                tbody.appendChild(tr);
            } catch(errPar) {
                console.error("Error al renderizar fila de partido:", par, errPar);
            }
        });

    } else {
        // CARDS MODE
        contenedor.className = 'space-y-4 flex-1 overflow-y-auto overflow-x-hidden pb-6 px-3 -mx-3';
        contenedor.innerHTML = '';

        partidosToShow.forEach(par => {
            try {
                const horaStr = par.hora || '00:00';
                const fechaStr = par.fecha || '';
                const fechaValida = fechaStr ? new Date(`${fechaStr}T${horaStr}`) : null;
                const isPast = fechaValida ? fechaValida < ahora : false;
                const isToday = fechaStr === hoyStr;
                const isNext = par.id === idProximo;

                const isFinalizadoMatch = par.cronometro?.periodo === 'Finalizado' || (isPast && !isToday);

                let actionIcon = '<i class="fa-solid fa-play ml-0.5"></i>';
                let actionTitle = 'Jugar / Ver Directo';
                let actionColorClass = 'bg-emerald-500 hover:bg-emerald-600';

                let cardClasses = 'bg-white rounded-xl border p-5 mt-3 relative flex flex-col group transition-all duration-300 hover:shadow-md';
                let statusBadge = '';

                const statsBtn = isFinalizadoMatch ? `<button class="btn-stats-par w-8 h-8 bg-purple-500 hover:bg-purple-600 text-white rounded-full transition-colors shadow-sm focus:outline-none" data-id="${par.id}" title="Estadísticas"><i class="fa-solid fa-chart-simple"></i></button>` : '';

                if (isFinalizadoMatch) {
                    actionIcon = '<i class="fa-solid fa-clipboard-list"></i>';
                    actionTitle = 'Planilla Original';
                    actionColorClass = 'bg-blue-500 hover:bg-blue-600';
                }

                if (isPast && !isToday) {
                    cardClasses += ' grayscale opacity-70 border-slate-200';
                    statusBadge = '<span class="absolute -top-3 left-1/2 -translate-x-1/2 bg-slate-200 text-slate-500 text-[10px] font-bold px-3 py-1 rounded-full shadow-sm whitespace-nowrap z-30">FINALIZADO</span>';
                } else if (isNext) {
                    cardClasses += ' border-amber-400 shadow-amber-100 shadow-lg relative z-10 ring-2 ring-amber-400';
                    statusBadge = '<span class="absolute -top-3 left-1/2 -translate-x-1/2 bg-amber-500 text-white text-[10px] font-bold px-3 py-1 rounded-full shadow-sm whitespace-nowrap z-30">PRÓXIMO PARTIDO</span>';
                } else if (isToday) {
                    cardClasses += ' border-blue-400 shadow-blue-100 shadow-md';
                    statusBadge = '<span class="absolute -top-3 left-1/2 -translate-x-1/2 bg-blue-500 text-white text-[10px] font-bold px-3 py-1 rounded-full shadow-sm whitespace-nowrap z-30">HOY</span>';
                } else {
                    cardClasses += ' border-slate-200';
                }

                const escudoLocal = equipoActual?.escudo ? `<img src="${equipoActual.escudo}" class="w-12 h-12 object-contain" alt="Local">` : `<div class="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400"><i class="fa-solid fa-shield"></i></div>`;
                const escudoRivalImg = par.escudoRival ? `<img src="${par.escudoRival}" class="w-12 h-12 object-contain" alt="Rival">` : `<div class="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400"><i class="fa-solid fa-shield"></i></div>`;

                const nomLocal = equipoActual?.nombre || 'Mi Equipo';
                const nomRival = par.rival || 'Rival';

                let equipoIzquierdaEscudo, equipoIzquierdaNombre;
                let equipoDerechaEscudo, equipoDerechaNombre;

                // Si esLocal es false (visitante), Rival va a la izquierda y Mi Equipo a la derecha
                if (par.esLocal === false) {
                    equipoIzquierdaEscudo = escudoRivalImg;
                    equipoIzquierdaNombre = nomRival;
                    equipoDerechaEscudo = escudoLocal;
                    equipoDerechaNombre = nomLocal;
                } else {
                    equipoIzquierdaEscudo = escudoLocal;
                    equipoIzquierdaNombre = nomLocal;
                    equipoDerechaEscudo = escudoRivalImg;
                    equipoDerechaNombre = nomRival;
                }

                let fechaFormatted = '-';
                if (par.fecha) {
                    if (par.fecha.includes('-')) {
                        fechaFormatted = par.fecha.split('-').reverse().join('/');
                    } else {
                        fechaFormatted = par.fecha;
                    }
                }

                const numConvocados = Array.isArray(par.convocados) ? par.convocados.length : 0;
                const numTitulares = Array.isArray(par.titulares) ? par.titulares.length : 0;

                const card = document.createElement('div');
                card.className = cardClasses;
                card.innerHTML = `
                    ${statusBadge}
                    <div class="absolute top-2 left-2 flex gap-1 z-20">
                        <button class="btn-play-par w-8 h-8 ${actionColorClass} text-white rounded-full transition-colors shadow-sm focus:outline-none" data-id="${par.id}" title="${actionTitle}">${actionIcon}</button>
                        ${statsBtn}
                    </div>
                    <div class="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-all duration-300 z-20">
                        <button class="require-editor btn-edit-par w-8 h-8 bg-blue-50 hover:bg-blue-100 text-blue-500 rounded-full transition-colors" data-id="${par.id}" title="Editar Partido"><i class="fa-solid fa-pen"></i></button>
                        <button class="require-editor btn-del-par w-8 h-8 bg-red-50 hover:bg-red-100 text-red-500 rounded-full transition-colors" data-id="${par.id}" title="Eliminar Partido"><i class="fa-solid fa-trash"></i></button>
                    </div>

                    <div class="text-center font-bold text-slate-500 mb-4 mt-2 text-sm flex justify-center items-center gap-2">
                        <i class="fa-regular fa-calendar"></i> ${fechaFormatted} &nbsp;|&nbsp; <i class="fa-regular fa-clock"></i> ${par.hora || '--:--'}
                    </div>

                    <div class="flex items-center justify-between mb-4">
                        <div class="flex flex-col items-center flex-1 w-1/3">
                            ${equipoIzquierdaEscudo}
                            <span class="font-bold text-slate-800 text-sm mt-2 text-center line-clamp-1 w-full">${equipoIzquierdaNombre}</span>
                        </div>
                        <div class="font-black text-xl flex-shrink-0 px-4 ${par.resultado ? 'text-blue-600 bg-blue-50 py-1 rounded-lg' : 'text-slate-300'}">${par.resultado || 'VS'}</div>
                        <div class="flex flex-col items-center flex-1 w-1/3">
                            ${equipoDerechaEscudo}
                            <span class="font-bold text-slate-800 text-sm mt-2 text-center line-clamp-1 w-full">${equipoDerechaNombre}</span>
                        </div>
                    </div>

                    ${par.lugar ? `<div class="text-xs text-slate-500 text-center mb-1"><i class="fa-solid fa-location-dot mr-1"></i> ${par.lugar}</div>` : ''}
                    ${par.comentarios ? `<div class="text-xs text-amber-600 bg-amber-50 p-2 rounded text-center mt-2 mx-4">${par.comentarios}</div>` : ''}

                    <div class="mt-4 pt-3 border-t text-xs text-slate-500 flex justify-around">
                        <span><i class="fa-solid fa-clipboard-user border rounded p-1 mb-1 bg-slate-50"></i> Conv: <b>${numConvocados}</b></span>
                        <span><i class="fa-solid fa-users border rounded p-1 mb-1 bg-slate-50"></i> Tit: <b>${numTitulares}</b></span>
                    </div>
                `;

                bindPartidoEvents(card, par, isFinalizadoMatch);
                contenedor.appendChild(card);
            } catch(errPar) {
                console.error("Error al renderizar tarjeta de partido:", par, errPar);
            }
        });
    }
}
