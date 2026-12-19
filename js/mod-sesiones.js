import { db, collection, addDoc, onSnapshot, deleteDoc, doc, updateDoc, query, where, auth } from './firebase-config.js';
import { mostrarNotificacion, bindModal, confirmarAccion } from './ui.js';
import { todosLosEjercicios } from './mod-ejercicios.js';
import { todosLosJugadores, equipoIdActivo } from './mod-jugadores.js';
import { todosLosEquipos } from './mod-equipos.js';
import { exportarSesionPDF } from './components/pdf-sesion.js';
import { ejerciciosApi } from './api/ejercicios.api.js';

export let todasLasSesiones = [];
let unsubSesiones = null;
let viewModeSesiones = localStorage.getItem('sesionesViewMode') || 'cards';
let sesionesEventsBound = false;
const contenedor = document.getElementById('lista-sesiones-container');

const filtrosSesiones = {
    search: '',
    desde: '',
    hasta: '',
    etiqueta: ''
};

function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function normalizeText(str) {
    return String(str ?? '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

function parseEtiquetasInput(raw) {
    const seen = new Set();
    const out = [];
    String(raw || '')
        .split(',')
        .forEach(part => {
            const clean = part.trim().replace(/^#+/, '').trim().slice(0, 28);
            if (!clean) return;
            const key = normalizeText(clean);
            if (!key || seen.has(key)) return;
            seen.add(key);
            out.push(clean);
        });
    return out.slice(0, 10);
}

function obtenerEtiquetasSesion(ses) {
    if (Array.isArray(ses?.etiquetas)) return ses.etiquetas.filter(Boolean);
    if (typeof ses?.etiquetas === 'string') return parseEtiquetasInput(ses.etiquetas);
    return [];
}

function obtenerEquiposDestinoDisponibles() {
    const uid = auth.currentUser?.uid;
    if (!uid) return [];
    return todosLosEquipos.filter(eq => {
        if (!Array.isArray(eq.miembros) || !eq.miembros.includes(uid)) return false;
        const rol = eq.roles?.[uid];
        return rol === 'admin' || rol === 'editor';
    });
}

function actualizarVisibilidadCopiarEjercicios() {
    const select = document.getElementById('input-sesion-equipo-destino');
    const wrapCopiar = document.getElementById('wrap-sesion-copiar-ejercicios');
    if (!select || !wrapCopiar) return;
    const esOtroEquipo = Boolean(select.value && select.value !== equipoIdActivo);
    wrapCopiar.classList.toggle('hidden', !esOtroEquipo);
}

function configurarSelectorEquipoDestinoSesion(duplicar = false) {
    const wrap = document.getElementById('wrap-sesion-equipo-destino');
    const select = document.getElementById('input-sesion-equipo-destino');
    const chkCopiar = document.getElementById('chk-sesion-copiar-ejercicios');
    if (!wrap || !select) return;

    if (!duplicar) {
        wrap.classList.add('hidden');
        select.innerHTML = '';
        actualizarVisibilidadCopiarEjercicios();
        return;
    }

    const equiposDisponibles = obtenerEquiposDestinoDisponibles();
    const otrosEquipos = equiposDisponibles.filter(eq => eq.id !== equipoIdActivo);

    if (otrosEquipos.length === 0) {
        wrap.classList.add('hidden');
        select.innerHTML = '';
        actualizarVisibilidadCopiarEjercicios();
        return;
    }

    const equipoActual = equiposDisponibles.find(eq => eq.id === equipoIdActivo);
    const ordenados = equipoActual ? [equipoActual, ...otrosEquipos] : otrosEquipos;

    select.innerHTML = ordenados.map(eq => {
        const sufijo = eq.modalidad ? ` · ${eq.modalidad}` : '';
        const prefijo = eq.id === equipoIdActivo ? 'Equipo actual: ' : '';
        return `<option value="${escapeHtml(eq.id)}">${escapeHtml(`${prefijo}${eq.nombre || 'Equipo'}${sufijo}`)}</option>`;
    }).join('');

    if (equipoActual) select.value = equipoActual.id;
    if (chkCopiar) chkCopiar.checked = true;
    wrap.classList.remove('hidden');
    actualizarVisibilidadCopiarEjercicios();
}

function poblarFiltroEtiquetasSesiones() {
    const sel = document.getElementById('filter-ses-etiqueta');
    if (!sel) return;
    const prev = filtrosSesiones.etiqueta || sel.value || '';
    const tagMap = new Map();
    todasLasSesiones.forEach(ses => {
        obtenerEtiquetasSesion(ses).forEach(tag => {
            const key = normalizeText(tag);
            if (key && !tagMap.has(key)) tagMap.set(key, tag);
        });
    });

    const sorted = Array.from(tagMap.entries()).sort((a, b) => a[1].localeCompare(b[1], 'es'));
    sel.innerHTML = '<option value="">Etiqueta: Todas</option>';
    sorted.forEach(([key, label]) => {
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = `#${label}`;
        sel.appendChild(opt);
    });
    if (prev && Array.from(sel.options).some(o => o.value === prev)) {
        sel.value = prev;
    } else {
        sel.value = '';
        filtrosSesiones.etiqueta = '';
    }
}

function hayFiltrosSesionesActivos() {
    return Object.values(filtrosSesiones).some(v => String(v || '').trim() !== '');
}

function limpiarFiltrosSesiones() {
    filtrosSesiones.search = '';
    filtrosSesiones.desde = '';
    filtrosSesiones.hasta = '';
    filtrosSesiones.etiqueta = '';
    const setVal = (id, v = '') => { const el = document.getElementById(id); if (el) el.value = v; };
    setVal('filter-ses-search');
    setVal('filter-ses-desde');
    setVal('filter-ses-hasta');
    setVal('filter-ses-etiqueta');
    dibujarSesiones();
}

function obtenerSesionesFiltradas() {
    const q = normalizeText(filtrosSesiones.search);
    const ejMap = new Map(todosLosEjercicios.map(e => [e.id, e]));

    return todasLasSesiones.filter(ses => {
        if (filtrosSesiones.desde && (!ses.fecha || ses.fecha < filtrosSesiones.desde)) return false;
        if (filtrosSesiones.hasta && (!ses.fecha || ses.fecha > filtrosSesiones.hasta)) return false;

        const tags = obtenerEtiquetasSesion(ses);
        if (filtrosSesiones.etiqueta) {
            if (!tags.some(t => normalizeText(t) === filtrosSesiones.etiqueta)) return false;
        }

        if (q) {
            const ejTexto = (Array.isArray(ses.ejercicios) ? ses.ejercicios : [])
                .map(id => {
                    const ej = ejMap.get(id);
                    if (!ej) return '';
                    const ejTags = Array.isArray(ej.etiquetas) ? ej.etiquetas.join(' ') : '';
                    return `${ej.nombre || ''} ${ej.categoria || ''} ${ejTags}`;
                })
                .join(' ');
            const haystack = normalizeText([
                ses.objetivo,
                ses.descripcion,
                ses.fecha,
                tags.join(' '),
                ejTexto
            ].join(' '));
            if (!haystack.includes(q)) return false;
        }

        return true;
    });
}

function filtrarEjerciciosEnModalSesion() {
    const input = document.getElementById('sesion-buscar-ejercicio');
    const q = normalizeText(input?.value || '');
    document.querySelectorAll('#sesion-ejercicios-list .sesion-ej-row').forEach(row => {
        if (!q) {
            row.classList.remove('hidden');
            return;
        }
        const hay = row.getAttribute('data-search') || '';
        row.classList.toggle('hidden', !hay.includes(q));
    });
}

function obtenerTiempoBaseEjercicio(ej) {
    return Math.max(0, parseInt(ej?.duracion, 10) || 0);
}

function obtenerTiempoEjercicioEnSesion(ses, ej) {
    const custom = ses?.tiemposEjercicios?.[ej?.id];
    if (custom !== undefined && custom !== null && custom !== '' && Number.isFinite(Number(custom))) {
        return Math.max(0, parseInt(custom, 10));
    }
    return obtenerTiempoBaseEjercicio(ej);
}

function calcularDuracionTotalSesion(ses) {
    const ejMap = new Map(todosLosEjercicios.map(e => [e.id, e]));
    const lista = Array.isArray(ses?.ejercicios) ? ses.ejercicios : [];
    if (lista.length === 0) return 0;
    let total = 0;
    let resolvedAny = false;
    lista.forEach(id => {
        const ej = ejMap.get(id);
        if (ej) {
            resolvedAny = true;
            total += obtenerTiempoEjercicioEnSesion(ses, ej);
        } else if (ses?.tiemposEjercicios?.[id] !== undefined) {
            resolvedAny = true;
            total += Math.max(0, parseInt(ses.tiemposEjercicios[id], 10) || 0);
        }
    });
    if (!resolvedAny && typeof ses?.duracionTotal === 'number') {
        return Math.max(0, ses.duracionTotal);
    }
    return total;
}

function actualizarTiempoTotalModal() {
    const totalEl = document.getElementById('sesion-tiempo-total');
    if (!totalEl) return;
    let total = 0;
    document.querySelectorAll('#sesion-ejercicios-list .chk-ej:checked').forEach(cb => {
        const input = document.querySelector(`#sesion-ejercicios-list .input-ej-tiempo[data-ej-id="${cb.value}"]`);
        const mins = input ? (Math.max(0, parseInt(input.value, 10) || 0)) : 0;
        total += mins;
    });
    totalEl.textContent = `Total sesión: ${total} min`;
}

function recogerEjerciciosYTiemposModal() {
    const ejercicios = [];
    const tiemposEjercicios = {};
    let duracionTotal = 0;
    document.querySelectorAll('#sesion-ejercicios-list .chk-ej:checked').forEach(cb => {
        const id = cb.value;
        const input = document.querySelector(`#sesion-ejercicios-list .input-ej-tiempo[data-ej-id="${id}"]`);
        const mins = input ? Math.max(0, parseInt(input.value, 10) || 0) : 0;
        ejercicios.push(id);
        tiemposEjercicios[id] = mins;
        duracionTotal += mins;
    });
    return { ejercicios, tiemposEjercicios, duracionTotal };
}

function renderListaEjerciciosSesion(seleccionados = [], tiemposGuardados = {}) {
    const listEl = document.getElementById('sesion-ejercicios-list');
    if (!listEl) return;

    if (todosLosEjercicios.length === 0) {
        listEl.innerHTML = '<p class="text-sm text-slate-500 col-span-full">No hay ejercicios creados en este equipo.</p>';
        actualizarTiempoTotalModal();
        return;
    }

    const selSet = new Set(seleccionados || []);
    listEl.innerHTML = todosLosEjercicios.map(ej => {
        const checked = selSet.has(ej.id);
        const baseMin = obtenerTiempoBaseEjercicio(ej);
        const rawGuardado = tiemposGuardados?.[ej.id];
        const valorMin = (checked && rawGuardado !== undefined && rawGuardado !== null && rawGuardado !== '' && Number.isFinite(Number(rawGuardado)))
            ? Math.max(0, parseInt(rawGuardado, 10))
            : baseMin;

        const tagsEj = Array.isArray(ej.etiquetas) ? ej.etiquetas.join(' ') : '';
        const searchKey = normalizeText(`${ej.nombre || ''} ${ej.categoria || ''} ${tagsEj}`);

        return `
            <div class="sesion-ej-row flex items-center justify-between gap-2 p-2 rounded-lg border transition-colors ${checked ? 'bg-purple-50/70 border-purple-300' : 'bg-white border-slate-200'}" data-search="${escapeHtml(searchKey)}">
                <label class="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                    <input type="checkbox" value="${ej.id}" class="chk-ej rounded text-purple-600 focus:ring-purple-500 shrink-0" ${checked ? 'checked' : ''}>
                    <div class="min-w-0">
                        <div class="text-sm font-medium text-slate-800 truncate" title="${escapeHtml(ej.nombre)}">${escapeHtml(ej.nombre)}</div>
                        <div class="text-[11px] text-slate-500 truncate">${escapeHtml(ej.categoria || 'Táctico')} · ${baseMin} min</div>
                    </div>
                </label>
                <div class="flex items-center gap-1 shrink-0">
                    <input type="number" min="0" step="1" data-ej-id="${ej.id}" value="${valorMin}" class="input-ej-tiempo w-16 px-2 py-1 border border-slate-300 rounded text-xs font-bold text-right text-slate-800 bg-white focus:outline-none focus:ring-1 focus:ring-purple-500 disabled:bg-slate-100 disabled:text-slate-400" title="Minutos para este ejercicio en esta sesión" ${checked ? '' : 'disabled'}>
                    <span class="text-[11px] text-slate-500 font-medium">min</span>
                </div>
            </div>
        `;
    }).join('');

    filtrarEjerciciosEnModalSesion();
    actualizarTiempoTotalModal();
}

function actualizarResumenAsistenciaModal() {
    const resumenEl = document.getElementById('sesion-asistencia-resumen');
    if (!resumenEl) return;
    const totalElegibles = document.querySelectorAll('#sesion-jugadores-list .chk-jug').length;
    const marcados = document.querySelectorAll('#sesion-jugadores-list .chk-jug:checked').length;
    const totalLesionados = document.querySelectorAll('#sesion-jugadores-list .chk-jug-lesionado').length;

    const textoLes = totalLesionados > 0
        ? ` · ${totalLesionados} ${totalLesionados === 1 ? 'lesionado' : 'lesionados'}`
        : '';
    resumenEl.textContent = `${marcados} / ${totalElegibles} elegibles${textoLes}`;
}

function recogerAsistenciaModal() {
    const lesionadosIds = new Set(
        todosLosJugadores
            .filter(j => j.equipoId === equipoIdActivo && j.estado === 'Lesionado')
            .map(j => j.id)
    );
    return Array.from(document.querySelectorAll('#sesion-jugadores-list .chk-jug:checked'))
        .map(cb => cb.value)
        .filter(id => !lesionadosIds.has(id));
}

function renderListaAsistenciaSesion(asistenciaGuardada = null) {
    const listEl = document.getElementById('sesion-jugadores-list');
    if (!listEl) return;

    const jugadoresEquipo = todosLosJugadores
        .filter(j => j.equipoId === equipoIdActivo)
        .sort((a, b) => (parseInt(a.dorsal, 10) || 0) - (parseInt(b.dorsal, 10) || 0));

    if (jugadoresEquipo.length === 0) {
        listEl.innerHTML = '<p class="text-sm text-slate-500">No hay jugadores en este equipo.</p>';
        actualizarResumenAsistenciaModal();
        return;
    }

    const esNueva = asistenciaGuardada === null;
    const asistenciaSet = new Set(Array.isArray(asistenciaGuardada) ? asistenciaGuardada : []);
    const elegibles = [];
    const lesionados = [];

    jugadoresEquipo.forEach(jug => {
        if (jug.estado === 'Lesionado') lesionados.push(jug);
        else elegibles.push(jug);
    });

    const elegiblesHtml = elegibles.length > 0
        ? `<div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            ${elegibles.map(jug => {
                const checked = esNueva ? true : asistenciaSet.has(jug.id);
                const tocadoBadge = jug.estado === 'Tocado'
                    ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-semibold shrink-0">Tocado</span>'
                    : '';
                return `
                    <label class="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-purple-50/40 cursor-pointer text-xs sm:text-sm transition-colors">
                        <span class="flex items-center gap-2 min-w-0">
                            <input type="checkbox" value="${escapeHtml(jug.id)}" class="chk-jug rounded text-purple-600 focus:ring-purple-500 shrink-0" ${checked ? 'checked' : ''}>
                            <span class="truncate text-slate-800 font-medium">#${escapeHtml(jug.dorsal ?? '-')} ${escapeHtml(jug.nombre)}</span>
                        </span>
                        ${tocadoBadge}
                    </label>
                `;
            }).join('')}
        </div>`
        : '<p class="text-xs text-slate-500 italic">No hay jugadores disponibles (todos están lesionados).</p>';

    const lesionadosHtml = lesionados.length > 0
        ? `<div class="pt-2.5 border-t border-slate-200">
            <div class="text-[11px] font-bold uppercase tracking-wider text-rose-600 flex items-center gap-1.5 mb-2">
                <i class="fa-solid fa-truck-medical text-[10px]"></i>
                <span>Lesionados — no participan (${lesionados.length})</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                ${lesionados.map(jug => `
                    <label class="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-100 opacity-65 cursor-not-allowed text-xs sm:text-sm" title="Jugador lesionado: no elegible para sesiones">
                        <span class="flex items-center gap-2 min-w-0">
                            <input type="checkbox" value="${escapeHtml(jug.id)}" disabled class="chk-jug-lesionado rounded text-slate-400 cursor-not-allowed shrink-0">
                            <span class="truncate text-slate-500 line-through">#${escapeHtml(jug.dorsal ?? '-')} ${escapeHtml(jug.nombre)}</span>
                        </span>
                        <span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold shrink-0">Lesionado</span>
                    </label>
                `).join('')}
            </div>
        </div>`
        : '';

    listEl.innerHTML = elegiblesHtml + lesionadosHtml;
    actualizarResumenAsistenciaModal();
}

export function initSesiones() {
    if (!auth.currentUser) return;

    const btnViewCards = document.getElementById('btn-sesiones-view-cards');
    const btnViewList = document.getElementById('btn-sesiones-view-list');

    const updateViewButtons = () => {
        if (!btnViewCards || !btnViewList) return;
        if (viewModeSesiones === 'cards') {
            btnViewCards.className = 'flex-1 sm:flex-none px-3 py-1.5 bg-white shadow-sm text-slate-800 rounded-md text-sm font-medium transition-all';
            btnViewList.className = 'flex-1 sm:flex-none px-3 py-1.5 text-slate-500 hover:text-slate-700 rounded-md text-sm font-medium transition-all';
        } else {
            btnViewList.className = 'flex-1 sm:flex-none px-3 py-1.5 bg-white shadow-sm text-slate-800 rounded-md text-sm font-medium transition-all';
            btnViewCards.className = 'flex-1 sm:flex-none px-3 py-1.5 text-slate-500 hover:text-slate-700 rounded-md text-sm font-medium transition-all';
        }
    };

    updateViewButtons();

    if (sesionesEventsBound) return;
    sesionesEventsBound = true;

    if (btnViewCards) {
        btnViewCards.addEventListener('click', () => {
            viewModeSesiones = 'cards';
            localStorage.setItem('sesionesViewMode', 'cards');
            updateViewButtons();
            dibujarSesiones();
        });
    }

    if (btnViewList) {
        btnViewList.addEventListener('click', () => {
            viewModeSesiones = 'list';
            localStorage.setItem('sesionesViewMode', 'list');
            updateViewButtons();
            dibujarSesiones();
        });
    }
    
    // The subscription will be handled dynamically in renderizarSesiones()
    
    const bindSesFilter = (id, key, evt = 'input') => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener(evt, () => {
            filtrosSesiones[key] = el.value;
            dibujarSesiones();
        });
    };
    bindSesFilter('filter-ses-search', 'search', 'input');
    bindSesFilter('filter-ses-desde', 'desde', 'change');
    bindSesFilter('filter-ses-hasta', 'hasta', 'change');
    bindSesFilter('filter-ses-etiqueta', 'etiqueta', 'change');
    document.getElementById('btn-ses-clear-filters')?.addEventListener('click', limpiarFiltrosSesiones);
    document.getElementById('sesion-buscar-ejercicio')?.addEventListener('input', filtrarEjerciciosEnModalSesion);
    document.getElementById('input-sesion-equipo-destino')?.addEventListener('change', actualizarVisibilidadCopiarEjercicios);

    const prepSesion = () => {
        const form = document.getElementById('form-sesion');
        if (!form.dataset.editId && form.dataset.mode !== 'duplicate') {
            const searchEj = document.getElementById('sesion-buscar-ejercicio');
            if (searchEj) searchEj.value = '';
            const inputEtiq = document.getElementById('input-sesion-etiquetas');
            if (inputEtiq) inputEtiq.value = '';
            configurarSelectorEquipoDestinoSesion(false);
            renderListaEjerciciosSesion([], {});
            renderListaAsistenciaSesion(null);

            document.getElementById('input-sesion-fecha').value = new Date().toISOString().split('T')[0];
            document.querySelector('#modal-sesion h3').innerText = "Planificar Sesión";
        }
    };

    const jugadoresListEl = document.getElementById('sesion-jugadores-list');
    if (jugadoresListEl) {
        jugadoresListEl.addEventListener('change', (e) => {
            if (e.target.closest('.chk-jug')) {
                actualizarResumenAsistenciaModal();
            }
        });
    }

    const ejerciciosListEl = document.getElementById('sesion-ejercicios-list');
    if (ejerciciosListEl) {
        ejerciciosListEl.addEventListener('change', (e) => {
            const chk = e.target.closest('.chk-ej');
            if (!chk) return;
            const row = chk.closest('.sesion-ej-row');
            const input = row ? row.querySelector('.input-ej-tiempo') : null;
            if (input) {
                input.disabled = !chk.checked;
            }
            if (row) {
                row.classList.toggle('bg-purple-50/70', chk.checked);
                row.classList.toggle('border-purple-300', chk.checked);
                row.classList.toggle('bg-white', !chk.checked);
                row.classList.toggle('border-slate-200', !chk.checked);
            }
            actualizarTiempoTotalModal();
        });

        ejerciciosListEl.addEventListener('input', (e) => {
            if (e.target.classList.contains('input-ej-tiempo')) {
                actualizarTiempoTotalModal();
            }
        });
    }

    const resetModalSesion = () => {
        const form = document.getElementById('form-sesion');
        if (form) {
            form.reset();
            delete form.dataset.editId;
            delete form.dataset.mode;
        }
        const searchEj = document.getElementById('sesion-buscar-ejercicio');
        if (searchEj) searchEj.value = '';
        configurarSelectorEquipoDestinoSesion(false);
    };

    const closeModSes = bindModal('modal-sesion', 'btn-open-modal-sesion', 'btn-close-modal-sesion', 'btn-cancel-modal-sesion', () => {
        resetModalSesion();
        prepSesion();
    }, resetModalSesion);

    document.getElementById('btn-open-modal-sesion').addEventListener('click', prepSesion);

    document.getElementById('btn-save-modal-sesion').addEventListener('click', async () => {
        if (!equipoIdActivo) {
            alert("Selecciona un equipo primero.");
            return;
        }

        const form = document.getElementById('form-sesion');
        const editId = form.dataset.editId;
        const esDuplicado = !editId && form.dataset.mode === 'duplicate';

        let equipoDestinoId = equipoIdActivo;
        if (esDuplicado) {
            const wrapDestino = document.getElementById('wrap-sesion-equipo-destino');
            const selectDestino = document.getElementById('input-sesion-equipo-destino');
            if (wrapDestino && !wrapDestino.classList.contains('hidden') && selectDestino?.value) {
                const equiposValidos = obtenerEquiposDestinoDisponibles();
                if (equiposValidos.some(eq => eq.id === selectDestino.value)) {
                    equipoDestinoId = selectDestino.value;
                }
            }
        }

        const { ejercicios, tiemposEjercicios, duracionTotal } = recogerEjerciciosYTiemposModal();
        const fechaVal = document.getElementById('input-sesion-fecha').value;
        if (!fechaVal) return alert("Falta fecha");

        const btnSave = document.getElementById('btn-save-modal-sesion');
        const textoOriginal = btnSave ? btnSave.innerText : 'Guardar';
        const copiaAOtroEquipo = esDuplicado && equipoDestinoId !== equipoIdActivo;

        try {
            if (btnSave) {
                btnSave.disabled = true;
                btnSave.innerText = copiaAOtroEquipo ? 'Copiando...' : 'Guardando...';
            }

            let ejerciciosFinales = ejercicios;
            let tiemposFinales = tiemposEjercicios;
            let duracionFinal = duracionTotal;
            let ejerciciosClonados = 0;

            if (copiaAOtroEquipo) {
                const copiarEjercicios = document.getElementById('chk-sesion-copiar-ejercicios')?.checked !== false;
                if (copiarEjercicios && ejercicios.length > 0) {
                    const ejMap = new Map(todosLosEjercicios.map(e => [e.id, e]));
                    ejerciciosFinales = [];
                    tiemposFinales = {};
                    duracionFinal = 0;

                    for (const oldId of ejercicios) {
                        const orig = ejMap.get(oldId);
                        if (!orig) continue;
                        const { id: _ignoreId, ...restoEj } = orig;
                        const nuevoEjPayload = {
                            ...restoEj,
                            equipoId: equipoDestinoId
                        };
                        if (auth.currentUser?.uid) {
                            nuevoEjPayload.ownerId = auth.currentUser.uid;
                        }
                        const refNuevo = await ejerciciosApi.crear(nuevoEjPayload);
                        const mins = tiemposEjercicios[oldId] !== undefined ? tiemposEjercicios[oldId] : obtenerTiempoBaseEjercicio(orig);
                        ejerciciosFinales.push(refNuevo.id);
                        tiemposFinales[refNuevo.id] = mins;
                        duracionFinal += Math.max(0, parseInt(mins, 10) || 0);
                        ejerciciosClonados++;
                    }
                } else {
                    ejerciciosFinales = [];
                    tiemposFinales = {};
                    duracionFinal = 0;
                }
            }

            const data = {
                fecha: fechaVal,
                objetivo: document.getElementById('input-sesion-objetivo').value,
                etiquetas: parseEtiquetasInput(document.getElementById('input-sesion-etiquetas')?.value),
                descripcion: document.getElementById('input-sesion-descripcion').value,
                ejercicios: ejerciciosFinales,
                tiemposEjercicios: tiemposFinales,
                duracionTotal: duracionFinal,
                asistencia: copiaAOtroEquipo ? [] : recogerAsistenciaModal(),
                equipoId: equipoDestinoId
            };

            if (editId) {
                await updateDoc(doc(db, 'sesiones', editId), data);
                mostrarNotificacion("Sesión actualizada");
            } else {
                if (!auth.currentUser) throw new Error("No autenticado");
                await addDoc(collection(db, 'sesiones'), data);
                if (copiaAOtroEquipo) {
                    const eqDest = todosLosEquipos.find(eq => eq.id === equipoDestinoId);
                    const sufEj = ejerciciosClonados > 0
                        ? ` (${ejerciciosClonados} ${ejerciciosClonados === 1 ? 'ejercicio copiado' : 'ejercicios copiados'})`
                        : '';
                    mostrarNotificacion(`Sesión copiada a «${eqDest?.nombre || 'otro equipo'}»${sufEj}`);
                } else {
                    mostrarNotificacion(esDuplicado ? "Sesión duplicada con éxito" : "Sesión guardada");
                }
            }
            closeModSes();
        } catch (e) {
            console.error(e);
            mostrarNotificacion("Error al guardar la sesión", true);
        } finally {
            if (btnSave) {
                btnSave.disabled = false;
                btnSave.innerText = textoOriginal;
            }
        }
    });

    const btnExportModalPdf = document.getElementById('btn-export-sesion-pdf-modal');
    if (btnExportModalPdf) {
        btnExportModalPdf.addEventListener('click', async () => {
            const { ejercicios, tiemposEjercicios, duracionTotal } = recogerEjerciciosYTiemposModal();
            const sesionSnapshot = {
                fecha: document.getElementById('input-sesion-fecha').value || new Date().toISOString().split('T')[0],
                objetivo: document.getElementById('input-sesion-objetivo').value.trim() || 'Sesión de entrenamiento',
                descripcion: document.getElementById('input-sesion-descripcion').value || '',
                ejercicios,
                tiemposEjercicios,
                duracionTotal,
                asistencia: recogerAsistenciaModal()
            };
            const equipoNombre = todosLosEquipos.find(eq => eq.id === equipoIdActivo)?.nombre || '';
            await exportarSesionPDF({
                sesion: sesionSnapshot,
                todosLosEjercicios,
                todosLosJugadores,
                equipoNombre,
                triggerBtn: btnExportModalPdf
            });
        });
    }
}

export function renderizarSesiones() {
    const msgNoEquipo = document.getElementById('msg-no-equipo-sesion');
    const btnAddSesion = document.getElementById('btn-open-modal-sesion');

    if (unsubSesiones) {
        unsubSesiones();
        unsubSesiones = null;
    }

    if (!equipoIdActivo) {
        todasLasSesiones = [];
        contenedor.classList.add('hidden');
        document.getElementById('sesiones-filtros-bar')?.classList.add('hidden');
        if (msgNoEquipo) msgNoEquipo.classList.remove('hidden');
        if (btnAddSesion) btnAddSesion.disabled = true;
        
        const dashEntreno = document.getElementById('dash-proximo-entreno');
        if (dashEntreno) dashEntreno.innerText = "Sin planificar";
        document.dispatchEvent(new Event('sesionesActualizadas'));
        return;
    }
    
    if (auth.currentUser) {
        const q = query(collection(db, 'sesiones'), where('equipoId', '==', equipoIdActivo));
        unsubSesiones = onSnapshot(q, (snapshot) => {
            todasLasSesiones = [];
            snapshot.forEach((doc) => todasLasSesiones.push({ id: doc.id, ...doc.data() }));
            todasLasSesiones.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
            dibujarSesiones();
        }, (err) => { if(err.code !== 'permission-denied' || auth.currentUser) console.error(err); });
    }
}

function formatearFechaSesion(fecha) {
    if (!fecha) return '-';
    if (fecha.includes('-')) return fecha.split('-').reverse().join('/');
    return fecha;
}

function abrirModalSesion(ses, { duplicar = false } = {}) {
    const form = document.getElementById('form-sesion');
    const inputObj = document.getElementById('input-sesion-objetivo');
    const inputFecha = document.getElementById('input-sesion-fecha');
    const inputEtiq = document.getElementById('input-sesion-etiquetas');
    const searchEj = document.getElementById('sesion-buscar-ejercicio');
    if (searchEj) searchEj.value = '';

    inputFecha.value = duplicar ? new Date().toISOString().split('T')[0] : (ses.fecha || '');
    inputObj.value = duplicar ? `${(ses.objetivo || 'Sesión').trim()} (Copia)` : (ses.objetivo || '');
    if (inputEtiq) inputEtiq.value = obtenerEtiquetasSesion(ses).join(', ');
    document.getElementById('input-sesion-descripcion').value = ses.descripcion || '';

    renderListaEjerciciosSesion(ses.ejercicios || [], ses.tiemposEjercicios || {});
    renderListaAsistenciaSesion(duplicar ? (ses.asistencia || []) : (ses.asistencia || []));

    if (duplicar) {
        delete form.dataset.editId;
        form.dataset.mode = 'duplicate';
        document.querySelector('#modal-sesion h3').innerText = "Duplicar Sesión";
        configurarSelectorEquipoDestinoSesion(true);
    } else {
        form.dataset.editId = ses.id;
        delete form.dataset.mode;
        document.querySelector('#modal-sesion h3').innerText = "Editar Sesión";
        configurarSelectorEquipoDestinoSesion(false);
    }

    document.getElementById('modal-sesion').classList.remove('hidden');
    if (duplicar) {
        inputObj.focus();
        inputObj.select();
    }
}

function bindSesionEvents(el, ses) {
    el.querySelector('.btn-pdf-ses')?.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const btn = e.currentTarget;
        const equipoNombre = todosLosEquipos.find(eq => eq.id === equipoIdActivo)?.nombre || '';
        await exportarSesionPDF({
            sesion: ses,
            todosLosEjercicios,
            todosLosJugadores,
            equipoNombre,
            triggerBtn: btn
        });
    });

    el.querySelector('.btn-dup-ses')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        abrirModalSesion(ses, { duplicar: true });
    });

    el.querySelector('.btn-del-ses')?.addEventListener('click', async () => {
        if (await confirmarAccion('¿Eliminar sesión de forma permanente?')) {
            try {
                await deleteDoc(doc(db, 'sesiones', ses.id));
                mostrarNotificacion("Sesión eliminada");
            } catch(err) {
                mostrarNotificacion("Error al eliminar", true);
            }
        }
    });

    el.querySelector('.btn-edit-ses')?.addEventListener('click', () => {
        abrirModalSesion(ses, { duplicar: false });
    });

    el.querySelectorAll('.btn-filter-ses-tag').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const key = btn.getAttribute('data-tag') || '';
            filtrosSesiones.etiqueta = filtrosSesiones.etiqueta === key ? '' : key;
            const selTag = document.getElementById('filter-ses-etiqueta');
            if (selTag) selTag.value = filtrosSesiones.etiqueta;
            dibujarSesiones();
        });
    });
}

