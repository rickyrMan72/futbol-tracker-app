import { auth } from './firebase-config.js';
import { ejerciciosApi } from './api/ejercicios.api.js';
import { mostrarNotificacion, bindModal, confirmarAccion } from './ui.js';
import { initCanvas, getCanvas, drawField, resizeCanvas, saveState, clearUndoStack, updateStepUI } from './components/pizarra.js';
import { poblarSelectCampos } from './components/campos-pizarra.js';
import { exportarEjercicioVideo } from './components/video-ejercicio.js';
import { equipoIdActivo } from './mod-jugadores.js';
import { todosLosEquipos } from './mod-equipos.js';

export let todosLosEjercicios = [];
let unsubEjercicios = null;
let viewModeEjercicios = localStorage.getItem('ejerciciosViewMode') || 'cards';
let ejerciciosEventsBound = false;
const contenedor = document.getElementById('lista-ejercicios-container');

function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function obtenerNombreEquipoActivo() {
    return todosLosEquipos.find(eq => eq.id === equipoIdActivo)?.nombre || '';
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

function configurarSelectorEquipoDestino(duplicar = false) {
    const wrap = document.getElementById('wrap-ejercicio-equipo-destino');
    const select = document.getElementById('input-ejercicio-equipo-destino');
    if (!wrap || !select) return;

    if (!duplicar) {
        wrap.classList.add('hidden');
        select.innerHTML = '';
        return;
    }

    const equiposDisponibles = obtenerEquiposDestinoDisponibles();
    const otrosEquipos = equiposDisponibles.filter(eq => eq.id !== equipoIdActivo);

    if (otrosEquipos.length === 0) {
        wrap.classList.add('hidden');
        select.innerHTML = '';
        return;
    }

    const equipoActual = equiposDisponibles.find(eq => eq.id === equipoIdActivo);
    const ordenados = equipoActual
        ? [equipoActual, ...otrosEquipos]
        : otrosEquipos;

    select.innerHTML = ordenados.map(eq => {
        const sufijoModalidad = eq.modalidad ? ` · ${eq.modalidad}` : '';
        const prefijoActual = eq.id === equipoIdActivo ? 'Equipo actual: ' : '';
        return `<option value="${escapeHtml(eq.id)}">${escapeHtml(`${prefijoActual}${eq.nombre || 'Equipo'}${sufijoModalidad}`)}</option>`;
    }).join('');

    if (equipoActual) {
        select.value = equipoActual.id;
    }
    wrap.classList.remove('hidden');
}

function obtenerSnapshotEjercicioModal() {
    const canvas = getCanvas();
    return {
        nombre: document.getElementById('input-nombre').value.trim() || 'Ejercicio sin título',
        categoria: document.getElementById('input-categoria').value || 'Táctico',
        modalidad: document.getElementById('input-modalidad').value || 'Ambos',
        tiempoRep: parseFloat(document.getElementById('input-tiempo-rep').value) || 0,
        repeticiones: parseInt(document.getElementById('input-reps').value, 10) || 1,
        descanso: parseFloat(document.getElementById('input-descanso').value) || 0,
        duracion: parseInt(document.getElementById('input-duracion').value, 10) || 0,
        intensidad: document.getElementById('input-intensidad').value || '',
        jugadores: document.getElementById('input-jugadores').value || '',
        material: document.getElementById('input-material').value || '',
        descripcion: document.getElementById('input-descripcion').value || '',
        pizarraFondo: document.getElementById('pizarra-fondo').value || 'completo',
        pizarraState: canvas ? JSON.stringify(canvas.toJSON([
            'id', 'isPlayer', 'isBall', 'isCone', 'isPortero', 'isPica', 'isMiniPorteria', 'isPorteria', 'isZonaRect', 'rectTrama', 'strokeUniform',
            'playerDorsal', 'playerNombre', 'playerColor', 'playerScale',
            'keyframes', 'isFieldLine', 'hasControls', 'hasBorders', 'lockScalingX', 'lockScalingY', 'lockRotation'
        ])) : null
    };
}

function cargarEjercicios() {
    if (unsubEjercicios) unsubEjercicios();
    if (!equipoIdActivo) {
        todosLosEjercicios = [];
        renderizar();
        return;
    }
    unsubEjercicios = ejerciciosApi.suscribir(equipoIdActivo, (ejercicios) => {
        todosLosEjercicios = ejercicios;
        renderizar();
    });
}

export function initEjercicios() {
    cargarEjercicios();
    poblarSelectCampos(document.getElementById('pizarra-fondo'));

    const btnViewCards = document.getElementById('btn-ejercicios-view-cards');
    const btnViewList = document.getElementById('btn-ejercicios-view-list');

    const updateViewButtons = () => {
        if (!btnViewCards || !btnViewList) return;
        if (viewModeEjercicios === 'cards') {
            btnViewCards.className = 'flex-1 sm:flex-none px-3 py-1.5 bg-white shadow-sm text-slate-800 rounded-md text-sm font-medium transition-all';
            btnViewList.className = 'flex-1 sm:flex-none px-3 py-1.5 text-slate-500 hover:text-slate-700 rounded-md text-sm font-medium transition-all';
        } else {
            btnViewList.className = 'flex-1 sm:flex-none px-3 py-1.5 bg-white shadow-sm text-slate-800 rounded-md text-sm font-medium transition-all';
            btnViewCards.className = 'flex-1 sm:flex-none px-3 py-1.5 text-slate-500 hover:text-slate-700 rounded-md text-sm font-medium transition-all';
        }
    };

    updateViewButtons();

    if (ejerciciosEventsBound) return;
    ejerciciosEventsBound = true;

    if (btnViewCards) {
        btnViewCards.addEventListener('click', () => {
            viewModeEjercicios = 'cards';
            localStorage.setItem('ejerciciosViewMode', 'cards');
            updateViewButtons();
            renderizar();
        });
    }

    if (btnViewList) {
        btnViewList.addEventListener('click', () => {
            viewModeEjercicios = 'list';
            localStorage.setItem('ejerciciosViewMode', 'list');
            updateViewButtons();
            renderizar();
        });
    }
    
    document.addEventListener('equipoModificado', () => {
        cargarEjercicios();
    });

    document.addEventListener('camposConfigActualizados', () => {
        const selFondo = document.getElementById('pizarra-fondo');
        if (!selFondo) return;
        const modal = document.getElementById('modal-ejercicio');
        const enEdicion = modal && !modal.classList.contains('hidden');
        poblarSelectCampos(selFondo, selFondo.value || null, { incluirOcultoActual: enEdicion });
    });

    const updateDuracion = () => {
        const tr = parseFloat(document.getElementById('input-tiempo-rep').value) || 0;
        const rep = parseFloat(document.getElementById('input-reps').value) || 0;
        const des = parseFloat(document.getElementById('input-descanso').value) || 0;
        document.getElementById('input-duracion').value = (tr * rep) + (des * rep);
    };
    document.getElementById('input-tiempo-rep').addEventListener('input', updateDuracion);
    document.getElementById('input-reps').addEventListener('input', updateDuracion);
    document.getElementById('input-descanso').addEventListener('input', updateDuracion);

    const resetEstadoModalEjercicio = () => {
        const form = document.getElementById('form-ejercicio');
        if (form) {
            form.reset();
            delete form.dataset.editId;
            delete form.dataset.mode;
        }
        configurarSelectorEquipoDestino(false);
    };

    const closeModEj = bindModal('modal-ejercicio', 'btn-open-modal', 'btn-close-modal', 'btn-cancel-modal', () => {
        resetEstadoModalEjercicio();
        poblarSelectCampos(document.getElementById('pizarra-fondo'), null, { incluirOcultoActual: false });
        document.querySelector('#modal-ejercicio h3').innerText = "Nuevo Ejercicio";
        
        setTimeout(() => {
            initCanvas();
        }, 50);
    }, resetEstadoModalEjercicio);
    
    document.getElementById('btn-save-modal').addEventListener('click', async (e) => {
        e.preventDefault();

        const canvas = getCanvas();
        if (canvas) {
            canvas.getObjects().forEach(o => {
                if (o.trajectories) {
                    o.traj_save = o.trajectories.map(t => t ? {x: t.x, y: t.y} : null);
                }
            });
        }

        const form = document.getElementById('form-ejercicio');
        const editId = form.dataset.editId;
        const esDuplicado = !editId && form.dataset.mode === 'duplicate';

        let equipoDestinoId = equipoIdActivo;
        if (esDuplicado) {
            const wrapDestino = document.getElementById('wrap-ejercicio-equipo-destino');
            const selectDestino = document.getElementById('input-ejercicio-equipo-destino');
            if (wrapDestino && !wrapDestino.classList.contains('hidden') && selectDestino?.value) {
                const equiposValidos = obtenerEquiposDestinoDisponibles();
                if (equiposValidos.some(eq => eq.id === selectDestino.value)) {
                    equipoDestinoId = selectDestino.value;
                }
            }
        }

        const data = {
            equipoId: equipoDestinoId,
            nombre: document.getElementById('input-nombre').value,
            categoria: document.getElementById('input-categoria').value,
            modalidad: document.getElementById('input-modalidad').value,
            tiempoRep: parseFloat(document.getElementById('input-tiempo-rep').value) || 0,
            repeticiones: parseInt(document.getElementById('input-reps').value) || 1,
            descanso: parseFloat(document.getElementById('input-descanso').value) || 0,
            duracion: parseInt(document.getElementById('input-duracion').value) || 0,
            intensidad: document.getElementById('input-intensidad').value,
            jugadores: document.getElementById('input-jugadores').value,
            material: document.getElementById('input-material').value,
            descripcion: document.getElementById('input-descripcion').value,
            pizarraFondo: document.getElementById('pizarra-fondo').value,
            pizarraState: canvas ? JSON.stringify(canvas.toJSON(['id', 'isPlayer', 'isBall', 'isCone', 'isPortero', 'isPica', 'isMiniPorteria', 'isPorteria', 'isZonaRect', 'rectTrama', 'strokeUniform', 'playerDorsal', 'playerNombre', 'playerColor', 'playerScale', 'keyframes', 'isFieldLine', 'hasControls', 'hasBorders', 'lockScalingX', 'lockScalingY', 'lockRotation'])) : null,
            pizarraImage: canvas ? canvas.toDataURL({ format: 'png', quality: 0.8, multiplier: 0.5 }) : null
        };
        if (!editId && auth.currentUser?.uid) {
            data.ownerId = auth.currentUser.uid;
        }
        if (!data.nombre) return alert("Rellena el nombre");
        
        try { 
            document.getElementById('btn-save-modal').disabled = true;
            document.getElementById('btn-save-modal').innerText = "Guardando...";
            
            if (editId) {
                await ejerciciosApi.actualizar(editId, data);
                mostrarNotificacion("Guardado con éxito");
            } else {
                await ejerciciosApi.crear(data);
                if (esDuplicado && equipoDestinoId && equipoDestinoId !== equipoIdActivo) {
                    const eqDest = todosLosEquipos.find(eq => eq.id === equipoDestinoId);
                    mostrarNotificacion(`Ejercicio copiado a «${eqDest?.nombre || 'otro equipo'}»`);
                } else {
                    mostrarNotificacion(esDuplicado ? "Ejercicio duplicado con éxito" : "Guardado con éxito");
                }
            }
            
            if(canvas) canvas.clear();
            closeModEj(); 
        } catch(err) { 
            console.error(err);
            mostrarNotificacion("Error al guardar", true); 
        } finally {
            document.getElementById('btn-save-modal').disabled = false;
            document.getElementById('btn-save-modal').innerText = "Guardar Ejercicio";
        }
    });

    const btnExportVideoModal = document.getElementById('btn-export-video-modal');
    if (btnExportVideoModal) {
        btnExportVideoModal.addEventListener('click', async () => {
            btnExportVideoModal.disabled = true;
            try {
                await exportarEjercicioVideo(obtenerSnapshotEjercicioModal(), {
                    equipoNombre: obtenerNombreEquipoActivo()
                });
            } finally {
                btnExportVideoModal.disabled = false;
            }
        });
    }

    // Event Delegation para Botones de la lista
    contenedor.addEventListener('click', async (e) => {
        const btnDel = e.target.closest('.btn-del');
        if (btnDel) {
            e.preventDefault();
            e.stopPropagation();
            const id = btnDel.getAttribute('data-id');
            if (await confirmarAccion('¿Eliminar este ejercicio de forma permanente?')) {
                try {
                    await ejerciciosApi.eliminar(id);
                    mostrarNotificacion("Ejercicio eliminado");
                } catch (error) {
                    console.error("Delete Error:", error);
                    alert("Error al eliminar el ejercicio. " + error.message);
                }
            }
            return;
        }

        const abrirModalEjercicio = (ej, { duplicar = false } = {}) => {
            const form = document.getElementById('form-ejercicio');
            const inputNombre = document.getElementById('input-nombre');

            inputNombre.value = duplicar ? `${(ej.nombre || 'Ejercicio').trim()} (Copia)` : (ej.nombre || '');
            document.getElementById('input-categoria').value = ej.categoria || 'Táctico';
            document.getElementById('input-modalidad').value = ej.modalidad || 'Ambos';
            document.getElementById('input-tiempo-rep').value = ej.tiempoRep || '';
            document.getElementById('input-reps').value = ej.repeticiones || 1;
            document.getElementById('input-descanso').value = ej.descanso || 0;
            document.getElementById('input-duracion').value = ej.duracion ?? 0;
            document.getElementById('input-intensidad').value = ej.intensidad || '';
            document.getElementById('input-jugadores').value = ej.jugadores || '';
            document.getElementById('input-material').value = ej.material || '';
            document.getElementById('input-descripcion').value = ej.descripcion || '';
            poblarSelectCampos(document.getElementById('pizarra-fondo'), ej.pizarraFondo || 'completo', { incluirOcultoActual: true });

            if (duplicar) {
                delete form.dataset.editId;
                form.dataset.mode = 'duplicate';
                document.querySelector('#modal-ejercicio h3').innerText = "Duplicar Ejercicio";
                configurarSelectorEquipoDestino(true);
            } else {
                form.dataset.editId = ej.id;
                delete form.dataset.mode;
                document.querySelector('#modal-ejercicio h3').innerText = "Editar Ejercicio";
                configurarSelectorEquipoDestino(false);
            }

            document.getElementById('modal-ejercicio').classList.remove('hidden');
            setTimeout(() => {
                initCanvas();
                const canvas = getCanvas();
                if (ej.pizarraState && canvas) {
                    canvas.loadFromJSON(ej.pizarraState, () => {
                        canvas.getObjects().forEach(o => {
                            // Translate old trajectories format mapping into keyframes 
                            if(o.traj_save) {
                                if (!o.keyframes) o.keyframes = {};
                                o.keyframes[1] = {x: o.left, y: o.top};
                                o.traj_save.forEach((t, i) => {
                                    if(t) {
                                        o.keyframes[i+2] = {x: t.x, y: t.y};
                                    }
                                });
                            }

                            // Remove old legacy field groups
                            if(o.type === 'group' && o.getObjects().length >= 5 && !o.isFieldLine && !o.isPlayer && !o.isBall && !o.isCone && !o.isPica && !o.isMiniPorteria && !o.isPorteria && !o.isZonaRect) {
                                canvas.remove(o);
                            }
                            // Keep resize/rotate controls enabled for tactical zone rectangles
                            if (o.isZonaRect) {
                                o.set({
                                    hasControls: true,
                                    hasBorders: true,
                                    lockScalingX: false,
                                    lockScalingY: false,
                                    lockRotation: false,
                                    strokeUniform: true,
                                    cornerColor: '#ffffff',
                                    cornerStrokeColor: '#0f172a',
                                    borderColor: 'rgba(255,255,255,0.9)',
                                    cornerSize: 8,
                                    transparentCorners: false
                                });
                            } else if (o.isPlayer || o.isBall || o.isCone || o.isPica || o.isMiniPorteria || o.isPorteria || o.text === '⚽' || o.type === 'group') {
                                // Ensure players, balls, cones, picas, goals, and any grouping are not resizable or rotatable via handles
                                if (!o.isFieldLine) {
                                    o.set('hasControls', false);
                                    o.set('hasBorders', true);
                                    o.set('lockScalingX', true);
                                    o.set('lockScalingY', true);
                                    o.set('lockRotation', true);
                                }
                            }
                        });
                        drawField(document.getElementById('pizarra-fondo').value);
                        resizeCanvas();
                        updateStepUI();
                        clearUndoStack();
                        saveState();
                    });
                }
                if (duplicar) {
                    inputNombre.focus();
                    inputNombre.select();
                }
            }, 50);
        };

        const btnEdit = e.target.closest('.btn-edit');
        if (btnEdit) {
            e.preventDefault();
            e.stopPropagation();
            const id = btnEdit.getAttribute('data-id');
            const ej = todosLosEjercicios.find(x => x.id === id);
            if (ej) {
                abrirModalEjercicio(ej, { duplicar: false });
            }
            return;
        }

        const btnDuplicate = e.target.closest('.btn-duplicate');
        if (btnDuplicate) {
            e.preventDefault();
            e.stopPropagation();
            const id = btnDuplicate.getAttribute('data-id');
            const ej = todosLosEjercicios.find(x => x.id === id);
            if (ej) {
                abrirModalEjercicio(ej, { duplicar: true });
            }
            return;
        }

        const btnExportVideo = e.target.closest('.btn-export-video');
        if (btnExportVideo) {
            e.preventDefault();
            e.stopPropagation();
            const id = btnExportVideo.getAttribute('data-id');
            const ej = todosLosEjercicios.find(x => x.id === id);
            if (ej) {
                await exportarEjercicioVideo(ej, {
                    equipoNombre: obtenerNombreEquipoActivo()
                });
            }
            return;
        }
    });
}

function renderizar() {
    const btnAdd = document.getElementById('btn-open-modal');
    if (!equipoIdActivo) {
        contenedor.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6';
        contenedor.innerHTML = `<div class="col-span-full py-10 text-slate-400 text-center"><p>Selecciona un equipo para ver los ejercicios.</p></div>`;
        if (btnAdd) btnAdd.disabled = true;
        return;
    }
    if (btnAdd) btnAdd.disabled = false;

    if (todosLosEjercicios.length === 0) {
        contenedor.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6';
        contenedor.innerHTML = `<div class="col-span-full py-10 text-slate-400 text-center"><p>No hay ejercicios en este equipo.</p></div>`;
        return;
    }

    if (viewModeEjercicios === 'list') {
        contenedor.className = 'w-full overflow-x-auto pb-4';
        contenedor.innerHTML = `
            <div class="min-w-full inline-block align-middle">
                <div class="overflow-hidden border border-slate-200 rounded-xl shadow-sm bg-white">
                    <table class="min-w-full divide-y divide-slate-200 text-left text-sm text-slate-600">
                        <thead class="bg-slate-50 text-slate-700 uppercase text-[11px] font-bold tracking-wider">
                            <tr>
                                <th scope="col" class="px-4 py-3">Ejercicio</th>
                                <th scope="col" class="px-4 py-3 text-center">Categoría</th>
                                <th scope="col" class="px-4 py-3">Tiempo / Carga</th>
                                <th scope="col" class="px-4 py-3">Jugadores / Material</th>
                                <th scope="col" class="px-4 py-3 text-right">Acciones</th>
                            </tr>
                        </thead>
                        <tbody id="table-ejercicios-body" class="divide-y divide-slate-100 bg-white"></tbody>
                    </table>
                </div>
            </div>
        `;

        const tbody = contenedor.querySelector('#table-ejercicios-body');
        todosLosEjercicios.forEach(ej => {
            const catColor = ej.categoria === 'Táctico'
                ? 'bg-blue-50 text-blue-700 border-blue-200'
                : (ej.categoria === 'Físico' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200');

            const thumbHTML = ej.pizarraImage
                ? `<img src="${ej.pizarraImage}" class="w-14 h-9 object-cover rounded-md border border-slate-200 bg-emerald-600 shrink-0" alt="${escapeHtml(ej.nombre)}">`
                : `<div class="w-14 h-9 rounded-md bg-slate-800 flex items-center justify-center text-slate-400 shrink-0"><i class="fa-solid fa-pen text-xs"></i></div>`;

            const tr = document.createElement('tr');
            tr.className = 'hover:bg-slate-50 transition-colors';
            tr.innerHTML = `
                <td class="px-4 py-3">
                    <div class="flex items-center gap-3 min-w-[220px]">
                        ${thumbHTML}
                        <div class="min-w-0">
                            <div class="font-bold text-slate-800 truncate max-w-[220px] sm:max-w-[300px]" title="${escapeHtml(ej.nombre)}">${escapeHtml(ej.nombre)}</div>
                            ${ej.descripcion ? `<div class="text-xs text-slate-500 truncate max-w-[220px] sm:max-w-[300px]" title="${escapeHtml(ej.descripcion)}">${escapeHtml(ej.descripcion)}</div>` : ''}
                        </div>
                    </div>
                </td>
                <td class="px-4 py-3 text-center whitespace-nowrap">
                    <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${catColor}">${escapeHtml(ej.categoria || 'Táctico')}</span>
                </td>
                <td class="px-4 py-3 whitespace-nowrap">
                    <div class="flex flex-wrap items-center gap-1.5 text-xs">
                        <span class="font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200"><i class="fa-regular fa-clock mr-1 text-slate-400"></i>${ej.duracion || 0}m</span>
                        ${(ej.repeticiones && ej.repeticiones > 1) ? `<span class="text-slate-600 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">${ej.repeticiones}x${ej.tiempoRep || 0}'</span>` : ''}
                        ${ej.intensidad ? `<span class="text-orange-700 bg-orange-50 px-2 py-0.5 rounded border border-orange-200"><i class="fa-solid fa-fire mr-1"></i>${escapeHtml(ej.intensidad)}</span>` : ''}
                    </div>
                </td>
                <td class="px-4 py-3">
                    <div class="text-xs text-slate-700 flex flex-wrap items-center gap-1.5">
                        ${ej.jugadores ? `<span class="bg-slate-100 px-2 py-0.5 rounded border border-slate-200 font-medium whitespace-nowrap"><i class="fa-solid fa-users mr-1 text-slate-400"></i>${escapeHtml(ej.jugadores)}</span>` : ''}
                        ${(ej.modalidad && ej.modalidad !== 'Ambos') ? `<span class="bg-slate-100 px-2 py-0.5 rounded border border-slate-200 font-medium whitespace-nowrap">${escapeHtml(ej.modalidad)}</span>` : ''}
                    </div>
                    ${ej.material ? `<div class="text-[11px] text-amber-700 truncate max-w-[180px] mt-1" title="${escapeHtml(ej.material)}"><i class="fa-solid fa-bullseye mr-1"></i>${escapeHtml(ej.material)}</div>` : ''}
                </td>
                <td class="px-4 py-3 text-right whitespace-nowrap">
                    <div class="flex items-center justify-end gap-1.5">
                        <button type="button" class="btn-export-video w-8 h-8 bg-slate-800 hover:bg-slate-900 text-white rounded-lg transition-colors shadow-sm flex items-center justify-center text-xs" data-id="${ej.id}" title="Exportar ejercicio en vídeo ligero para compartir">
                            <i class="fa-solid fa-video"></i>
                        </button>
                        <button type="button" class="require-editor btn-duplicate w-8 h-8 bg-white hover:bg-blue-50 text-blue-600 rounded-lg border border-slate-200 shadow-sm transition-colors flex items-center justify-center text-xs" data-id="${ej.id}" title="Duplicar ejercicio con otro nombre">
                            <i class="fa-regular fa-copy"></i>
                        </button>
                        <button type="button" class="require-editor btn-edit w-8 h-8 bg-white hover:bg-emerald-50 text-emerald-600 rounded-lg border border-slate-200 shadow-sm transition-colors flex items-center justify-center text-xs" data-id="${ej.id}" title="Editar ejercicio">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                        <button type="button" class="require-editor btn-del w-8 h-8 bg-white hover:bg-red-50 text-red-600 rounded-lg border border-slate-200 shadow-sm transition-colors flex items-center justify-center text-xs" data-id="${ej.id}" title="Eliminar ejercicio">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                </td>
            `;
            tbody.appendChild(tr);
        });
        return;
    }

    contenedor.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6';
    contenedor.innerHTML = '';
    todosLosEjercicios.forEach(ej => {
        let color = ej.categoria === 'Táctico' ? 'bg-blue-500' : (ej.categoria === 'Físico' ? 'bg-emerald-500' : 'bg-amber-500');
        
        let headerHTML = '';
        if (ej.pizarraImage) {
            headerHTML = `
            <div class="h-32 bg-emerald-600 relative overflow-hidden flex items-center justify-center">
                <img src="${ej.pizarraImage}" class="w-full h-full object-cover mix-blend-luminosity opacity-80 hover:mix-blend-normal hover:opacity-100 transition-all duration-300">
                <span class="absolute top-2 right-2 ${color} text-white text-xs px-2 py-1 rounded shadow">${ej.categoria}</span>
            </div>`;
        } else {
            headerHTML = `
            <div class="h-32 bg-slate-800 flex items-center justify-center relative">
                <i class="fa-solid fa-pen text-3xl text-slate-600"></i>
                <span class="absolute top-2 right-2 ${color} text-white text-xs px-2 py-1 rounded shadow">${ej.categoria}</span>
            </div>`;
        }

        const card = document.createElement('div');
        card.className = 'bg-white rounded-xl shadow-sm border overflow-hidden relative group hover:shadow-md transition-shadow flex flex-col h-full';
        
        const badgeDuracion = ej.duracion ? `<span class="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded flex-shrink-0 border border-slate-200" title="Duración Total"><i class="fa-regular fa-clock mr-1"></i>${ej.duracion}m</span>` : '';
        const badgeReps = (ej.repeticiones && ej.repeticiones > 1) ? `<span class="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded flex-shrink-0 border border-slate-200" title="Repeticiones"><i class="fa-solid fa-repeat mr-1"></i>${ej.repeticiones}x${ej.tiempoRep}'</span>` : '';
        const badgeIntensidad = ej.intensidad ? `<span class="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded flex-shrink-0 border border-slate-200" title="Intensidad"><i class="fa-solid fa-fire mr-1"></i>${ej.intensidad}</span>` : '';
        const badgeJugadores = ej.jugadores ? `<span class="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded flex-shrink-0 border border-slate-200" title="Jugadores"><i class="fa-solid fa-users mr-1"></i>${ej.jugadores}</span>` : '';
        const badgeModalidad = (ej.modalidad && ej.modalidad !== 'Ambos') ? `<span class="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded flex-shrink-0 border border-slate-200" title="Modalidad"><i class="fa-solid fa-futbol mr-1"></i>${ej.modalidad}</span>` : '';

        card.innerHTML = `
            <button class="require-editor btn-del absolute top-2 left-2 z-10 w-8 h-8 bg-red-500 hover:bg-red-600 text-white rounded-full drop-shadow-md flex items-center justify-center cursor-pointer transition-colors" title="Eliminar ejercicio" data-id="${ej.id}"><i class="fa-solid fa-trash pointer-events-none"></i></button>
            ${headerHTML}
            <div class="p-4 flex flex-col flex-1">
                <div class="flex flex-col gap-1 mb-2">
                    <h4 class="font-bold text-lg leading-tight text-slate-800">${ej.nombre}</h4>
                    <div class="flex flex-wrap gap-1 mt-1">
                        ${badgeDuracion}
                        ${badgeReps}
                        ${badgeIntensidad}
                        ${badgeJugadores}
                        ${badgeModalidad}
                    </div>
                </div>
                ${ej.material ? `<p class="text-[11px] font-medium text-amber-700 bg-amber-50 px-2 py-1 rounded border border-amber-100 mb-2 truncate"><i class="fa-solid fa-bullseye mr-1"></i>${ej.material}</p>` : ''}
                <p class="text-sm text-slate-500 line-clamp-3 mb-4 flex-1 whitespace-pre-wrap">${ej.descripcion}</p>
                <div class="flex items-center gap-2 mt-auto">
                    <button type="button" class="btn-export-video flex-1 py-2 px-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center justify-center gap-1.5" data-id="${ej.id}" title="Exportar ejercicio en vídeo ligero para compartir">
                        <i class="fa-solid fa-video"></i> Vídeo
                    </button>
                    <button type="button" class="require-editor btn-duplicate flex-1 py-2 px-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center justify-center gap-1" data-id="${ej.id}" title="Duplicar ejercicio con otro nombre">
                        <i class="fa-regular fa-copy"></i> Duplicar
                    </button>
                    <button type="button" class="require-editor btn-edit flex-1 py-2 px-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center justify-center gap-1" data-id="${ej.id}">
                        <i class="fa-solid fa-pen-to-square"></i> Editar
                    </button>
                </div>
            </div>
        `;
        contenedor.appendChild(card);
    });
}
