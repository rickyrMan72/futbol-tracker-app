import { auth, db, doc, getDoc, updateDoc, onSnapshot } from './firebase-config.js';
import { bindModal, mostrarNotificacion, confirmarAccion } from './ui.js';
import { equipoIdActivo } from './mod-jugadores.js';
import { todosLosEquipos } from './mod-equipos.js';
import { todosLosPartidos } from './mod-partidos.js';
import { DEFAULT_ACCIONES, DEFAULT_ACCIONES_RIVAL, asegurarCornersEnLista } from './mod-directo.js';
import {
    BASES_CAMPO_LABELS,
    DEFAULT_CAMPOS_PIZARRA,
    ESTILOS_LINEA_LABELS,
    PRESETS_CAMPOS_PIZARRA,
    drawConfiguredFieldOnCanvas,
    getCamposConfigurados,
    normalizarCampoConfig,
    normalizarListaCampos,
    setCamposConfigurados
} from './components/campos-pizarra.js';

let equipoGlobalConfig = null;
let equipoGlobalConfigRival = null;
let currentConfigUnsub = null;
let configEventsBound = false;

let currentGlobalTab = 'propias';
let previewCampoCanvas = null;
let campoEditandoId = null;

function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function initConfiguracion() {
    if (equipoIdActivo) {
        subscribeToConfiguracion(equipoIdActivo);
    }
    if (configEventsBound) return;
    configEventsBound = true;

    document.getElementById('btn-config-global-acciones')?.addEventListener('click', abrirModalGlobalAcciones);

    document.getElementById('btn-close-modal-global-acciones')?.addEventListener('click', cerrarModalGlobalAcciones);
    document.getElementById('btn-save-global-accion')?.addEventListener('click', guardarNuevaAccionGlobal);
    document.getElementById('btn-cancel-global-accion')?.addEventListener('click', resetFormGlobalAccion);
    document.getElementById('btn-done-modal-global-acciones')?.addEventListener('click', cerrarModalGlobalAcciones);

    document.getElementById('tab-global-propias')?.addEventListener('click', () => {
        currentGlobalTab = 'propias';
        actualizarTabsGlobales();
        resetFormGlobalAccion();
        renderListaGlobalAcciones();
    });

    document.getElementById('tab-global-rival')?.addEventListener('click', () => {
        currentGlobalTab = 'rival';
        actualizarTabsGlobales();
        resetFormGlobalAccion();
        renderListaGlobalAcciones();
    });

    document.getElementById('btn-config-campos')?.addEventListener('click', abrirModalConfigCampos);
    document.getElementById('btn-close-modal-config-campos')?.addEventListener('click', cerrarModalConfigCampos);
    document.getElementById('btn-done-modal-config-campos')?.addEventListener('click', cerrarModalConfigCampos);
    document.getElementById('btn-nuevo-campo-config')?.addEventListener('click', () => {
        resetFormCampoConfig();
        document.getElementById('input-campo-nombre')?.focus();
    });
    document.getElementById('btn-cancel-campo-config')?.addEventListener('click', () => resetFormCampoConfig());
    document.getElementById('btn-save-campo-config')?.addEventListener('click', guardarCampoConfig);
    document.getElementById('btn-reset-campos-defaults')?.addEventListener('click', restaurarCamposDefaults);

    // Copiar configuración de campos a otros equipos
    document.getElementById('btn-copiar-campos-equipos')?.addEventListener('click', abrirModalCopiarCampos);
    document.getElementById('btn-close-modal-copiar-campos')?.addEventListener('click', cerrarModalCopiarCampos);
    document.getElementById('btn-cancel-copiar-campos')?.addEventListener('click', cerrarModalCopiarCampos);
    document.getElementById('btn-copiar-campos-toggle-all')?.addEventListener('click', toggleSeleccionTodosEquiposCopiar);
    document.getElementById('btn-confirm-copiar-campos')?.addEventListener('click', ejecutarCopiaCamposEquipos);

    const previewInputIds = [
        'input-campo-nombre',
        'input-campo-base',
        'input-campo-ancho',
        'input-campo-alto',
        'input-campo-margen',
        'input-campo-color-fondo',
        'input-campo-color-lineas',
        'input-campo-opacidad',
        'input-campo-grosor',
        'input-campo-estilo-lineas',
        'input-campo-filas',
        'input-campo-columnas',
        'input-campo-zonas-colores',
        'input-campo-paleta-zonas',
        'input-campo-opacidad-zonas',
        'input-campo-franjas',
        'input-campo-linea-media',
        'input-campo-circulo',
        'input-campo-areas',
        'input-campo-porterias',
        'input-campo-corners'
    ];
    previewInputIds.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        const evt = (el.type === 'checkbox' || el.tagName === 'SELECT') ? 'change' : 'input';
        el.addEventListener(evt, () => {
            if (id === 'input-campo-base') {
                actualizarControlesSegunBase(el.value);
            } else if (id === 'input-campo-zonas-colores') {
                actualizarControlesZonas();
            }
            actualizarEtiquetasVisualesCampo();
            renderPreviewCampoConfig();
        });
    });

    document.addEventListener('equipoModificado', () => {
        subscribeToConfiguracion(equipoIdActivo);
    });
}

function actualizarTabsGlobales() {
    const tabPropias = document.getElementById('tab-global-propias');
    const tabRival = document.getElementById('tab-global-rival');
    if (!tabPropias || !tabRival) return;

    if (currentGlobalTab === 'propias') {
        tabPropias.className = "px-4 py-2 border-b-2 border-slate-800 font-bold text-slate-800";
        tabRival.className = "px-4 py-2 border-b-2 border-transparent font-medium text-slate-500 hover:text-slate-700";
    } else {
        tabRival.className = "px-4 py-2 border-b-2 border-slate-800 font-bold text-slate-800";
        tabPropias.className = "px-4 py-2 border-b-2 border-transparent font-medium text-slate-500 hover:text-slate-700";
    }
}

export function subscribeToConfiguracion(equipoId) {
    if (!equipoId) {
        setCamposConfigurados(DEFAULT_CAMPOS_PIZARRA);
        return;
    }
    if (currentConfigUnsub) currentConfigUnsub();
    currentConfigUnsub = onSnapshot(doc(db, 'equipos', equipoId), (docSnap) => {
        if (docSnap.exists()) {
            const data = docSnap.data();
            equipoGlobalConfig = data.configAcciones || JSON.parse(JSON.stringify(DEFAULT_ACCIONES));
            equipoGlobalConfigRival = asegurarCornersEnLista(data.configAccionesRival || DEFAULT_ACCIONES_RIVAL);
            setCamposConfigurados(Array.isArray(data.configCampos) ? data.configCampos : DEFAULT_CAMPOS_PIZARRA);
            renderListaGlobalAcciones();
            renderListaCamposConfig();
        }
    }, (err) => { if (err.code !== 'permission-denied' || auth.currentUser) console.error(err); });
}

