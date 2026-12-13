import { db, auth, collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot } from './firebase-config.js';
import { mostrarNotificacion, confirmarAccion } from './ui.js';
import { todosLosJugadores, equipoIdActivo, abrirFichaJugador } from './mod-jugadores.js';
import { todosLosEquipos, esEquipoTecnificacion, getRolActual } from './mod-equipos.js';
import {
    ESCALA_TECNIFICACION,
    FRECUENCIAS_EVALUACION,
    obtenerSeccionesPorPerfil,
    calcularPromediosEvaluacion,
    formatearMesNombre,
    formatearFechaCorta,
    esPorteroPosicion,
    perfilPorPosicion
} from './components/tecnificacion-criterios.js';
import {
    evaluacionesEquipo,
    setEvaluacionesEquipo,
    obtenerEvaluacionesPorJugador
} from './components/tecnificacion-store.js';
import { abrirInformeEvaluacionModal } from './components/pdf-evaluacion.js';

let initialized = false;
let unsubEvaluaciones = null;
let subscribedEquipoId = null;
let activePlayer = null;
let activeTab = 'perfil';
let editorDraft = null; // null cuando el formulario está cerrado
let evolucionChartInstance = null;

function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function getEquipoActivoObj() {
    return todosLosEquipos.find(e => e.id === equipoIdActivo) || null;
}

function isReadOnly() {
    return getRolActual() === 'viewer';
}

function handleTecnificacionFirestoreError(error, operationType, path) {
    const errInfo = {
        error: error instanceof Error ? error.message : String(error),
        code: error?.code || null,
        authInfo: {
            userId: auth.currentUser?.uid || null,
            email: auth.currentUser?.email || null,
            emailVerified: auth.currentUser?.emailVerified ?? null,
            isAnonymous: auth.currentUser?.isAnonymous ?? null,
            tenantId: auth.currentUser?.tenantId || null,
            providerInfo: auth.currentUser?.providerData?.map(provider => ({
                providerId: provider.providerId,
                email: provider.email
            })) || []
        },
        operationType,
        path
    };
    console.error('Firestore Error:', JSON.stringify(errInfo));
    return errInfo;
}

function getPrefsEquipo(equipoId = equipoIdActivo) {
    const eq = todosLosEquipos.find(e => e.id === equipoId);
    const esTec = eq?.modalidad === 'Tecnificación';
    const defaultSub = esTec
        ? `${eq?.nombre || 'Academia'}. Tecnificación de fútbol`
        : `${eq?.nombre || 'Equipo'} · ${eq?.modalidad || 'Fútbol'}`;
    const defaultPie = (eq?.nombre || 'FÚTBOL').toUpperCase();
    const defaultEntrenador = auth.currentUser?.displayName || eq?.creadoPorNombre || '';
    const fallback = {
        entrenador: defaultEntrenador,
        academiaSubtitulo: defaultSub,
        academiaPie: defaultPie,
        periodoDefault: 'Mensual'
    };
    if (!equipoId) return fallback;
    try {
        const raw = localStorage.getItem(`tecnificacion_prefs_${equipoId}`);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        return {
            entrenador: parsed.entrenador || fallback.entrenador,
            academiaSubtitulo: parsed.academiaSubtitulo || fallback.academiaSubtitulo,
            academiaPie: parsed.academiaPie || fallback.academiaPie,
            periodoDefault: parsed.periodoDefault || fallback.periodoDefault
        };
    } catch {
        return fallback;
    }
}

function savePrefsEquipo(equipoId, prefs) {
    if (!equipoId) return;
    try {
        const current = getPrefsEquipo(equipoId);
        localStorage.setItem(`tecnificacion_prefs_${equipoId}`, JSON.stringify({
            entrenador: prefs.entrenador ?? current.entrenador,
            academiaSubtitulo: prefs.academiaSubtitulo ?? current.academiaSubtitulo,
            academiaPie: prefs.academiaPie ?? current.academiaPie,
            periodoDefault: prefs.periodoDefault ?? current.periodoDefault
        }));
    } catch {
        // Ignorar errores de almacenamiento local
    }
}

function limpiarPuntuaciones(raw = {}) {
    const clean = {};
    if (!raw || typeof raw !== 'object') return clean;
    for (const [k, v] of Object.entries(raw)) {
        const n = parseInt(v, 10);
        if (Number.isInteger(n) && n >= 1 && n <= 5 && k && Object.keys(clean).length < 30) {
            clean[String(k).slice(0, 40)] = n;
        }
    }
    return clean;
}

function construirPayloadFirestore(draft, jug, existingDoc = null) {
    const hoy = new Date();
    const hoyStr = hoy.toISOString().split('T')[0];
    const fechaVal = (typeof draft.fecha === 'string' && draft.fecha.trim().length >= 8)
        ? draft.fecha.trim().slice(0, 20)
        : hoyStr;
    const mesVal = (typeof draft.mes === 'string' && /^\d{4}-\d{2}$/.test(draft.mes.trim()))
        ? draft.mes.trim()
        : fechaVal.slice(0, 7);
    const mesNombreVal = (String(draft.mesNombre || '').trim() || formatearMesNombre(mesVal)).toUpperCase().slice(0, 40);
    const perfilVal = draft.perfil === 'portero' ? 'portero' : 'jugador';
    const puntuacionesClean = limpiarPuntuaciones(draft.puntuaciones);
    const calc = calcularPromediosEvaluacion(puntuacionesClean, perfilVal);

    const payload = {
        equipoId: String(equipoIdActivo),
        jugadorId: String(existingDoc?.jugadorId || jug.id),
        ownerId: String(existingDoc?.ownerId || auth.currentUser?.uid || ''),
        fecha: fechaVal,
        mes: mesVal.slice(0, 20),
        mesNombre: mesNombreVal,
        periodo: String(draft.periodo || 'Mensual').trim().slice(0, 30),
        perfil: perfilVal,
        entrenador: String(draft.entrenador || '').trim().slice(0, 100),
        academiaSubtitulo: String(draft.academiaSubtitulo || '').trim().slice(0, 120),
        academiaPie: String(draft.academiaPie || '').trim().slice(0, 80),
        puntuaciones: puntuacionesClean,
        loMejor: String(draft.loMejor || '').trim().slice(0, 1500),
        objetivoProximo: String(draft.objetivoProximo || '').trim().slice(0, 1500),
        mediaGlobal: Number(calc.mediaGlobal || 0),
        updatedAt: Date.now()
    };

    if (existingDoc) {
        if (typeof existingDoc.createdAt === 'number') {
            payload.createdAt = existingDoc.createdAt;
        }
    } else {
        payload.createdAt = Date.now();
    }

    return payload;
}