function dibujarSesiones() {
    const msgNoEquipo = document.getElementById('msg-no-equipo-sesion');
    const btnAddSesion = document.getElementById('btn-open-modal-sesion');
    const filtrosBar = document.getElementById('sesiones-filtros-bar');
    const countEl = document.getElementById('sesiones-filter-count');
    const clearBtn = document.getElementById('btn-ses-clear-filters');

    if (msgNoEquipo) msgNoEquipo.classList.add('hidden');
    if (btnAddSesion) btnAddSesion.disabled = false;
    if (filtrosBar) filtrosBar.classList.remove('hidden');

    const sesionesEquipo = todasLasSesiones;
    const dashEntreno = document.getElementById('dash-proximo-entreno');
    if (dashEntreno) dashEntreno.innerText = sesionesEquipo.length > 0 ? sesionesEquipo[0].fecha : "Sin planificar";
    document.dispatchEvent(new Event('sesionesActualizadas'));

    poblarFiltroEtiquetasSesiones();
    const filtradas = obtenerSesionesFiltradas();
    const filtrosActivos = hayFiltrosSesionesActivos();

    if (clearBtn) clearBtn.classList.toggle('hidden', !filtrosActivos);
    if (countEl) {
        countEl.textContent = filtrosActivos
            ? `${filtradas.length} / ${sesionesEquipo.length}`
            : `${sesionesEquipo.length} ${sesionesEquipo.length === 1 ? 'sesión' : 'sesiones'}`;
    }

    if (sesionesEquipo.length === 0) {
        contenedor.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6';
        contenedor.innerHTML = `<div class="col-span-full py-10 text-center text-slate-400">Sin sesiones planificadas para este equipo</div>`;
        return;
    }

    if (filtradas.length === 0) {
        contenedor.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6';
        contenedor.innerHTML = `<div class="col-span-full py-10 text-slate-400 text-center space-y-2">
            <i class="fa-solid fa-magnifying-glass text-2xl text-slate-300"></i>
            <p class="text-sm">Ninguna sesión coincide con los filtros aplicados.</p>
            <button type="button" id="btn-ses-empty-clear" class="mt-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors">Limpiar filtros</button>
        </div>`;
        contenedor.querySelector('#btn-ses-empty-clear')?.addEventListener('click', limpiarFiltrosSesiones);
        return;
    }

    const renderTagsSesHtml = (ses) => {
        const tags = obtenerEtiquetasSesion(ses);
        if (tags.length === 0) return '';
        return tags.map(t => {
            const key = normalizeText(t);
            const active = filtrosSesiones.etiqueta === key;
            return `<button type="button" class="btn-filter-ses-tag text-[10px] font-semibold px-1.5 py-0.5 rounded border transition-colors ${active ? 'bg-purple-600 text-white border-purple-600' : 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100'}" data-tag="${escapeHtml(key)}" title="Filtrar por #${escapeHtml(t)}">#${escapeHtml(t)}</button>`;
        }).join('');
    };

    if (viewModeSesiones === 'list') {
        contenedor.className = 'w-full overflow-x-auto pb-4';
        contenedor.innerHTML = `
            <div class="min-w-full inline-block align-middle">
                <div class="overflow-hidden border border-slate-200 rounded-xl shadow-sm bg-white">
                    <table class="min-w-full divide-y divide-slate-200 text-left text-sm text-slate-600">
                        <thead class="bg-slate-50 text-slate-700 uppercase text-[11px] font-bold tracking-wider">
                            <tr>
                                <th scope="col" class="px-4 py-3">Fecha</th>
                                <th scope="col" class="px-4 py-3">Objetivo / Descripción</th>
                                <th scope="col" class="px-4 py-3 text-center">Ejercicios</th>
                                <th scope="col" class="px-4 py-3 text-center">Duración</th>
                                <th scope="col" class="px-4 py-3 text-center">Asistencia</th>
                                <th scope="col" class="px-4 py-3 text-right">Acciones</th>
                            </tr>
                        </thead>
                        <tbody id="table-sesiones-body" class="divide-y divide-slate-100 bg-white"></tbody>
                    </table>
                </div>
            </div>
        `;

        const tbody = contenedor.querySelector('#table-sesiones-body');
        filtradas.forEach(ses => {
            const duracionTotal = calcularDuracionTotalSesion(ses);
            const tagsHtml = renderTagsSesHtml(ses);
            const tr = document.createElement('tr');
            tr.className = 'hover:bg-slate-50 transition-colors';
            tr.innerHTML = `
                <td class="px-4 py-3 whitespace-nowrap">
                    <div class="font-bold text-slate-800 flex items-center gap-1.5">
                        <i class="fa-regular fa-calendar text-slate-400 text-xs"></i> ${escapeHtml(formatearFechaSesion(ses.fecha))}
                    </div>
                </td>
                <td class="px-4 py-3">
                    <div class="font-bold text-slate-800 truncate max-w-[220px] sm:max-w-[320px]" title="${escapeHtml(ses.objetivo)}">${escapeHtml(ses.objetivo)}</div>
                    ${ses.descripcion ? `<div class="text-xs text-slate-500 truncate max-w-[220px] sm:max-w-[320px]" title="${escapeHtml(ses.descripcion)}">${escapeHtml(ses.descripcion)}</div>` : ''}
                    ${tagsHtml ? `<div class="flex flex-wrap gap-1 mt-1">${tagsHtml}</div>` : ''}
                </td>
                <td class="px-4 py-3 text-center whitespace-nowrap">
                    <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                        <i class="fa-solid fa-clipboard-list text-slate-400"></i> ${ses.ejercicios?.length || 0}
                    </span>
                </td>
                <td class="px-4 py-3 text-center whitespace-nowrap">
                    <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200">
                        <i class="fa-regular fa-clock"></i> ${duracionTotal}m
                    </span>
                </td>
                <td class="px-4 py-3 text-center whitespace-nowrap">
                    <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                        <i class="fa-solid fa-users text-slate-400"></i> ${ses.asistencia?.length || 0}
                    </span>
                </td>
                <td class="px-4 py-3 text-right whitespace-nowrap">
                    <div class="flex items-center justify-end gap-1.5">
                        <button type="button" class="btn-pdf-ses px-2.5 h-8 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 shadow-sm" title="Exportar sesión a PDF">
                            <i class="fa-solid fa-file-pdf"></i> PDF
                        </button>
                        <button type="button" class="require-editor btn-dup-ses w-8 h-8 bg-white hover:bg-blue-50 text-blue-600 rounded-lg border border-slate-200 shadow-sm transition-colors flex items-center justify-center text-xs" data-id="${ses.id}" title="Duplicar Sesión (incluso a otro equipo)">
                            <i class="fa-regular fa-copy"></i>
                        </button>
                        <button type="button" class="require-editor btn-edit-ses w-8 h-8 bg-white hover:bg-purple-50 text-purple-600 rounded-lg border border-slate-200 shadow-sm transition-colors flex items-center justify-center text-xs" data-id="${ses.id}" title="Editar Sesión">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                        <button type="button" class="require-editor btn-del-ses w-8 h-8 bg-white hover:bg-red-50 text-red-600 rounded-lg border border-slate-200 shadow-sm transition-colors flex items-center justify-center text-xs" data-id="${ses.id}" title="Eliminar Sesión">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                </td>
            `;
            bindSesionEvents(tr, ses);
            tbody.appendChild(tr);
        });
        return;
    }

    contenedor.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6';
    contenedor.innerHTML = '';

    filtradas.forEach(ses => {
        const duracionTotal = calcularDuracionTotalSesion(ses);
        const tagsHtml = renderTagsSesHtml(ses);
        const card = document.createElement('div');
        card.className = 'bg-white rounded-xl shadow-sm border p-5 relative flex flex-col group transition-all duration-300 hover:-translate-y-1 hover:shadow-md';
        card.innerHTML = `
            <div class="absolute top-2 right-2 flex gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-all duration-300">
                <button type="button" class="require-editor btn-dup-ses w-8 h-8 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded-full transition-colors flex items-center justify-center" data-id="${ses.id}" title="Duplicar Sesión (incluso a otro equipo)"><i class="fa-regular fa-copy"></i></button>
                <button type="button" class="require-editor btn-edit-ses w-8 h-8 bg-purple-50 hover:bg-purple-100 text-purple-600 rounded-full transition-colors flex items-center justify-center" data-id="${ses.id}" title="Editar Sesión"><i class="fa-solid fa-pen"></i></button>
                <button type="button" class="require-editor btn-del-ses w-8 h-8 bg-red-50 hover:bg-red-100 text-red-500 rounded-full transition-colors flex items-center justify-center" data-id="${ses.id}" title="Eliminar Sesión"><i class="fa-solid fa-trash"></i></button>
            </div>
            <div class="font-bold text-slate-700 mb-2">${escapeHtml(ses.fecha)}</div>
            <h4 class="font-bold text-lg mb-2 line-clamp-2 pr-20 sm:pr-0" title="${escapeHtml(ses.objetivo)}">${escapeHtml(ses.objetivo)}</h4>
            ${tagsHtml ? `<div class="flex flex-wrap gap-1 mb-2">${tagsHtml}</div>` : ''}
            ${ses.descripcion ? `<p class="text-sm text-slate-500 line-clamp-3 mb-3 whitespace-pre-wrap">${escapeHtml(ses.descripcion)}</p>` : ''}
            <div class="mt-auto pt-3 border-t text-xs sm:text-sm text-slate-500 flex items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span><i class="fa-solid fa-clipboard-list mr-1"></i> Ej: <span class="font-bold text-slate-700">${ses.ejercicios?.length || 0}</span></span>
                    <span><i class="fa-regular fa-clock mr-1"></i> <span class="font-bold text-purple-700">${duracionTotal}m</span></span>
                    <span><i class="fa-solid fa-users mr-1"></i> <span class="font-bold text-slate-700">${ses.asistencia?.length || 0}</span></span>
                </div>
                <button type="button" class="btn-pdf-ses px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 shrink-0" title="Exportar sesión a PDF">
                    <i class="fa-solid fa-file-pdf"></i> PDF
                </button>
            </div>
        `;
        
        bindSesionEvents(card, ses);
        contenedor.appendChild(card);
    });
}