export function getGlobalAcciones() {
    if (equipoGlobalConfig) {
        return JSON.parse(JSON.stringify(equipoGlobalConfig));
    }
    return JSON.parse(JSON.stringify(DEFAULT_ACCIONES));
}

export function getGlobalAccionesRival() {
    if (equipoGlobalConfigRival) {
        return asegurarCornersEnLista(equipoGlobalConfigRival);
    }
    return asegurarCornersEnLista(DEFAULT_ACCIONES_RIVAL);
}

function esPartidoSinJugar(par) {
    if (!par) return false;
    const c = par.cronometro || {};
    if (c.periodo === 'Finalizado') return false;
    if (c.estado === 'corriendo') return false;
    if ((c.tiempoAcumulado || 0) > 0) return false;
    if (c.periodo && c.periodo !== '1ª Parte') return false;
    if (typeof par.resultado === 'string') {
        const resLimpio = par.resultado.replace(/\s+/g, '');
        if (/^\d+-\d+$/.test(resLimpio) && resLimpio !== '0-0') return false;
    }
    if (par.fecha) {
        const hoy = new Date();
        const hoyStr = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
        if (par.fecha < hoyStr) return false;
    }
    return true;
}

async function guardarYPropagarConfigGlobal(updateObj) {
    if (!equipoIdActivo) return;
    try {
        await updateDoc(doc(db, 'equipos', equipoIdActivo), updateObj);
    } catch (err) {
        console.error('Error al guardar configuración global:', err);
        mostrarNotificacion('Error al guardar configuración global', true);
        return;
    }

    const pendientes = (todosLosPartidos || []).filter(
        par => par && par.equipoId === equipoIdActivo && esPartidoSinJugar(par)
    );

    if (pendientes.length === 0) {
        mostrarNotificacion('Configuración global guardada');
        return;
    }

    const totalPend = pendientes.length;
    const aplicarAPendientes = await confirmarAccion(
        `Cambios guardados para los nuevos partidos. Tienes <strong>${totalPend}</strong> partido${totalPend === 1 ? '' : 's'} aún sin disputar. ¿Quieres aplicar también estos cambios a ${totalPend === 1 ? 'ese partido' : 'esos partidos'}?`,
        `Aplicar (${totalPend})`,
        'text-emerald-600',
        'Solo nuevos',
        {
            titulo: 'Actualizar partidos pendientes',
            icono: 'fa-rotate',
            colorIcono: 'bg-emerald-100 text-emerald-600'
        }
    );

    if (!aplicarAPendientes) {
        mostrarNotificacion('Guardado solo para nuevos partidos');
        return;
    }

    try {
        const resultados = await Promise.allSettled(
            pendientes.map(par => updateDoc(doc(db, 'partidos', par.id), updateObj))
        );
        const actualizados = resultados.filter(r => r.status === 'fulfilled').length;
        const fallidos = resultados.length - actualizados;

        if (fallidos > 0) {
            console.warn(`No se pudieron actualizar ${fallidos} partidos pendientes.`);
            mostrarNotificacion(`Guardado. Actualizados ${actualizados}/${resultados.length} partidos pendientes`, true);
        } else {
            mostrarNotificacion(
                `Guardado y aplicado a ${actualizados} partido${actualizados === 1 ? '' : 's'} pendiente${actualizados === 1 ? '' : 's'}`
            );
        }
    } catch (err) {
        console.error('Error al propagar acciones a partidos pendientes:', err);
        mostrarNotificacion('Guardado global, pero hubo un error al actualizar los partidos pendientes', true);
    }
}

function abrirModalGlobalAcciones() {
    if (!equipoIdActivo) {
        mostrarNotificacion('Selecciona un equipo primero', true);
        return;
    }
    currentGlobalTab = 'propias';
    actualizarTabsGlobales();
    resetFormGlobalAccion();
    renderListaGlobalAcciones();
    document.getElementById('modal-config-global-acciones').classList.remove('hidden');
}

function cerrarModalGlobalAcciones() {
    document.getElementById('modal-config-global-acciones').classList.add('hidden');
}