async function guardarEvaluacionEnFirestore(draft, jug) {
    if (!auth.currentUser) {
        mostrarNotificacion('Debes iniciar sesión para guardar evaluaciones', true);
        return null;
    }
    if (!equipoIdActivo) {
        mostrarNotificacion('Selecciona un equipo primero', true);
        return null;
    }
    if (isReadOnly()) {
        mostrarNotificacion('Modo solo lectura: no puedes guardar evaluaciones', true);
        return null;
    }

    const existingDoc = draft.id
        ? evaluacionesEquipo.find(ev => ev.id === draft.id) || null
        : null;

    const payload = construirPayloadFirestore(draft, jug, existingDoc);

    savePrefsEquipo(equipoIdActivo, {
        entrenador: payload.entrenador,
        academiaSubtitulo: payload.academiaSubtitulo,
        academiaPie: payload.academiaPie,
        periodoDefault: payload.periodo
    });

    const colPath = `equipos/${equipoIdActivo}/evaluaciones`;
    const colRef = collection(db, 'equipos', equipoIdActivo, 'evaluaciones');

    if (existingDoc) {
        const docPath = `${colPath}/${existingDoc.id}`;
        try {
            await updateDoc(doc(db, 'equipos', equipoIdActivo, 'evaluaciones', existingDoc.id), payload);
            mostrarNotificacion('Evaluación actualizada');
            return existingDoc.id;
        } catch (err) {
            handleTecnificacionFirestoreError(err, 'update', docPath);
            throw err;
        }
    }

    try {
        const docRef = await addDoc(colRef, payload);
        mostrarNotificacion('Evaluación guardada en el histórico');
        return docRef.id;
    } catch (err) {
        handleTecnificacionFirestoreError(err, 'create', colPath);
        throw err;
    }
}

function syncSubscription() {
    const activo = Boolean(auth.currentUser && equipoIdActivo);
    const targetEquipoId = activo ? equipoIdActivo : null;

    if (subscribedEquipoId === targetEquipoId) {
        renderBannerPlantilla();
        return;
    }

    if (unsubEvaluaciones) {
        unsubEvaluaciones();
        unsubEvaluaciones = null;
    }
    subscribedEquipoId = targetEquipoId;

    if (!targetEquipoId) {
        setEvaluacionesEquipo([]);
        renderBannerPlantilla();
        document.dispatchEvent(new Event('evaluacionesActualizadas'));
        return;
    }

    const listPath = `equipos/${targetEquipoId}/evaluaciones`;
    const ref = collection(db, 'equipos', targetEquipoId, 'evaluaciones');
    unsubEvaluaciones = onSnapshot(ref, (snapshot) => {
        const lista = [];
        snapshot.forEach(docSnap => lista.push({ id: docSnap.id, ...docSnap.data() }));
        setEvaluacionesEquipo(lista);
        renderBannerPlantilla();
        document.dispatchEvent(new Event('evaluacionesActualizadas'));
        if (activePlayer && activeTab === 'evaluacion' && !editorDraft) {
            renderTabEvaluacion(activePlayer);
        }
    }, (err) => {
        if (err.code !== 'permission-denied' || auth.currentUser) {
            handleTecnificacionFirestoreError(err, 'list', listPath);
        }
    });
}

function crearBorradorEvaluacion(jug, baseEval = null, esEdicion = false) {
    const prefs = getPrefsEquipo();
    const hoy = new Date();
    const hoyStr = hoy.toISOString().split('T')[0];
    const mesActual = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
    const perfilDetectado = perfilPorPosicion(jug?.posicion);
    const perfilBase = baseEval?.perfil === 'portero'
        ? 'portero'
        : (baseEval?.perfil === 'jugador' ? 'jugador' : null);

    if (baseEval && esEdicion) {
        return {
            id: baseEval.id,
            fecha: baseEval.fecha || hoyStr,
            mes: baseEval.mes || mesActual,
            mesNombre: baseEval.mesNombre || formatearMesNombre(baseEval.mes || mesActual),
            periodo: baseEval.periodo || prefs.periodoDefault || 'Mensual',
            perfil: perfilBase || perfilDetectado,
            entrenador: baseEval.entrenador || prefs.entrenador || '',
            academiaSubtitulo: baseEval.academiaSubtitulo || prefs.academiaSubtitulo,
            academiaPie: baseEval.academiaPie || prefs.academiaPie,
            puntuaciones: { ...(baseEval.puntuaciones || {}) },
            loMejor: baseEval.loMejor || '',
            objetivoProximo: baseEval.objetivoProximo || ''
        };
    }

    const fecha = hoyStr;
    const mes = mesActual;
    return {
        id: '',
        fecha,
        mes,
        mesNombre: formatearMesNombre(mes),
        periodo: prefs.periodoDefault || 'Mensual',
        perfil: perfilBase || perfilDetectado,
        entrenador: baseEval?.entrenador || prefs.entrenador || '',
        academiaSubtitulo: baseEval?.academiaSubtitulo || prefs.academiaSubtitulo,
        academiaPie: baseEval?.academiaPie || prefs.academiaPie,
        puntuaciones: baseEval ? { ...(baseEval.puntuaciones || {}) } : {},
        loMejor: '',
        objetivoProximo: ''
    };
}