function renderListaGlobalAcciones() {
    const container = document.getElementById('list-global-acciones-config');
    if(!container) return;
    const list = currentGlobalTab === 'propias' ? getGlobalAcciones() : getGlobalAccionesRival();
    
    const defaultModuloMap = [...DEFAULT_ACCIONES, ...DEFAULT_ACCIONES_RIVAL].reduce((map, defAcc) => {
        map[defAcc.id] = defAcc.modulo;
        return map;
    }, {});

    container.innerHTML = list.map((acc, index) => {
        const isActive = acc.isActive !== false;
        const mod = acc.modulo || defaultModuloMap[acc.id] || 'General';

        return `
            <div class="draggable-global-accion flex items-center justify-between p-2 sm:p-3 border rounded-lg bg-white shadow-sm gap-2 ${isActive ? 'opacity-100' : 'opacity-50'}" draggable="true" data-id="${acc.id}" data-index="${index}">
                <div class="flex items-center gap-2 flex-1 min-w-0">
                    <i class="fa-solid fa-grip-vertical text-slate-300 hover:text-slate-500 cursor-grab px-1" title="Arrastrar para reordenar"></i>
                    <input type="checkbox" class="chk-active-global-accion w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer" data-id="${acc.id}" ${isActive ? 'checked' : ''} title="Mostrar por defecto">
                    <i class="fa-solid ${acc.icon} ${acc.color} w-6 text-center text-lg shrink-0"></i>
                    <span class="font-medium text-slate-700 truncate ${isActive ? '' : 'line-through'}">${acc.nombre} ${acc.score !== undefined ? `<span class="text-xs text-slate-500 font-normal ml-1">(${acc.score} pt)</span>` : ''} ${acc.isChange ? '<span class="text-xs bg-amber-100 text-amber-700 px-1 rounded ml-1">[S]</span>' : ''} ${mod !== 'General' ? `<span class="text-[10px] bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded ml-1 border border-blue-100">${mod}</span>` : ''}</span>
                </div>
                <div class="flex gap-1 shrink-0">
                    <button class="btn-edit-global-accion w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors" data-id="${acc.id}" title="Editar"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn-delete-global-accion w-8 h-8 rounded-full bg-red-50 hover:bg-red-100 text-red-500 flex items-center justify-center transition-colors" data-id="${acc.id}" title="Eliminar"><i class="fa-solid fa-trash"></i></button>
                </div>
            </div>
        `;
    }).join('');

    let draggedItemIdx = null;

    container.querySelectorAll('.draggable-global-accion').forEach(item => {
        item.addEventListener('dragstart', (e) => {
            draggedItemIdx = parseInt(item.getAttribute('data-index'));
            e.dataTransfer.effectAllowed = 'move';
            setTimeout(() => item.classList.add('opacity-40', 'border-dashed', 'border-slate-400'), 0);
        });

        item.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            const targetItem = e.target.closest('.draggable-global-accion');
            if (targetItem && targetItem !== item) {
                const targetIdx = parseInt(targetItem.getAttribute('data-index'));
                if (targetIdx > draggedItemIdx) {
                    targetItem.classList.add('border-b-2', 'border-b-blue-500');
                    targetItem.classList.remove('border-t-2', 'border-t-blue-500');
                } else {
                    targetItem.classList.add('border-t-2', 'border-t-blue-500');
                    targetItem.classList.remove('border-b-2', 'border-b-blue-500');
                }
            }
        });
        
        item.addEventListener('dragleave', (e) => {
            const targetItem = e.target.closest('.draggable-global-accion');
            if (targetItem) {
                targetItem.classList.remove('border-b-2', 'border-b-blue-500', 'border-t-2', 'border-t-blue-500');
            }
        });

        item.addEventListener('drop', async (e) => {
            e.preventDefault();
            const targetItem = e.target.closest('.draggable-global-accion');
            if (targetItem) {
                targetItem.classList.remove('border-b-2', 'border-b-blue-500', 'border-t-2', 'border-t-blue-500');
            }
            if (targetItem && draggedItemIdx !== null) {
                const targetIdx = parseInt(targetItem.getAttribute('data-index'));
                if (draggedItemIdx !== targetIdx) {
                    const newList = currentGlobalTab === 'propias' ? [...getGlobalAcciones()] : [...getGlobalAccionesRival()];
                    const [draggedItem] = newList.splice(draggedItemIdx, 1);
                    newList.splice(targetIdx, 0, draggedItem);
                    const updateObj = currentGlobalTab === 'propias' ? { configAcciones: newList } : { configAccionesRival: newList };
                    await guardarYPropagarConfigGlobal(updateObj);
                }
            }
        });

        item.addEventListener('dragend', () => {
            item.classList.remove('opacity-40', 'border-dashed', 'border-slate-400');
            container.querySelectorAll('.draggable-global-accion').forEach(el => {
                el.classList.remove('border-b-2', 'border-b-blue-500', 'border-t-2', 'border-t-blue-500');
            });
            draggedItemIdx = null;
        });
    });

    container.querySelectorAll('.chk-active-global-accion').forEach(cb => {
        cb.addEventListener('change', async (e) => {
            const id = e.currentTarget.getAttribute('data-id');
            const isActive = e.currentTarget.checked;
            const newList = currentGlobalTab === 'propias' ? [...getGlobalAcciones()] : [...getGlobalAccionesRival()];
            const idx = newList.findIndex(a => a.id === id);
            if (idx !== -1) {
                newList[idx].isActive = isActive;
                const updateObj = currentGlobalTab === 'propias' ? { configAcciones: newList } : { configAccionesRival: newList };
                await guardarYPropagarConfigGlobal(updateObj);
            }
        });
    });

    container.querySelectorAll('.btn-edit-global-accion').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const id = e.currentTarget.getAttribute('data-id');
            const list = currentGlobalTab === 'propias' ? getGlobalAcciones() : getGlobalAccionesRival();
            const acc = list.find(a => a.id === id);
            if (acc) {
                document.getElementById('input-global-accion-id').value = acc.id;
                document.getElementById('input-global-accion-nombre').value = acc.nombre;
                document.getElementById('input-global-accion-icon').value = acc.icon;
                document.getElementById('input-global-accion-color').value = acc.color;
                document.getElementById('input-global-accion-isChange').checked = !!acc.isChange;
                document.getElementById('input-global-accion-score').value = acc.score !== undefined ? acc.score : '';
                document.getElementById('input-global-accion-modulo').value = acc.modulo || 'General';
                document.getElementById('title-form-global-accion').innerText = currentGlobalTab === 'propias' ? 'Editar Acción (Global)' : 'Editar Acción Rival (Global)';
                document.getElementById('btn-save-global-accion').innerText = 'Guardar Cambios';
                document.getElementById('btn-cancel-global-accion').classList.remove('hidden');
                document.getElementById('btn-save-global-accion').classList.remove('w-full');
            }
        });
    });

    container.querySelectorAll('.btn-delete-global-accion').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const id = e.currentTarget.getAttribute('data-id');
            const ok = await confirmarAccion(
                '¿Seguro que quieres eliminar esta acción de la configuración global?',
                'Eliminar',
                'text-rose-600'
            );
            if (ok) {
                const list = currentGlobalTab === 'propias' ? getGlobalAcciones() : getGlobalAccionesRival();
                const newList = list.filter(a => a.id !== id);
                const updateObj = currentGlobalTab === 'propias' ? { configAcciones: newList } : { configAccionesRival: newList };
                await guardarYPropagarConfigGlobal(updateObj);
            }
        });
    });
}

function resetFormGlobalAccion() {
    document.getElementById('input-global-accion-id').value = '';
    document.getElementById('input-global-accion-nombre').value = '';
    document.getElementById('input-global-accion-icon').value = 'fa-bolt';
    document.getElementById('input-global-accion-color').value = 'text-slate-500';
    document.getElementById('input-global-accion-isChange').checked = false;
    document.getElementById('input-global-accion-score').value = '';
    document.getElementById('input-global-accion-modulo').value = 'General';
    document.getElementById('title-form-global-accion').innerText = currentGlobalTab === 'propias' ? 'Nueva Acción (Global)' : 'Nueva Acción Rival (Global)';
    document.getElementById('btn-save-global-accion').innerText = 'Añadir Acción';
    document.getElementById('btn-cancel-global-accion').classList.add('hidden');
    document.getElementById('btn-save-global-accion').classList.add('w-full');
}

async function guardarNuevaAccionGlobal() {
    const idField = document.getElementById('input-global-accion-id').value;
    const nombre = document.getElementById('input-global-accion-nombre').value.trim();
    let icon = document.getElementById('input-global-accion-icon').value.trim();
    const color = document.getElementById('input-global-accion-color').value;
    const isChange = document.getElementById('input-global-accion-isChange').checked;
    const scoreVal = document.getElementById('input-global-accion-score').value.trim();
    const score = scoreVal !== '' ? parseFloat(scoreVal) : undefined;
    const modulo = document.getElementById('input-global-accion-modulo').value;

    if (!nombre) {
        mostrarNotificacion('El nombre es obligatorio', true);
        return;
    }
    if (!icon) {
        icon = isChange ? 'fa-arrows-rotate' : 'fa-bolt';
    }
    
    icon = icon.replace('fa-solid ', '').trim();
    if (!icon.startsWith('fa-')) icon = 'fa-' + icon;

    let newList = currentGlobalTab === 'propias' ? [...getGlobalAcciones()] : [...getGlobalAccionesRival()];

    if (idField) {
        const idx = newList.findIndex(a => a.id === idField);
        if (idx !== -1) {
            newList[idx] = { ...newList[idx], nombre, icon, color, isChange, modulo };
            if (score !== undefined) newList[idx].score = score;
            else delete newList[idx].score;
        }
    } else {
        const newId = 'acc_' + Date.now().toString(36);
        const newAcc = { id: newId, nombre, icon, color, isChange, isActive: true, modulo };
        if (score !== undefined) newAcc.score = score;
        newList.push(newAcc);
    }

    const updateObj = currentGlobalTab === 'propias' ? { configAcciones: newList } : { configAccionesRival: newList };
    await guardarYPropagarConfigGlobal(updateObj);
    resetFormGlobalAccion();
}

// =========================
// CONFIGURACIÓN CAMPOS DE PIZARRA
// =========================

function obtenerOtrosEquiposEditables() {
    const uid = auth.currentUser?.uid;
    if (!uid) return [];
    return todosLosEquipos.filter(eq => {
        if (!eq || eq.id === equipoIdActivo) return false;
        if (!Array.isArray(eq.miembros) || !eq.miembros.includes(uid)) return false;
        const rol = eq.roles?.[uid];
        return rol === 'admin' || rol === 'editor';
    });
}

function actualizarVisibilidadBotonCopiarCampos() {
    const btn = document.getElementById('btn-copiar-campos-equipos');
    if (!btn) return;
    const otros = obtenerOtrosEquiposEditables();
    btn.classList.toggle('hidden', otros.length === 0);
}

function renderPresetsCampos() {
    const container = document.getElementById('list-presets-campos');
    if (!container) return;
    container.innerHTML = PRESETS_CAMPOS_PIZARRA.map(preset => `
        <button type="button" class="btn-apply-preset-campo inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-slate-200 hover:border-emerald-300 text-xs font-medium transition-colors shadow-sm" data-preset="${escapeHtml(preset.key)}" title="Cargar plantilla «${escapeHtml(preset.config.nombre)}» en el editor">
            <i class="fa-solid ${escapeHtml(preset.icono)} text-[11px] text-emerald-600"></i>
            ${escapeHtml(preset.etiqueta)}
        </button>
    `).join('');

    container.querySelectorAll('.btn-apply-preset-campo').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.getAttribute('data-preset');
            const preset = PRESETS_CAMPOS_PIZARRA.find(p => p.key === key);
            if (!preset) return;
            cargarPresetEnFormulario(preset.config);
            mostrarNotificacion(`Plantilla «${preset.etiqueta}» cargada. Pulsa «Añadir Campo» para guardarla.`);
        });
    });
}

function abrirModalConfigCampos() {
    if (!equipoIdActivo) {
        mostrarNotificacion('Selecciona un equipo primero', true);
        return;
    }
    const modal = document.getElementById('modal-config-campos');
    if (!modal) return;
    modal.classList.remove('hidden');
    actualizarVisibilidadBotonCopiarCampos();
    renderPresetsCampos();
    renderListaCamposConfig();
    const lista = getCamposConfigurados();
    if (lista.length > 0) {
        cargarCampoEnFormulario(lista[0]);
    } else {
        resetFormCampoConfig();
    }
    setTimeout(() => {
        renderPreviewCampoConfig();
    }, 30);
}

function cerrarModalConfigCampos() {
    document.getElementById('modal-config-campos')?.classList.add('hidden');
}

function actualizarControlesZonas() {
    const chk = document.getElementById('input-campo-zonas-colores');
    const wrap = document.getElementById('wrap-campo-zonas-opciones');
    if (wrap && chk) {
        wrap.classList.toggle('hidden', !chk.checked);
    }
}

function actualizarControlesSegunBase(base) {
    const wrapCuadricula = document.getElementById('wrap-campo-cuadricula');
    const wrapEstiloLineas = document.getElementById('wrap-campo-estilo-lineas');
    const wrapLineaMedia = document.getElementById('wrap-opt-linea-media');
    const wrapCirculo = document.getElementById('wrap-opt-circulo');
    const wrapAreas = document.getElementById('wrap-opt-areas');
    const wrapPorterias = document.getElementById('wrap-opt-porterias');
    const wrapCorners = document.getElementById('wrap-opt-corners');

    if (wrapCuadricula) wrapCuadricula.classList.toggle('hidden', base !== 'cuadricula');
    if (wrapEstiloLineas) wrapEstiloLineas.classList.toggle('hidden', !['completo', 'completo-f7', 'medio-f7', 'doble-area', 'rectangulo', 'cuadricula'].includes(base));
    if (wrapLineaMedia) wrapLineaMedia.classList.toggle('hidden', !['completo', 'completo-f7', 'doble-area', 'rectangulo', 'cuadricula'].includes(base));
    if (wrapCirculo) wrapCirculo.classList.toggle('hidden', !['completo', 'completo-f7', 'medio', 'medio-f7', 'doble-area', 'rectangulo', 'cuadricula'].includes(base));
    if (wrapAreas) wrapAreas.classList.toggle('hidden', !['completo', 'completo-f7', 'medio', 'medio-f7', 'doble-area', 'area'].includes(base));
    if (wrapPorterias) wrapPorterias.classList.toggle('hidden', !['completo', 'completo-f7', 'medio', 'medio-f7', 'doble-area', 'area'].includes(base));
    if (wrapCorners) wrapCorners.classList.toggle('hidden', !['completo', 'completo-f7', 'medio', 'medio-f7', 'doble-area', 'area'].includes(base));
    actualizarControlesZonas();
}