function abrirInformeParaJugador(jug, evaluacion = null) {
    if (!jug) return;
    const eq = getEquipoActivoObj();
    const prefs = getPrefsEquipo();
    const evalsJug = obtenerEvaluacionesPorJugador(jug.id);
    const hoy = new Date();
    const mesActual = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
    const evalTarget = evaluacion
        || evalsJug.find(ev => ev.mes === mesActual)
        || null;

    abrirInformeEvaluacionModal({
        jugador: jug,
        equipoNombre: eq?.nombre || '',
        evaluacion: evalTarget,
        entrenadorDefault: prefs.entrenador,
        subtituloDefault: prefs.academiaSubtitulo,
        pieDefault: prefs.academiaPie,
        readOnly: isReadOnly(),
        onMonthSelected: (ym) => {
            const listaMes = obtenerEvaluacionesPorJugador(jug.id).filter(ev => ev.mes === ym);
            return listaMes.length > 0 ? listaMes[0] : null;
        },
        onSave: async (modalData) => {
            try {
                const draftToSave = {
                    id: modalData.evaluacionId || '',
                    fecha: modalData.fecha,
                    mes: modalData.mes,
                    mesNombre: modalData.mesNombre,
                    periodo: modalData.periodo || 'Mensual',
                    perfil: modalData.perfil,
                    entrenador: modalData.entrenador,
                    academiaSubtitulo: modalData.academiaSubtitulo,
                    academiaPie: modalData.academiaPie,
                    puntuaciones: modalData.puntuaciones,
                    loMejor: modalData.loMejor,
                    objetivoProximo: modalData.objetivoProximo
                };
                const savedId = await guardarEvaluacionEnFirestore(draftToSave, jug);
                return savedId;
            } catch (err) {
                console.error('Error guardando desde informe mensual:', err);
                const msg = err?.code === 'permission-denied'
                    ? 'Sin permisos en Firestore: revisa que las reglas de "evaluaciones" estén publicadas en este proyecto.'
                    : 'Error al guardar el informe en el histórico';
                mostrarNotificacion(msg, true);
                return null;
            }
        }
    });
}

function renderBannerPlantilla() {
    const banner = document.getElementById('tecnificacion-plantilla-banner');
    if (!banner) return;

    if (!equipoIdActivo) {
        banner.classList.add('hidden');
        banner.innerHTML = '';
        return;
    }

    banner.classList.remove('hidden');

    const eq = getEquipoActivoObj();
    const esTec = esEquipoTecnificacion(equipoIdActivo);
    const jugadoresEquipo = todosLosJugadores.filter(j => j.equipoId === equipoIdActivo);
    const hoy = new Date();
    const mesActual = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
    const mesNombre = formatearMesNombre(mesActual);

    const evaluadosMesIds = new Set(
        evaluacionesEquipo
            .filter(ev => ev.mes === mesActual)
            .map(ev => ev.jugadorId)
    );
    const evaluadosMes = jugadoresEquipo.filter(j => evaluadosMesIds.has(j.id)).length;
    const totalEvaluaciones = evaluacionesEquipo.length;

    const prevSelectedId = document.getElementById('tec-banner-select-jugador')?.value || '';
    const optionsJug = jugadoresEquipo.length > 0
        ? jugadoresEquipo.map(j => `<option value="${j.id}">#${j.dorsal ?? '-'} ${escapeHtml(j.nombre)} (${escapeHtml(j.posicion || 'Jugador')})</option>`).join('')
        : '<option value="">Sin jugadores en plantilla</option>';

    const readOnly = isReadOnly();

    if (esTec) {
        banner.innerHTML = `
            <div class="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white rounded-2xl p-4 sm:p-5 shadow-md border border-slate-700/60 mb-6">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div class="space-y-1">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[11px] font-bold uppercase tracking-wider">
                                <i class="fa-solid fa-graduation-cap"></i> Tecnificación
                            </span>
                            <span class="text-xs text-slate-300 font-medium">${escapeHtml(eq?.nombre || '')}</span>
                        </div>
                        <h3 class="text-base sm:text-lg font-bold tracking-tight">Seguimiento Técnico e Informes Mensuales</h3>
                        <p class="text-xs text-slate-300">
                            <strong class="text-white">${evaluadosMes}/${jugadoresEquipo.length}</strong> evaluados en ${escapeHtml(mesNombre)} ·
                            <strong class="text-amber-300">${totalEvaluaciones}</strong> ${totalEvaluaciones === 1 ? 'evaluación histórica' : 'evaluaciones históricas'}
                        </p>
                    </div>

                    <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                        <select id="tec-banner-select-jugador" class="px-3 py-2 rounded-lg bg-white/10 border border-white/20 text-white text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-400 [&>option]:text-slate-900 min-w-[200px]" ${jugadoresEquipo.length === 0 ? 'disabled' : ''}>
                            ${optionsJug}
                        </select>
                        ${readOnly ? '' : `
                        <button type="button" id="tec-banner-btn-evaluar" class="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 shrink-0" ${jugadoresEquipo.length === 0 ? 'disabled' : ''}>
                            <i class="fa-solid fa-clipboard-check"></i> Evaluar / Histórico
                        </button>`}
                        <button type="button" id="tec-banner-btn-informe" class="px-3.5 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 rounded-lg text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-1.5 shrink-0" ${jugadoresEquipo.length === 0 ? 'disabled' : ''}>
                            <i class="fa-solid fa-file-pdf"></i> Informe Mensual
                        </button>
                    </div>
                </div>
            </div>
        `;
    } else {
        banner.innerHTML = `
            <div class="bg-white rounded-xl p-3.5 sm:px-4 sm:py-3 shadow-xs border border-slate-200 mb-6">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div class="flex items-center gap-3 min-w-0">
                        <span class="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center shrink-0">
                            <i class="fa-solid fa-clipboard-check"></i>
                        </span>
                        <div class="min-w-0">
                            <div class="flex flex-wrap items-center gap-2">
                                <h3 class="text-sm font-bold text-slate-800">Evaluación y Progresión de Plantilla</h3>
                                <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">${evaluadosMes}/${jugadoresEquipo.length} en ${escapeHtml(mesNombre)}</span>
                            </div>
                            <p class="text-xs text-slate-500 truncate">${totalEvaluaciones} ${totalEvaluaciones === 1 ? 'evaluación registrada' : 'evaluaciones registradas'} · Seguimiento periódico e informes mensuales</p>
                        </div>
                    </div>

                    <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <select id="tec-banner-select-jugador" class="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 min-w-[190px]" ${jugadoresEquipo.length === 0 ? 'disabled' : ''}>
                            ${optionsJug}
                        </select>
                        ${readOnly ? '' : `
                        <button type="button" id="tec-banner-btn-evaluar" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 shrink-0" ${jugadoresEquipo.length === 0 ? 'disabled' : ''}>
                            <i class="fa-solid fa-clipboard-check"></i> Evaluar
                        </button>`}
                        <button type="button" id="tec-banner-btn-informe" class="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shrink-0" ${jugadoresEquipo.length === 0 ? 'disabled' : ''}>
                            <i class="fa-solid fa-file-pdf"></i> Informe Mensual
                        </button>
                    </div>
                </div>
            </div>
        `;
    }

    const sel = document.getElementById('tec-banner-select-jugador');
    if (sel && prevSelectedId && jugadoresEquipo.some(j => j.id === prevSelectedId)) {
        sel.value = prevSelectedId;
    }
    document.getElementById('tec-banner-btn-evaluar')?.addEventListener('click', () => {
        const jugId = sel?.value;
        const jug = jugadoresEquipo.find(j => j.id === jugId);
        if (jug) abrirFichaJugador(jug, 'evaluacion');
    });
    document.getElementById('tec-banner-btn-informe')?.addEventListener('click', () => {
        const jugId = sel?.value;
        const jug = jugadoresEquipo.find(j => j.id === jugId);
        if (jug) abrirInformeParaJugador(jug);
    });
}