function actualizarEtiquetasVisualesCampo() {
    const bgEl = document.getElementById('input-campo-color-fondo');
    const lineEl = document.getElementById('input-campo-color-lineas');
    const opEl = document.getElementById('input-campo-opacidad');
    const opZonasEl = document.getElementById('input-campo-opacidad-zonas');
    const wEl = document.getElementById('input-campo-ancho');
    const hEl = document.getElementById('input-campo-alto');

    const lblBg = document.getElementById('lbl-campo-color-fondo');
    const lblLine = document.getElementById('lbl-campo-color-lineas');
    const lblOp = document.getElementById('lbl-campo-opacidad');
    const lblOpZonas = document.getElementById('lbl-campo-opacidad-zonas');
    const lblDims = document.getElementById('preview-campo-config-dims');

    if (lblBg && bgEl) lblBg.textContent = bgEl.value;
    if (lblLine && lineEl) lblLine.textContent = lineEl.value;
    if (lblOp && opEl) lblOp.textContent = `${Math.round((parseFloat(opEl.value) || 0.6) * 100)}%`;
    if (lblOpZonas && opZonasEl) lblOpZonas.textContent = `${Math.round((parseFloat(opZonasEl.value) || 0.18) * 100)}%`;
    if (lblDims && wEl && hEl) lblDims.textContent = `${wEl.value || 600} × ${hEl.value || 400} px`;
}

function leerCampoDesdeFormulario() {
    const existingId = document.getElementById('input-campo-id')?.value?.trim();
    return normalizarCampoConfig({
        id: existingId || `campo_${Date.now().toString(36)}`,
        nombre: document.getElementById('input-campo-nombre')?.value || 'Nuevo campo',
        visible: document.getElementById('input-campo-visible')?.checked !== false,
        base: document.getElementById('input-campo-base')?.value || 'completo',
        ancho: document.getElementById('input-campo-ancho')?.value,
        alto: document.getElementById('input-campo-alto')?.value,
        margen: document.getElementById('input-campo-margen')?.value,
        colorFondo: document.getElementById('input-campo-color-fondo')?.value,
        cespedFranjas: document.getElementById('input-campo-franjas')?.checked,
        colorLineas: document.getElementById('input-campo-color-lineas')?.value,
        opacidadLineas: document.getElementById('input-campo-opacidad')?.value,
        grosorLinea: document.getElementById('input-campo-grosor')?.value,
        estiloLineas: document.getElementById('input-campo-estilo-lineas')?.value || 'solida',
        filas: document.getElementById('input-campo-filas')?.value,
        columnas: document.getElementById('input-campo-columnas')?.value,
        zonasColores: document.getElementById('input-campo-zonas-colores')?.checked,
        paletaZonas: document.getElementById('input-campo-paleta-zonas')?.value || 'tactica',
        opacidadZonas: document.getElementById('input-campo-opacidad-zonas')?.value,
        mostrarLineaMedia: document.getElementById('input-campo-linea-media')?.checked,
        mostrarCirculo: document.getElementById('input-campo-circulo')?.checked,
        mostrarAreas: document.getElementById('input-campo-areas')?.checked,
        mostrarPorterias: document.getElementById('input-campo-porterias')?.checked,
        mostrarCorners: document.getElementById('input-campo-corners')?.checked
    });
}

function aplicarValoresCampoEnFormulario(cfg) {
    document.getElementById('input-campo-nombre').value = cfg.nombre;
    document.getElementById('input-campo-visible').checked = cfg.visible !== false;
    document.getElementById('input-campo-base').value = cfg.base;
    document.getElementById('input-campo-ancho').value = cfg.ancho;
    document.getElementById('input-campo-alto').value = cfg.alto;
    document.getElementById('input-campo-margen').value = cfg.margen;
    document.getElementById('input-campo-color-fondo').value = cfg.colorFondo;
    document.getElementById('input-campo-franjas').checked = !!cfg.cespedFranjas;
    document.getElementById('input-campo-color-lineas').value = cfg.colorLineas;
    document.getElementById('input-campo-opacidad').value = cfg.opacidadLineas;
    document.getElementById('input-campo-grosor').value = cfg.grosorLinea;
    document.getElementById('input-campo-estilo-lineas').value = cfg.estiloLineas || 'solida';
    document.getElementById('input-campo-filas').value = cfg.filas;
    document.getElementById('input-campo-columnas').value = cfg.columnas;
    document.getElementById('input-campo-zonas-colores').checked = !!cfg.zonasColores;
    document.getElementById('input-campo-paleta-zonas').value = cfg.paletaZonas || 'tactica';
    document.getElementById('input-campo-opacidad-zonas').value = cfg.opacidadZonas ?? 0.18;
    document.getElementById('input-campo-linea-media').checked = cfg.mostrarLineaMedia !== false;
    document.getElementById('input-campo-circulo').checked = cfg.mostrarCirculo !== false;
    document.getElementById('input-campo-areas').checked = cfg.mostrarAreas !== false;
    document.getElementById('input-campo-porterias').checked = cfg.mostrarPorterias !== false;
    document.getElementById('input-campo-corners').checked = cfg.mostrarCorners !== false;
}

function cargarCampoEnFormulario(campo) {
    const cfg = normalizarCampoConfig(campo);
    campoEditandoId = cfg.id;

    document.getElementById('input-campo-id').value = cfg.id;
    aplicarValoresCampoEnFormulario(cfg);

    const titleEl = document.getElementById('title-form-campo-config');
    const saveBtn = document.getElementById('btn-save-campo-config');
    const cancelBtn = document.getElementById('btn-cancel-campo-config');
    if (titleEl) titleEl.textContent = `Editando: ${cfg.nombre}`;
    if (saveBtn) saveBtn.innerHTML = '<i class="fa-solid fa-check mr-1.5"></i> Guardar Cambios';
    if (cancelBtn) cancelBtn.classList.remove('hidden');

    actualizarControlesSegunBase(cfg.base);
    actualizarEtiquetasVisualesCampo();
    renderPreviewCampoConfig();
    renderListaCamposConfig();
}

function cargarPresetEnFormulario(presetConfig) {
    const cfg = normalizarCampoConfig({ ...presetConfig, id: 'preset_tmp', visible: true });
    campoEditandoId = null;

    document.getElementById('input-campo-id').value = '';
    aplicarValoresCampoEnFormulario(cfg);

    const titleEl = document.getElementById('title-form-campo-config');
    const saveBtn = document.getElementById('btn-save-campo-config');
    const cancelBtn = document.getElementById('btn-cancel-campo-config');
    if (titleEl) titleEl.textContent = `Nueva plantilla: ${cfg.nombre}`;
    if (saveBtn) saveBtn.innerHTML = '<i class="fa-solid fa-plus mr-1.5"></i> Añadir Campo';
    if (cancelBtn) cancelBtn.classList.remove('hidden');

    actualizarControlesSegunBase(cfg.base);
    actualizarEtiquetasVisualesCampo();
    renderPreviewCampoConfig();
    renderListaCamposConfig();
    document.getElementById('input-campo-nombre')?.focus();
}