function renderFormularioEvaluacionHTML(jug) {
    if (!editorDraft) return '';
    const secciones = obtenerSeccionesPorPerfil(editorDraft.perfil);
    const calc = calcularPromediosEvaluacion(editorDraft.puntuaciones, editorDraft.perfil);
    const evalsJug = obtenerEvaluacionesPorJugador(jug.id);
    const hayPrevia = evalsJug.length > 0;

    const legendHTML = ESCALA_TECNIFICACION.map(item => `
        <span class="inline-flex items-center gap-1 text-[11px] bg-white px-2 py-0.5 rounded border border-slate-200">
            <strong class="text-slate-900">${item.valor}</strong>
            <span class="text-slate-600">${escapeHtml(item.texto)}</span>
        </span>
    `).join('');

    const freqOptions = FRECUENCIAS_EVALUACION.map(f =>
        `<option value="${escapeHtml(f)}" ${editorDraft.periodo === f ? 'selected' : ''}>${escapeHtml(f)}</option>`
    ).join('');

    const matrixHTML = secciones.map(sec => {
        const mediaSec = calc.porSeccion[sec.id];
        const rows = sec.criterios.map(c => {
            const val = Number(editorDraft.puntuaciones?.[c.key] || 0);
            const btns = [1, 2, 3, 4, 5].map(n => {
                const selected = val === n;
                return `
                    <button type="button"
                        data-draft-key="${escapeHtml(c.key)}"
                        data-draft-val="${n}"
                        class="tec-draft-score-btn w-8 h-7 sm:w-9 sm:h-7 rounded text-xs font-bold transition-all ${
                            selected
                                ? 'bg-yellow-300 text-slate-950 ring-2 ring-amber-400 shadow-xs scale-105'
                                : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200'
                        }">
                        ${n}
                    </button>
                `;
            }).join('');

            return `
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 border-t border-slate-100 bg-white">
                    <span class="text-xs sm:text-sm font-medium text-slate-800">${escapeHtml(c.label)}</span>
                    <div class="flex items-center gap-1.5 shrink-0">${btns}</div>
                </div>
            `;
        }).join('');

        return `
            <div class="rounded-xl border border-slate-200 overflow-hidden">
                <div class="bg-[#132238] text-white px-3 py-2 flex items-center justify-between">
                    <span class="text-xs font-extrabold tracking-wider uppercase">${escapeHtml(sec.titulo)}</span>
                    <span class="text-[11px] font-bold text-amber-300">${mediaSec !== null ? `${mediaSec.toFixed(1)} / 5` : '—'}</span>
                </div>
                <div>${rows}</div>
            </div>
        `;
    }).join('');

    return `
        <div class="bg-slate-50 border border-emerald-200 rounded-xl p-4 space-y-4 shadow-xs">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                    <h4 class="text-sm font-extrabold text-slate-800 flex items-center gap-2">
                        <i class="fa-solid fa-pen-to-square text-emerald-600"></i>
                        ${editorDraft.id ? 'Editar Evaluación del Histórico' : 'Nueva Evaluación Periódica'}
                    </h4>
                    <p class="text-[11px] text-slate-500 mt-0.5">
                        Media actual: <strong id="tec-draft-media-lbl" class="text-slate-800">${calc.mediaGlobal > 0 ? `${calc.mediaGlobal.toFixed(2)} / 5` : 'Sin puntuaciones'}</strong>
                    </p>
                </div>
                <div class="flex items-center gap-2">
                    ${hayPrevia && !editorDraft.id ? `
                    <button type="button" id="tec-btn-copiar-ultima" class="px-2.5 py-1.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold transition-colors">
                        <i class="fa-solid fa-copy mr-1"></i> Copiar última
                    </button>` : ''}
                    <button type="button" id="tec-btn-cancel-form" class="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-300 rounded-lg text-xs font-semibold transition-colors">
                        Cerrar formulario
                    </button>
                </div>
            </div>

            <!-- Metadatos -->
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                    <label for="tec-form-fecha" class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Fecha</label>
                    <input type="date" id="tec-form-fecha" value="${escapeHtml(editorDraft.fecha)}" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white">
                </div>
                <div>
                    <label for="tec-form-periodo" class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Frecuencia</label>
                    <select id="tec-form-periodo" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white">${freqOptions}</select>
                </div>
                <div>
                    <label for="tec-form-mes" class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Mes informe</label>
                    <input type="month" id="tec-form-mes" value="${escapeHtml(editorDraft.mes)}" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white">
                </div>
                <div>
                    <label for="tec-form-perfil" class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Plantilla (${esPorteroPosicion(jug?.posicion) ? 'Portero' : 'Jugador'})</label>
                    <select id="tec-form-perfil" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white">
                        <option value="jugador" ${editorDraft.perfil !== 'portero' ? 'selected' : ''}>Jugador de campo</option>
                        <option value="portero" ${editorDraft.perfil === 'portero' ? 'selected' : ''}>Portero</option>
                    </select>
                </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                    <label for="tec-form-entrenador" class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Entrenador</label>
                    <input type="text" id="tec-form-entrenador" maxlength="100" value="${escapeHtml(editorDraft.entrenador)}" placeholder="Nombre entrenador" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white">
                </div>
                <div>
                    <label for="tec-form-subtitulo" class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Subtítulo cabecera</label>
                    <input type="text" id="tec-form-subtitulo" maxlength="120" value="${escapeHtml(editorDraft.academiaSubtitulo)}" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white">
                </div>
                <div>
                    <label for="tec-form-pie" class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Pie academia</label>
                    <input type="text" id="tec-form-pie" maxlength="80" value="${escapeHtml(editorDraft.academiaPie)}" class="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white uppercase">
                </div>
            </div>

            <!-- Leyenda escala -->
            <div class="flex flex-wrap gap-1.5">${legendHTML}</div>

            <!-- Matrices de criterios -->
            <div class="space-y-3">${matrixHTML}</div>

            <!-- Textos -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                    <label for="tec-form-lomejor" class="block text-[10px] font-bold uppercase text-slate-600 mb-1">Lo mejor del mes</label>
                    <textarea id="tec-form-lomejor" rows="3" maxlength="1500" placeholder="Aspectos destacados, evolución observada..." class="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs bg-white resize-y">${escapeHtml(editorDraft.loMejor)}</textarea>
                </div>
                <div>
                    <label for="tec-form-objetivo" class="block text-[10px] font-bold uppercase text-slate-600 mb-1">Objetivo para el próximo mes</label>
                    <textarea id="tec-form-objetivo" rows="3" maxlength="1500" placeholder="Foco principal para próximas sesiones..." class="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs bg-white resize-y">${escapeHtml(editorDraft.objetivoProximo)}</textarea>
                </div>
            </div>

            <div class="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button type="button" id="tec-btn-save-eval" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5">
                    <i class="fa-solid fa-floppy-disk"></i> Guardar Evaluación
                </button>
                <button type="button" id="tec-btn-save-and-pdf" class="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5">
                    <i class="fa-solid fa-file-pdf"></i> Guardar y Generar Informe
                </button>
            </div>
        </div>
    `;
}