function resetFormCampoConfig() {
    campoEditandoId = null;
    document.getElementById('input-campo-id').value = '';
    aplicarValoresCampoEnFormulario(normalizarCampoConfig({
        id: 'nuevo_tmp',
        nombre: '',
        visible: true,
        base: 'cuadricula',
        ancho: 500,
        alto: 380,
        margen: 20,
        colorFondo: '#10b981',
        cespedFranjas: false,
        colorLineas: '#ffffff',
        opacidadLineas: 0.6,
        grosorLinea: 2,
        estiloLineas: 'discontinua',
        filas: 2,
        columnas: 3,
        zonasColores: false,
        paletaZonas: 'tactica',
        opacidadZonas: 0.18,
        mostrarLineaMedia: false,
        mostrarCirculo: false,
        mostrarAreas: false,
        mostrarPorterias: false,
        mostrarCorners: false
    }));
    document.getElementById('input-campo-nombre').value = '';

    const titleEl = document.getElementById('title-form-campo-config');
    const saveBtn = document.getElementById('btn-save-campo-config');
    const cancelBtn = document.getElementById('btn-cancel-campo-config');
    if (titleEl) titleEl.textContent = 'Nuevo Campo';
    if (saveBtn) saveBtn.innerHTML = '<i class="fa-solid fa-plus mr-1.5"></i> Añadir Campo';
    if (cancelBtn) cancelBtn.classList.add('hidden');

    actualizarControlesSegunBase('cuadricula');
    actualizarEtiquetasVisualesCampo();
    renderPreviewCampoConfig();
    renderListaCamposConfig();
}

function renderPreviewCampoConfig() {
    const el = document.getElementById('preview-campo-config-canvas');
    if (!el || typeof fabric === 'undefined') return;

    if (!previewCampoCanvas) {
        previewCampoCanvas = new fabric.StaticCanvas(el, {
            backgroundColor: '#10b981',
            renderOnAddRemove: false
        });
    }

    const cfg = leerCampoDesdeFormulario();
    const wrapper = el.parentElement;
    const maxW = Math.max(240, (wrapper?.clientWidth || 460) - 20);
    const maxH = 220;
    const scale = Math.min(maxW / cfg.ancho, maxH / cfg.alto, 1);

    previewCampoCanvas.clear();
    previewCampoCanvas.setDimensions({
        width: Math.max(120, Math.round(cfg.ancho * scale)),
        height: Math.max(100, Math.round(cfg.alto * scale))
    });
    previewCampoCanvas.setZoom(scale);
    drawConfiguredFieldOnCanvas(previewCampoCanvas, cfg);
}

async function persistirCamposConfig(nuevaLista, mensajeOk = null) {
    if (!equipoIdActivo) return;
    try {
        await updateDoc(doc(db, 'equipos', equipoIdActivo), { configCampos: nuevaLista });
        setCamposConfigurados(nuevaLista);
        renderListaCamposConfig();
        if (mensajeOk) mostrarNotificacion(mensajeOk);
    } catch (err) {
        console.error('Error guardando configCampos:', err);
        mostrarNotificacion('No se pudo guardar la configuración de campos', true);
    }
}

async function guardarCampoConfig() {
    const nombreInput = document.getElementById('input-campo-nombre');
    const nombre = (nombreInput?.value || '').trim();
    if (!nombre) {
        mostrarNotificacion('Escribe un nombre para el campo', true);
        nombreInput?.focus();
        return;
    }

    const cfg = leerCampoDesdeFormulario();
    cfg.nombre = nombre;

    const lista = getCamposConfigurados();
    const idExistente = document.getElementById('input-campo-id')?.value?.trim();

    if (idExistente) {
        const idx = lista.findIndex(c => c.id === idExistente);
        if (idx !== -1) {
            const otrosVisibles = lista.filter((_, i) => i !== idx && lista[i].visible !== false).length;
            if (!cfg.visible && otrosVisibles === 0) {
                mostrarNotificacion('Debe haber al menos un campo visible para los usuarios', true);
                return;
            }
            lista[idx] = cfg;
        } else {
            lista.push(cfg);
        }
        await persistirCamposConfig(lista, `Campo «${cfg.nombre}» actualizado`);
        campoEditandoId = cfg.id;
        const titleEl = document.getElementById('title-form-campo-config');
        if (titleEl) titleEl.textContent = `Editando: ${cfg.nombre}`;
    } else {
        let nuevoId = `campo_${Date.now().toString(36)}`;
        while (lista.some(c => c.id === nuevoId)) {
            nuevoId += 'x';
        }
        cfg.id = nuevoId;
        lista.push(cfg);
        await persistirCamposConfig(lista, `Campo «${cfg.nombre}» añadido`);
        cargarCampoEnFormulario(cfg);
    }
}

async function restaurarCamposDefaults() {
    const ok = await confirmarAccion(`¿Restaurar la lista de campos a los ${DEFAULT_CAMPOS_PIZARRA.length} diseños predeterminados? Los ejercicios ya creados conservarán su dibujo.`);
    if (!ok) return;
    const defaults = JSON.parse(JSON.stringify(DEFAULT_CAMPOS_PIZARRA));
    await persistirCamposConfig(defaults, 'Campos restaurados por defecto');
    cargarCampoEnFormulario(defaults[0]);
}

function abrirModalCopiarCampos() {
    const otros = obtenerOtrosEquiposEditables();
    if (otros.length === 0) {
        mostrarNotificacion('No tienes otros equipos propios donde editar la configuración', true);
        return;
    }

    const modal = document.getElementById('modal-copiar-campos-equipos');
    const resumen = document.getElementById('copiar-campos-resumen');
    const listEl = document.getElementById('list-copiar-campos-equipos');
    const toggleBtn = document.getElementById('btn-copiar-campos-toggle-all');
    if (!modal || !listEl) return;

    const listaActual = getCamposConfigurados();
    const visibles = listaActual.filter(c => c.visible !== false).length;
    const equipoOrigen = todosLosEquipos.find(e => e.id === equipoIdActivo);
    const nombreOrigen = equipoOrigen?.nombre || 'el equipo actual';

    if (resumen) {
        resumen.textContent = `Se copiarán ${listaActual.length} campos (${visibles} visibles) desde «${nombreOrigen}».`;
    }

    listEl.innerHTML = otros.map(eq => {
        const mod = eq.modalidad ? ` · ${eq.modalidad}` : '';
        return `
            <label class="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-blue-50/40 cursor-pointer transition-colors">
                <input type="checkbox" class="chk-copiar-campo-equipo w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500" value="${escapeHtml(eq.id)}">
                <div class="min-w-0 flex-1">
                    <div class="text-sm font-semibold text-slate-800 truncate">${escapeHtml(eq.nombre || 'Equipo sin nombre')}</div>
                    <div class="text-[11px] text-slate-500 truncate">${escapeHtml((eq.categoria || 'Sin categoría') + mod)}</div>
                </div>
            </label>
        `;
    }).join('');

    if (toggleBtn) toggleBtn.textContent = 'Seleccionar todos';
    modal.classList.remove('hidden');
}

function cerrarModalCopiarCampos() {
    document.getElementById('modal-copiar-campos-equipos')?.classList.add('hidden');
}

function toggleSeleccionTodosEquiposCopiar() {
    const checkboxes = Array.from(document.querySelectorAll('.chk-copiar-campo-equipo'));
    if (checkboxes.length === 0) return;
    const allChecked = checkboxes.every(cb => cb.checked);
    checkboxes.forEach(cb => { cb.checked = !allChecked; });
    const toggleBtn = document.getElementById('btn-copiar-campos-toggle-all');
    if (toggleBtn) toggleBtn.textContent = allChecked ? 'Seleccionar todos' : 'Quitar selección';
}

async function ejecutarCopiaCamposEquipos() {
    const checkboxes = Array.from(document.querySelectorAll('.chk-copiar-campo-equipo:checked'));
    if (checkboxes.length === 0) {
        mostrarNotificacion('Selecciona al menos un equipo destino', true);
        return;
    }

    const modo = document.querySelector('input[name="modo-copia-campos"]:checked')?.value || 'reemplazar';
    const equiposValidados = new Set(obtenerOtrosEquiposEditables().map(e => e.id));
    const targetIds = checkboxes.map(cb => cb.value).filter(id => equiposValidados.has(id));
    if (targetIds.length === 0) {
        mostrarNotificacion('No se encontraron equipos destino válidos', true);
        return;
    }

    const btn = document.getElementById('btn-confirm-copiar-campos');
    const origHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Copiando...';
    }

    const fuente = normalizarListaCampos(getCamposConfigurados());
    let okCount = 0;
    const fallos = [];

    try {
        await Promise.all(targetIds.map(async (targetId) => {
            try {
                let listaFinal = fuente;
                if (modo === 'combinar') {
                    const snap = await getDoc(doc(db, 'equipos', targetId));
                    const actuales = snap.exists() && Array.isArray(snap.data().configCampos)
                        ? normalizarListaCampos(snap.data().configCampos)
                        : normalizarListaCampos(DEFAULT_CAMPOS_PIZARRA);
                    const idsExistentes = new Set(actuales.map(c => c.id));
                    const nuevos = fuente.filter(c => !idsExistentes.has(c.id));
                    listaFinal = [...actuales, ...nuevos];
                }
                await updateDoc(doc(db, 'equipos', targetId), { configCampos: listaFinal });
                okCount++;
            } catch (err) {
                console.error(`Error copiando configCampos a ${targetId}:`, err);
                const eqName = todosLosEquipos.find(e => e.id === targetId)?.nombre || targetId;
                fallos.push(eqName);
            }
        }));

        if (okCount > 0 && fallos.length === 0) {
            const sufijo = modo === 'combinar' ? ' (combinado)' : '';
            mostrarNotificacion(`Configuración copiada a ${okCount} ${okCount === 1 ? 'equipo' : 'equipos'}${sufijo}`);
            cerrarModalCopiarCampos();
        } else if (okCount > 0 && fallos.length > 0) {
            mostrarNotificacion(`Copiado a ${okCount} equipos. Falló en: ${fallos.join(', ')}`, true);
        } else {
            mostrarNotificacion('No se pudo copiar la configuración a los equipos seleccionados', true);
        }
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = origHtml;
        }
    }
}