function renderEvolucionChart(evalsDesc) {
    if (evolucionChartInstance) {
        evolucionChartInstance.destroy();
        evolucionChartInstance = null;
    }

    const canvas = document.getElementById('tecnificacion-evolucion-chart');
    if (!canvas || !window.Chart || !evalsDesc || evalsDesc.length === 0) return;

    const crono = [...evalsDesc].reverse();
    const labels = crono.map(ev => `${formatearFechaCorta(ev.fecha)} (${(ev.periodo || '').slice(0, 3)})`);

    const seriesPorSec = (secId) => crono.map(ev => {
        const calc = calcularPromediosEvaluacion(ev.puntuaciones || {}, ev.perfil || 'jugador');
        return calc.porSeccion[secId];
    });

    const mediasGlobales = crono.map(ev => {
        const m = Number(ev.mediaGlobal);
        if (Number.isFinite(m) && m > 0) return m;
        return calcularPromediosEvaluacion(ev.puntuaciones || {}, ev.perfil || 'jugador').mediaGlobal || null;
    });

    evolucionChartInstance = new window.Chart(canvas.getContext('2d'), {
        type: 'line',
        data: {
            labels,
            datasets: [
                {
                    label: 'Media Global',
                    data: mediasGlobales,
                    borderColor: '#0f172a',
                    backgroundColor: '#0f172a',
                    borderWidth: 2.5,
                    pointRadius: 4,
                    tension: 0.25,
                    spanGaps: true
                },
                {
                    label: 'Técnico',
                    data: seriesPorSec('tecnico'),
                    borderColor: '#2563eb',
                    backgroundColor: '#2563eb',
                    borderWidth: 1.8,
                    pointRadius: 3,
                    tension: 0.25,
                    spanGaps: true
                },
                {
                    label: 'Táctico',
                    data: seriesPorSec('tactico'),
                    borderColor: '#10b981',
                    backgroundColor: '#10b981',
                    borderWidth: 1.8,
                    pointRadius: 3,
                    tension: 0.25,
                    spanGaps: true
                },
                {
                    label: 'Físico',
                    data: seriesPorSec('fisico'),
                    borderColor: '#f59e0b',
                    backgroundColor: '#f59e0b',
                    borderWidth: 1.8,
                    pointRadius: 3,
                    tension: 0.25,
                    spanGaps: true
                },
                {
                    label: 'Psicológico',
                    data: seriesPorSec('psicologico'),
                    borderColor: '#8b5cf6',
                    backgroundColor: '#8b5cf6',
                    borderWidth: 1.8,
                    pointRadius: 3,
                    tension: 0.25,
                    spanGaps: true
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'top',
                    labels: { boxWidth: 10, font: { size: 11 } }
                }
            },
            scales: {
                y: {
                    min: 1,
                    max: 5,
                    ticks: { stepSize: 1, font: { size: 10 } },
                    grid: { color: 'rgba(226, 232, 240, 0.7)' }
                },
                x: {
                    ticks: { font: { size: 10 } },
                    grid: { display: false }
                }
            }
        }
    });
}