function renderListaCamposConfig() {
    const container = document.getElementById('list-config-campos');
    const countBadge = document.getElementById('config-campos-count');
    if (!container) return;

    const lista = getCamposConfigurados();
    const visiblesCount = lista.filter(c => c.visible !== false).length;
    if (countBadge) {
        countBadge.textContent = `${visiblesCount} de ${lista.length} visibles`;
    }

    container.innerHTML = lista.map((campo, index) => {
        const visible = campo.visible !== false;
        const selected = campoEditandoId === campo.id;
        const baseLabel = BASES_CAMPO_LABELS[campo.base] || campo.base;
        const gridSuffix = campo.base === 'cuadricula' ? ` (${campo.filas}×${campo.columnas})` : '';
        const extras = [];
        if (campo.estiloLineas && campo.estiloLineas !== 'solida') {
            extras.push(ESTILOS_LINEA_LABELS[campo.estiloLineas] || campo.estiloLineas);
        }
        if (campo.base === 'cuadricula' && campo.zonasColores) {
            extras.push('Color');
        }
        const metaText = [baseLabel + gridSuffix, `${campo.ancho}×${campo.alto}`, ...extras].join(' · ');

        return `
            <div class="draggable-campo-config flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-all bg-white shadow-sm ${selected ? 'border-emerald-500 ring-1 ring-emerald-200 bg-emerald-50/30' : 'border-slate-200 hover:border-slate-300'} ${visible ? '' : 'opacity-60'}" draggable="true" data-id="${escapeHtml(campo.id)}" data-index="${index}">
                <div class="flex items-center gap-2 flex-1 min-w-0">
                    <i class="fa-solid fa-grip-vertical text-slate-300 hover:text-slate-500 cursor-grab shrink-0" title="Arrastrar para reordenar"></i>
                    <input type="checkbox" class="chk-visible-campo-config w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer shrink-0" data-id="${escapeHtml(campo.id)}" ${visible ? 'checked' : ''} title="${visible ? 'Visible en el desplegable' : 'Oculto en el desplegable'}">
                    <span class="w-4 h-4 rounded border border-slate-300 shrink-0" style="background-color:${escapeHtml(campo.colorFondo)}" title="Color de fondo"></span>
                    <button type="button" class="btn-edit-campo-config text-left flex-1 min-w-0" data-id="${escapeHtml(campo.id)}">
                        <div class="font-semibold text-sm text-slate-800 truncate ${visible ? '' : 'line-through'}">${escapeHtml(campo.nombre)}</div>
                        <div class="text-[11px] text-slate-500 truncate">${escapeHtml(metaText)}</div>
                    </button>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                    <button type="button" class="btn-move-up-campo w-6 h-7 rounded bg-slate-50 hover:bg-slate-200 text-slate-500 flex items-center justify-center text-[10px] ${index === 0 ? 'opacity-30 pointer-events-none' : ''}" data-index="${index}" title="Subir"><i class="fa-solid fa-chevron-up"></i></button>
                    <button type="button" class="btn-move-down-campo w-6 h-7 rounded bg-slate-50 hover:bg-slate-200 text-slate-500 flex items-center justify-center text-[10px] ${index === lista.length - 1 ? 'opacity-30 pointer-events-none' : ''}" data-index="${index}" title="Bajar"><i class="fa-solid fa-chevron-down"></i></button>
                    <button type="button" class="btn-dup-campo-config w-7 h-7 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-600 flex items-center justify-center text-xs transition-colors" data-id="${escapeHtml(campo.id)}" title="Duplicar"><i class="fa-regular fa-copy"></i></button>
                    <button type="button" class="btn-del-campo-config w-7 h-7 rounded-lg bg-red-50 hover:bg-red-100 text-red-500 flex items-center justify-center text-xs transition-colors ${lista.length <= 1 ? 'opacity-30 pointer-events-none' : ''}" data-id="${escapeHtml(campo.id)}" title="Eliminar"><i class="fa-solid fa-trash"></i></button>
                </div>
            </div>
        `;
    }).join('');

    let draggedIdx = null;
    container.querySelectorAll('.draggable-campo-config').forEach(item => {
        item.addEventListener('dragstart', (e) => {
            draggedIdx = parseInt(item.getAttribute('data-index'), 10);
            e.dataTransfer.effectAllowed = 'move';
            setTimeout(() => item.classList.add('opacity-40', 'border-dashed'), 0);
        });
        item.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            const target = e.target.closest('.draggable-campo-config');
            if (target && target !== item) {
                const targetIdx = parseInt(target.getAttribute('data-index'), 10);
                target.classList.toggle('border-b-2', targetIdx > draggedIdx);
                target.classList.toggle('border-b-emerald-500', targetIdx > draggedIdx);
                target.classList.toggle('border-t-2', targetIdx < draggedIdx);
                target.classList.toggle('border-t-emerald-500', targetIdx < draggedIdx);
            }
        });
        item.addEventListener('dragleave', (e) => {
            const target = e.target.closest('.draggable-campo-config');
            if (target) {
                target.classList.remove('border-b-2', 'border-b-emerald-500', 'border-t-2', 'border-t-emerald-500');
            }
        });
        item.addEventListener('drop', async (e) => {
            e.preventDefault();
            const target = e.target.closest('.draggable-campo-config');
            if (!target || draggedIdx === null) return;
            target.classList.remove('border-b-2', 'border-b-emerald-500', 'border-t-2', 'border-t-emerald-500');
            const targetIdx = parseInt(target.getAttribute('data-index'), 10);
            if (draggedIdx !== targetIdx) {
                const newList = getCamposConfigurados();
                const [moved] = newList.splice(draggedIdx, 1);
                newList.splice(targetIdx, 0, moved);
                await persistirCamposConfig(newList);
            }
        });
        item.addEventListener('dragend', () => {
            item.classList.remove('opacity-40', 'border-dashed');
            container.querySelectorAll('.draggable-campo-config').forEach(el => {
                el.classList.remove('border-b-2', 'border-b-emerald-500', 'border-t-2', 'border-t-emerald-500');
            });
            draggedIdx = null;
        });
    });

    container.querySelectorAll('.chk-visible-campo-config').forEach(cb => {
        cb.addEventListener('change', async (e) => {
            const id = e.currentTarget.getAttribute('data-id');
            const visible = e.currentTarget.checked;
            const newList = getCamposConfigurados();
            const visiblesOtros = newList.filter(c => c.id !== id && c.visible !== false).length;
            if (!visible && visiblesOtros === 0) {
                e.currentTarget.checked = true;
                mostrarNotificacion('Debe haber al menos un campo visible', true);
                return;
            }
            const idx = newList.findIndex(c => c.id === id);
            if (idx !== -1) {
                newList[idx].visible = visible;
                if (campoEditandoId === id) {
                    const formVis = document.getElementById('input-campo-visible');
                    if (formVis) formVis.checked = visible;
                }
                await persistirCamposConfig(newList);
            }
        });
    });

    container.querySelectorAll('.btn-edit-campo-config').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-id');
            const campo = getCamposConfigurados().find(c => c.id === id);
            if (campo) cargarCampoEnFormulario(campo);
        });
    });

    container.querySelectorAll('.btn-move-up-campo').forEach(btn => {
        btn.addEventListener('click', async () => {
            const idx = parseInt(btn.getAttribute('data-index'), 10);
            if (idx <= 0) return;
            const newList = getCamposConfigurados();
            [newList[idx - 1], newList[idx]] = [newList[idx], newList[idx - 1]];
            await persistirCamposConfig(newList);
        });
    });

    container.querySelectorAll('.btn-move-down-campo').forEach(btn => {
        btn.addEventListener('click', async () => {
            const idx = parseInt(btn.getAttribute('data-index'), 10);
            const newList = getCamposConfigurados();
            if (idx >= newList.length - 1) return;
            [newList[idx], newList[idx + 1]] = [newList[idx + 1], newList[idx]];
            await persistirCamposConfig(newList);
        });
    });

    container.querySelectorAll('.btn-dup-campo-config').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-id');
            const newList = getCamposConfigurados();
            const orig = newList.find(c => c.id === id);
            if (!orig) return;
            const copia = normalizarCampoConfig({
                ...orig,
                id: `campo_${Date.now().toString(36)}`,
                nombre: `${orig.nombre} (Copia)`.slice(0, 48)
            });
            const origIdx = newList.findIndex(c => c.id === id);
            newList.splice(origIdx + 1, 0, copia);
            await persistirCamposConfig(newList, `Campo «${copia.nombre}» duplicado`);
            cargarCampoEnFormulario(copia);
        });
    });

    container.querySelectorAll('.btn-del-campo-config').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-id');
            const listaActual = getCamposConfigurados();
            if (listaActual.length <= 1) {
                mostrarNotificacion('Debe existir al menos un campo', true);
                return;
            }
            const campo = listaActual.find(c => c.id === id);
            if (!campo) return;
            const ok = await confirmarAccion(`¿Eliminar el campo «${campo.nombre}» del listado? Los ejercicios que ya lo usaban conservarán su diseño.`);
            if (!ok) return;

            const newList = listaActual.filter(c => c.id !== id);
            if (!newList.some(c => c.visible !== false)) {
                newList[0].visible = true;
            }
            await persistirCamposConfig(newList, `Campo «${campo.nombre}» eliminado`);
            if (campoEditandoId === id) {
                cargarCampoEnFormulario(newList[0]);
            }
        });
    });
}