function bindTabEvaluacionEvents(jug, evalsJug) {
    const readOnly = isReadOnly();

    document.getElementById('tec-btn-nueva-eval')?.addEventListener('click', () => {
        if (readOnly) return;
        editorDraft = crearBorradorEvaluacion(jug, null, false);
        renderTabEvaluacion(jug);
    });

    document.getElementById('tec-btn-abrir-informe')?.addEventListener('click', () => {
        abrirInformeParaJugador(jug, evalsJug[0] || null);
    });

    if (editorDraft) {
        document.getElementById('tec-btn-cancel-form')?.addEventListener('click', () => {
            editorDraft = null;
            renderTabEvaluacion(jug);
        });

        document.getElementById('tec-btn-copiar-ultima')?.addEventListener('click', () => {
            const ultima = evalsJug[0];
            if (!ultima) return;
            editorDraft.perfil = ultima.perfil || editorDraft.perfil;
            editorDraft.puntuaciones = { ...(ultima.puntuaciones || {}) };
            editorDraft.entrenador = ultima.entrenador || editorDraft.entrenador;
            editorDraft.academiaSubtitulo = ultima.academiaSubtitulo || editorDraft.academiaSubtitulo;
            editorDraft.academiaPie = ultima.academiaPie || editorDraft.academiaPie;
            renderTabEvaluacion(jug);
            mostrarNotificacion('Puntuaciones copiadas de la última evaluación');
        });

        document.getElementById('tec-form-fecha')?.addEventListener('change', (e) => {
            if (!editorDraft) return;
            editorDraft.fecha = e.target.value;
            if (/^\d{4}-\d{2}/.test(e.target.value)) {
                editorDraft.mes = e.target.value.slice(0, 7);
                editorDraft.mesNombre = formatearMesNombre(editorDraft.mes);
                const mesEl = document.getElementById('tec-form-mes');
                if (mesEl) mesEl.value = editorDraft.mes;
            }
        });

        document.getElementById('tec-form-periodo')?.addEventListener('change', (e) => {
            if (editorDraft) editorDraft.periodo = e.target.value;
        });

        document.getElementById('tec-form-mes')?.addEventListener('change', (e) => {
            if (!editorDraft) return;
            editorDraft.mes = e.target.value;
            editorDraft.mesNombre = formatearMesNombre(e.target.value);
        });

        const perfilSelectEl = document.getElementById('tec-form-perfil');
        if (perfilSelectEl) {
            perfilSelectEl.value = editorDraft.perfil === 'portero' ? 'portero' : 'jugador';
            perfilSelectEl.addEventListener('change', (e) => {
                if (!editorDraft) return;
                editorDraft.perfil = e.target.value === 'portero' ? 'portero' : 'jugador';
                renderTabEvaluacion(jug);
            });
        }

        const bindInput = (id, key) => {
            document.getElementById(id)?.addEventListener('input', (e) => {
                if (editorDraft) editorDraft[key] = e.target.value;
            });
        };
        bindInput('tec-form-entrenador', 'entrenador');
        bindInput('tec-form-subtitulo', 'academiaSubtitulo');
        bindInput('tec-form-pie', 'academiaPie');
        bindInput('tec-form-lomejor', 'loMejor');
        bindInput('tec-form-objetivo', 'objetivoProximo');

        document.querySelectorAll('.tec-draft-score-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                if (!editorDraft) return;
                const key = btn.getAttribute('data-draft-key');
                const val = parseInt(btn.getAttribute('data-draft-val'), 10);
                if (!key || !Number.isFinite(val)) return;
                if (Number(editorDraft.puntuaciones[key]) === val) {
                    delete editorDraft.puntuaciones[key];
                } else {
                    editorDraft.puntuaciones[key] = val;
                }
                renderTabEvaluacion(jug);
            });
        });

        const handleSave = async (abrirInformeDespues = false) => {
            if (!editorDraft) return;
            const draftCopy = { ...editorDraft, puntuaciones: { ...(editorDraft.puntuaciones || {}) } };
            try {
                const savedId = await guardarEvaluacionEnFirestore(draftCopy, jug);
                if (!savedId) return;
                editorDraft = null;
                const savedEval = { ...draftCopy, id: savedId };
                renderTabEvaluacion(jug);
                if (abrirInformeDespues) {
                    abrirInformeParaJugador(jug, savedEval);
                }
            } catch (err) {
                console.error('Error guardando evaluación:', err);
                const msg = err?.code === 'permission-denied'
                    ? 'Sin permisos en Firestore: revisa que las reglas de "evaluaciones" estén publicadas en este proyecto.'
                    : 'Error al guardar la evaluación';
                mostrarNotificacion(msg, true);
            }
        };

        document.getElementById('tec-btn-save-eval')?.addEventListener('click', () => handleSave(false));
        document.getElementById('tec-btn-save-and-pdf')?.addEventListener('click', () => handleSave(true));
    }

    document.querySelectorAll('.tec-hist-btn-pdf').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-id');
            const ev = evalsJug.find(x => x.id === id);
            if (ev) abrirInformeParaJugador(jug, ev);
        });
    });

    document.querySelectorAll('.tec-hist-btn-edit').forEach(btn => {
        btn.addEventListener('click', () => {
            if (readOnly) return;
            const id = btn.getAttribute('data-id');
            const ev = evalsJug.find(x => x.id === id);
            if (!ev) return;
            editorDraft = crearBorradorEvaluacion(jug, ev, true);
            renderTabEvaluacion(jug);
        });
    });

    document.querySelectorAll('.tec-hist-btn-base').forEach(btn => {
        btn.addEventListener('click', () => {
            if (readOnly) return;
            const id = btn.getAttribute('data-id');
            const ev = evalsJug.find(x => x.id === id);
            if (!ev) return;
            editorDraft = crearBorradorEvaluacion(jug, ev, false);
            renderTabEvaluacion(jug);
            mostrarNotificacion('Nueva evaluación iniciada usando esta como plantilla');
        });
    });

    document.querySelectorAll('.tec-hist-btn-del').forEach(btn => {
        btn.addEventListener('click', async () => {
            if (readOnly || !equipoIdActivo) return;
            const id = btn.getAttribute('data-id');
            if (!id) return;
            if (await confirmarAccion('¿Eliminar esta evaluación del histórico de forma permanente?')) {
                try {
                    await deleteDoc(doc(db, 'equipos', equipoIdActivo, 'evaluaciones', id));
                    mostrarNotificacion('Evaluación eliminada');
                } catch (err) {
                    handleTecnificacionFirestoreError(err, 'delete', `equipos/${equipoIdActivo}/evaluaciones/${id}`);
                    mostrarNotificacion('Error al eliminar la evaluación', true);
                }
            }
        });
    });
}

function renderTabEvaluacion(jug) {
    const container = document.getElementById('tab-content-jug-evaluacion');
    if (!container || !jug) return;

    const evalsJug = obtenerEvaluacionesPorJugador(jug.id);
    const ultima = evalsJug[0] || null;
    const previa = evalsJug[1] || null;
    const perfilDefault = ultima?.perfil || perfilPorPosicion(jug.posicion);
    const calcUlt = ultima
        ? calcularPromediosEvaluacion(ultima.puntuaciones || {}, ultima.perfil || perfilDefault)
        : { porSeccion: { tecnico: null, tactico: null, fisico: null, psicologico: null }, mediaGlobal: 0 };
    const calcPrev = previa
        ? calcularPromediosEvaluacion(previa.puntuaciones || {}, previa.perfil || perfilDefault)
        : null;

    const deltaHtml = (valActual, valPrev) => {
        if (valActual === null || valActual === undefined || !valPrev) return '';
        const diff = Number((valActual - valPrev).toFixed(2));
        if (diff === 0) return '<span class="text-[10px] text-slate-400 ml-1">=</span>';
        const pos = diff > 0;
        return `<span class="text-[10px] font-bold ml-1 ${pos ? 'text-emerald-600' : 'text-rose-600'}">${pos ? '+' : ''}${diff.toFixed(1)}</span>`;
    };

    const kpiCard = (titulo, val, prevVal, icon, cls) => `
        <div class="bg-white border border-slate-200 rounded-xl p-3 flex flex-col justify-between">
            <div class="flex items-center justify-between text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <span>${titulo}</span>
                <i class="fa-solid ${icon} ${cls}"></i>
            </div>
            <div class="mt-1.5 flex items-baseline">
                <span class="text-xl font-black text-slate-900">${val !== null && val > 0 ? val.toFixed(1) : '—'}</span>
                <span class="text-[10px] text-slate-400 font-semibold ml-1">/ 5</span>
                ${deltaHtml(val, prevVal)}
            </div>
        </div>
    `;

    const readOnly = isReadOnly();

    const historialHTML = evalsJug.length === 0 ? `
        <div class="py-10 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-slate-400">
            <i class="fa-solid fa-clipboard-list text-3xl mb-2 opacity-60"></i>
            <p class="font-bold text-slate-600 text-sm">Aún no hay evaluaciones registradas</p>
            <p class="text-xs mt-1">Pulsa en «+ Nueva Evaluación» o genera directamente un informe mensual.</p>
        </div>
    ` : evalsJug.map(ev => {
        const c = calcularPromediosEvaluacion(ev.puntuaciones || {}, ev.perfil || 'jugador');
        const media = Number(ev.mediaGlobal) > 0 ? Number(ev.mediaGlobal) : c.mediaGlobal;
        const mesLbl = ev.mesNombre || formatearMesNombre(ev.mes || '') || '-';
        const secPill = (lbl, v) => `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">${lbl}: <strong>${v !== null ? v.toFixed(1) : '—'}</strong></span>`;

        return `
            <div class="bg-white border border-slate-200 rounded-xl p-3.5 hover:border-slate-300 transition-colors space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="px-2 py-0.5 rounded-md bg-[#132238] text-white text-xs font-extrabold">${media > 0 ? media.toFixed(2) : '—'} / 5</span>
                        <span class="text-xs font-bold text-slate-800">${escapeHtml(formatearFechaCorta(ev.fecha))}</span>
                        <span class="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">${escapeHtml(ev.periodo || 'Mensual')}</span>
                        <span class="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold uppercase">${escapeHtml(mesLbl)}</span>
                        <span class="text-[11px] text-slate-500 font-medium capitalize">${ev.perfil === 'portero' ? 'Portero' : 'Jugador'}</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <button type="button" data-id="${ev.id}" class="tec-hist-btn-pdf px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg text-[11px] font-bold transition-colors flex items-center gap-1" title="Abrir informe mensual e imprimir/PDF">
                            <i class="fa-solid fa-file-pdf text-amber-600"></i> Informe
                        </button>
                        ${readOnly ? '' : `
                        <button type="button" data-id="${ev.id}" class="tec-hist-btn-base p-1.5 bg-slate-50 hover:bg-indigo-50 text-indigo-600 border border-slate-200 rounded-lg text-xs transition-colors" title="Nueva evaluación usando ésta como base">
                            <i class="fa-solid fa-copy"></i>
                        </button>
                        <button type="button" data-id="${ev.id}" class="tec-hist-btn-edit p-1.5 bg-slate-50 hover:bg-blue-50 text-blue-600 border border-slate-200 rounded-lg text-xs transition-colors" title="Editar evaluación">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                        <button type="button" data-id="${ev.id}" class="tec-hist-btn-del p-1.5 bg-slate-50 hover:bg-rose-50 text-rose-600 border border-slate-200 rounded-lg text-xs transition-colors" title="Eliminar">
                            <i class="fa-solid fa-trash"></i>
                        </button>`}
                    </div>
                </div>
                <div class="flex flex-wrap gap-1.5">
                    ${secPill('Téc', c.porSeccion.tecnico)}
                    ${secPill('Tác', c.porSeccion.tactico)}
                    ${secPill('Fís', c.porSeccion.fisico)}
                    ${secPill('Psi', c.porSeccion.psicologico)}
                    ${ev.entrenador ? `<span class="text-[10px] text-slate-400 ml-auto self-center">Entrenador: ${escapeHtml(ev.entrenador)}</span>` : ''}
                </div>
                ${(ev.loMejor || ev.objetivoProximo) ? `
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1.5 border-t border-slate-100 text-[11px] text-slate-600">
                    ${ev.loMejor ? `<div class="bg-emerald-50/50 border border-emerald-100 rounded-lg p-2"><strong class="text-emerald-800 block text-[10px] uppercase">Lo mejor:</strong>${escapeHtml(ev.loMejor)}</div>` : ''}
                    ${ev.objetivoProximo ? `<div class="bg-blue-50/50 border border-blue-100 rounded-lg p-2"><strong class="text-blue-800 block text-[10px] uppercase">Próximo objetivo:</strong>${escapeHtml(ev.objetivoProximo)}</div>` : ''}
                </div>` : ''}
            </div>
        `;
    }).join('');

    container.innerHTML = `
        <div class="space-y-4">
            <!-- Cabecera y acciones -->
            <div class="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div class="text-xs text-slate-600">
                    <span class="font-bold text-slate-800">${escapeHtml(jug.posicion || 'Jugador')}</span>
                    <span class="mx-1.5 text-slate-300">|</span>
                    <span>Plantilla recomendada: <strong class="text-indigo-700">${perfilPorPosicion(jug.posicion) === 'portero' ? 'Portero' : 'Jugador de campo'}</strong></span>
                    <span class="mx-1.5 text-slate-300">|</span>
                    <span>${evalsJug.length} ${evalsJug.length === 1 ? 'evaluación' : 'evaluaciones'}</span>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                    ${readOnly ? '' : `
                    <button type="button" id="tec-btn-nueva-eval" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 shadow-xs">
                        <i class="fa-solid fa-plus"></i> Nueva Evaluación
                    </button>`}
                    <button type="button" id="tec-btn-abrir-informe" class="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 shadow-xs">
                        <i class="fa-solid fa-print"></i> Informe Mensual / Imprimir
                    </button>
                </div>
            </div>

            <!-- KPIs -->
            <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                ${kpiCard('Global', calcUlt.mediaGlobal || null, calcPrev?.mediaGlobal || null, 'fa-star', 'text-amber-500')}
                ${kpiCard('Técnico', calcUlt.porSeccion.tecnico, calcPrev?.porSeccion.tecnico, 'fa-futbol', 'text-blue-600')}
                ${kpiCard('Táctico', calcUlt.porSeccion.tactico, calcPrev?.porSeccion.tactico, 'fa-chess-board', 'text-emerald-600')}
                ${kpiCard('Físico', calcUlt.porSeccion.fisico, calcPrev?.porSeccion.fisico, 'fa-bolt', 'text-amber-600')}
                ${kpiCard('Psicológico', calcUlt.porSeccion.psicologico, calcPrev?.porSeccion.psicologico, 'fa-brain', 'text-purple-600')}
            </div>

            <!-- Formulario inline (si está activo) -->
            ${editorDraft ? renderFormularioEvaluacionHTML(jug) : ''}

            <!-- Gráfico de evolución -->
            ${evalsJug.length > 0 ? `
            <div class="bg-white rounded-xl border border-slate-200 p-4">
                <div class="flex items-center justify-between mb-2">
                    <h4 class="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                        <i class="fa-solid fa-chart-line text-indigo-600"></i> Evolución en el Tiempo (Escala 1 - 5)
                    </h4>
                    ${evalsJug.length === 1 ? '<span class="text-[11px] text-slate-400">Añade más evaluaciones periódicas para ver la curva de progresión</span>' : ''}
                </div>
                <div class="w-full h-48 relative">
                    <canvas id="tecnificacion-evolucion-chart"></canvas>
                </div>
            </div>` : ''}

            <!-- Histórico -->
            <div class="space-y-2.5">
                <h4 class="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                    <i class="fa-solid fa-clock-rotate-left text-slate-400"></i> Histórico de Evaluaciones (${evalsJug.length})
                </h4>
                ${historialHTML}
            </div>
        </div>
    `;

    bindTabEvaluacionEvents(jug, evalsJug);
    if (evalsJug.length > 0) {
        renderEvolucionChart(evalsJug);
    } else if (evolucionChartInstance) {
        evolucionChartInstance.destroy();
        evolucionChartInstance = null;
    }
}

export function initTecnificacion() {
    syncSubscription();

    if (initialized) return;
    initialized = true;

    document.addEventListener('equipoModificado', () => {
        editorDraft = null;
        activePlayer = null;
        syncSubscription();
    });

    document.addEventListener('equiposActualizados', () => {
        syncSubscription();
    });

    document.addEventListener('jugadoresActualizados', () => {
        renderBannerPlantilla();
    });

    document.addEventListener('jugadorTabCambiado', (e) => {
        const jug = e.detail?.jug || null;
        const tab = e.detail?.tab || 'perfil';
        const prevJugId = activePlayer?.id || null;
        activePlayer = jug;
        activeTab = tab;

        if (!jug || tab !== 'evaluacion') {
            if (!jug) editorDraft = null;
            return;
        }
        if (prevJugId && prevJugId !== jug.id) {
            editorDraft = null;
        } else if (editorDraft && !editorDraft.id && Object.keys(editorDraft.puntuaciones || {}).length === 0) {
            editorDraft.perfil = perfilPorPosicion(jug.posicion);
        }
        renderTabEvaluacion(jug);
    });
}
