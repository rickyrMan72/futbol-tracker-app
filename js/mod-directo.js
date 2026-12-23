import { db, collection, addDoc, onSnapshot, doc, updateDoc, arrayRemove, arrayUnion, deleteDoc, auth, query, where } from './firebase-config.js';
import { mostrarNotificacion, confirmarAccion, extraerTiempoEfemeride, compararEfemeridesDesc, formatearTiempoAnotado } from './ui.js';
import { todosLosJugadores, equipoIdActivo, setEquipoActivo } from './mod-jugadores.js';
import { getGlobalAcciones, getGlobalAccionesRival } from './mod-configuracion.js';
import { todosLosEquipos, getRolActual } from './mod-equipos.js';
import { todosLosPartidos, abrirEdicionPartido, abrirModalAccionPartido, recalcularResultadoPartido } from './mod-partidos.js';

let partidoIdActivo = null;
let partidoObj = null;
let efemeridesList = [];
let efemeridesCargadas = false;
let unsubPartido = null;
let unsubEfemerides = null;
let cronoInterval = null;

let jugadorSeleccionadoId = null;
let accionCambioPendiente = null;
let currentMatchTab = 'propias';
let misModulosActivos = [];
let rolesModalOpen = false;

// Los modulos disponibles:
const MODULOS_DISPONIBLES = ["Ataque", "Defensa", "Construcción", "Portería", "General"];

function abrirModalRoles() {
    rolesModalOpen = true;
    document.getElementById('modal-roles-directo').classList.remove('hidden');
    renderModalRoles();
}

function cerrarModalRoles() {
    rolesModalOpen = false;
    document.getElementById('modal-roles-directo').classList.add('hidden');
}

function renderModalRoles() {
    if (!partidoObj) return;
    const container = document.getElementById('lista-roles-modulos');
    if (!container) return;

    const rolesPista = partidoObj.rolesPista || {};
    const uid = auth.currentUser ? auth.currentUser.uid : 'anon';
    
    // Auto-select modules the user already holds
    MODULOS_DISPONIBLES.forEach(mod => {
        if (rolesPista[mod] === uid && !misModulosActivos.includes(mod)) {
            misModulosActivos.push(mod);
        }
    });

    container.innerHTML = MODULOS_DISPONIBLES.map(mod => {
        const ocupadoPorId = rolesPista[mod];
        const estaOcupadoPorOtro = ocupadoPorId && ocupadoPorId !== uid;
        // Solo deshabilitamos la seleccion si es un modulo normal ocupado por otro.
        // Si es General, permitimos usarlo siempre? Bueno, si hay "General", quizas otro pueda ser General tambien...
        // O lo dejamos igual.
        const disabled = estaOcupadoPorOtro ? 'disabled' : '';
        const isChecked = misModulosActivos.includes(mod) || (!estaOcupadoPorOtro && !ocupadoPorId && misModulosActivos.includes(mod)) ? 'checked' : '';
        
        let subtext = '';
        if (estaOcupadoPorOtro) subtext = `<span class="text-xs text-rose-500 font-medium">Ocupado por otro usuario</span>`;
        else if (rolesPista[mod] === uid) subtext = `<span class="text-xs text-emerald-500 font-medium">Reservado por ti</span>`;
        else subtext = `<span class="text-xs text-slate-400">Libre</span>`;

        const displayLabel = mod === 'General' ? 'General (Todas las acciones)' : mod;

        return `
            <label class="flex items-center gap-3 p-3 border rounded-lg bg-white shadow-sm cursor-pointer hover:bg-slate-50 transition-colors ${disabled ? 'opacity-50 cursor-not-allowed' : ''}">
                <input type="checkbox" class="chk-modulo w-5 h-5 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500" value="${mod}" ${isChecked} ${disabled}>
                <div class="flex flex-col">
                    <span class="font-bold text-slate-700">${displayLabel}</span>
                    ${subtext}
                </div>
            </label>
        `;
    }).join('');

    container.querySelectorAll('.chk-modulo').forEach(chk => {
        chk.addEventListener('change', (e) => {
            const val = e.target.value;
            if (e.target.checked) {
                if (!misModulosActivos.includes(val)) misModulosActivos.push(val);
            } else {
                misModulosActivos = misModulosActivos.filter(m => m !== val);
            }
        });
    });
}

async function guardarRolesSeleccionados() {
    if (!partidoObj) return;
    const uid = auth.currentUser ? auth.currentUser.uid : 'anon';
    let newRoles = { ...(partidoObj.rolesPista || {}) };
    
    // Free modules that the user unchecked
    MODULOS_DISPONIBLES.forEach(mod => {
        if (newRoles[mod] === uid && !misModulosActivos.includes(mod)) {
            newRoles[mod] = null; // Liberar
        }
    });

    // Take modules that the user checked
    misModulosActivos.forEach(mod => {
        newRoles[mod] = uid; // Ocupar
    });

    try {
        await updateDoc(doc(db, 'partidos', partidoIdActivo), { rolesPista: newRoles });
        cerrarModalRoles();
        renderAcciones(); // Re-render action buttons based on selected modules
    } catch(err) {
        mostrarNotificacion("Error al reservar módulos", true);
        console.error(err);
    }
}

export const DEFAULT_ACCIONES = [
    { id: 'gol-pie', nombre: 'Gol con el pie', icon: 'fa-futbol', color: 'text-emerald-500', isPositive: true, score: 3, modulo: 'Ataque' },
    { id: 'gol-cabeza', nombre: 'Gol de cabeza', icon: 'fa-futbol', color: 'text-emerald-500', isPositive: true, score: 3, modulo: 'Ataque' },
    { id: 'gol-falta', nombre: 'Gol de falta', icon: 'fa-futbol', color: 'text-emerald-500', isPositive: true, score: 3, modulo: 'Ataque' },
    { id: 'gol-olimpico', nombre: 'Gol Olímpico', icon: 'fa-crown', color: 'text-amber-500', isPositive: true, score: 3, modulo: 'Ataque' },
    { id: 'asistencia', nombre: 'Asistencia', icon: 'fa-handshake', color: 'text-blue-500', isPositive: true, score: 2, modulo: 'Construcción' },
    { id: 'tiro-puerta', nombre: 'Tiro a puerta', icon: 'fa-bullseye', color: 'text-emerald-400', score: 1, modulo: 'Ataque' },
    { id: 'tiro-fuera', nombre: 'Tiro fuera', icon: 'fa-xmark', color: 'text-slate-500', score: 0.5, modulo: 'Ataque' },
    { id: 'corner', nombre: 'Córner a favor', icon: 'fa-flag', color: 'text-blue-500', isPositive: true, score: 0.5, modulo: 'Ataque' },
    { id: 'pase-correcto', nombre: 'Pase correcto', icon: 'fa-check', color: 'text-emerald-500', isPositive: true, score: 0.1, modulo: 'Construcción' },
    { id: 'pase-fallado', nombre: 'Pase fallado', icon: 'fa-xmark', color: 'text-rose-400', isPositive: false, score: -0.1, modulo: 'Construcción' },
    { id: 'recuperacion', nombre: 'Recuperación', icon: 'fa-magnet', color: 'text-emerald-500', isPositive: true, score: 0.33, modulo: 'Defensa' },
    { id: 'perdida', nombre: 'Pérdida', icon: 'fa-arrow-right-from-bracket', color: 'text-rose-400', score: -0.5, modulo: 'Defensa' },
    { id: 'falta-cometida', nombre: 'Falta Cometida', icon: 'fa-gavel', color: 'text-amber-600', score: 0, modulo: 'Defensa' },
    { id: 'falta-recibida', nombre: 'Falta Recibida', icon: 'fa-user-nurse', color: 'text-blue-400', score: 0, modulo: 'Defensa' },
    { id: 'parada', nombre: 'Parada', icon: 'fa-hand', color: 'text-emerald-500', isPositive: true, score: 1, modulo: 'Portería' },
    { id: 'amarilla', nombre: 'Tarjeta Amarilla', icon: 'fa-square', color: 'text-amber-500', isPositive: false, score: -1, modulo: 'General' },
    { id: 'roja', nombre: 'Tarjeta Roja', icon: 'fa-square', color: 'text-red-500', isPositive: false, score: -3, modulo: 'General' },
    { id: 'sustitucion', nombre: 'Sustituido', icon: 'fa-arrows-rotate', color: 'text-slate-500', isChange: true, score: 0, modulo: 'General' },
    { id: 'sustitucion-lesion', nombre: 'Sustit. por Lesión', icon: 'fa-truck-medical', color: 'text-red-500', isChange: true, score: 0, modulo: 'General' }
];

export const DEFAULT_ACCIONES_RIVAL = [
    { id: 'gol-rival', nombre: 'Gol Rival', icon: 'fa-futbol', color: 'text-slate-500', modulo: 'Defensa' },
    { id: 'tiro-rival', nombre: 'Tiro Rival', icon: 'fa-xmark', color: 'text-slate-500', modulo: 'Defensa' },
    { id: 'corner-favor', nombre: 'Córner a favor', icon: 'fa-flag', color: 'text-emerald-500', modulo: 'Ataque', esPropio: true, isPositive: true },
    { id: 'corner-contra', nombre: 'Córner en contra', icon: 'fa-flag', color: 'text-amber-500', modulo: 'Defensa' },
    { id: 'amarilla-rival', nombre: 'Amarilla rival', icon: 'fa-square', color: 'text-yellow-400', modulo: 'General' },
    { id: 'roja-rival', nombre: 'Roja rival', icon: 'fa-square', color: 'text-red-500', modulo: 'General' }
];

const NOMBRES_ANTIGUOS_BARRA = {
    'corner-favor': ['Córner Favor', 'Corner Favor', 'Cóner a favor'],
    'corner-contra': ['Córner Contra', 'Corner Contra', 'Cóner en contra'],
    'amarilla-rival': ['Amarilla Rival', 'Tarjeta Amarilla Rival'],
    'roja-rival': ['Roja Rival', 'Tarjeta Roja Rival']
};

export function asegurarCornersEnLista(lista = []) {
    const copia = Array.isArray(lista) ? JSON.parse(JSON.stringify(lista)) : [];
    const standardIds = new Set(DEFAULT_ACCIONES_RIVAL.map(d => d.id));

    const normalizados = DEFAULT_ACCIONES_RIVAL.map(def => {
        const existente = copia.find(a => a.id === def.id);
        if (!existente) {
            return JSON.parse(JSON.stringify(def));
        }
        const item = { ...def, ...existente };
        if (NOMBRES_ANTIGUOS_BARRA[def.id]?.includes(item.nombre)) {
            item.nombre = def.nombre;
        }
        if (def.id === 'corner-favor') {
            item.esPropio = true;
            item.isPositive = true;
        }
        return item;
    });

    const personalizados = copia.filter(a => a && a.id && !standardIds.has(a.id));
    return [...normalizados, ...personalizados];
}

export function getAccionesPartido() {
    if (partidoObj && partidoObj.configAcciones) {
        return partidoObj.configAcciones;
    }
    return getGlobalAcciones();
}

export function getAccionesRivalPartido() {
    if (partidoObj && partidoObj.configAccionesRival) {
        return asegurarCornersEnLista(partidoObj.configAccionesRival);
    }
    return asegurarCornersEnLista(getGlobalAccionesRival());
}

export function initDirecto() {
    document.addEventListener('open-directo', (e) => {
        abrirDirecto(e.detail);
    });

    document.getElementById('btn-back-partidos').addEventListener('click', cerrarDirecto);

    document.getElementById('btn-config-acciones').addEventListener('click', abrirModalConfigAcciones);
    document.getElementById('btn-close-modal-acciones').addEventListener('click', cerrarModalConfigAcciones);
    document.getElementById('btn-done-modal-acciones').addEventListener('click', cerrarModalConfigAcciones);
    document.getElementById('btn-save-accion').addEventListener('click', guardarNuevaAccion);
    document.getElementById('btn-cancel-accion').addEventListener('click', resetFormAccion);

    document.getElementById('tab-match-propias')?.addEventListener('click', () => {
        currentMatchTab = 'propias';
        actualizarTabsMatch();
        resetFormAccion();
        renderListaConfigAcciones();
    });

    document.getElementById('tab-match-rival')?.addEventListener('click', () => {
        currentMatchTab = 'rival';
        actualizarTabsMatch();
        resetFormAccion();
        renderListaConfigAcciones();
    });

    // Controles de cronómetro
    document.getElementById('btn-crono-start').addEventListener('click', toggleCrono);
    document.getElementById('btn-crono-pause').addEventListener('click', toggleCrono);
    document.getElementById('btn-crono-next').addEventListener('click', avanzarPeriodo);

    const rivalList = document.getElementById('directo-acciones-rival-list');
    if (rivalList) {
        rivalList.addEventListener('click', async (e) => {
            const btn = e.target.closest('.btn-add-accion-rival');
            if (!btn) return;
            const accionId = btn.getAttribute('data-id');
            const accionObj = getAccionesRivalPartido().find(a => a.id === accionId);
            if (!accionObj || !partidoIdActivo) return;

            const esAccionPropia = Boolean(accionObj.esPropio || accionObj.id === 'corner-favor');
            let shouldAdd = true;
            if (accionObj.id.includes('gol') || accionObj.id.includes('roja')) {
                const destinoTxt = esAccionPropia ? 'a nuestro equipo' : 'al rival';
                shouldAdd = await confirmarAccion(`¿Añadir "${accionObj.nombre}" ${destinoTxt}?`, "Añadir", accionObj.color || "text-rose-600");
            }

            if (shouldAdd) {
                const msActuales = calcularMsActuales();
                const totalSecs = Math.floor(msActuales / 1000);
                const min = Math.floor(totalSecs / 60);
                const sec = totalSecs % 60;
                const tiempoStr = formatoCrono(msActuales);
                try {
                    const payload = {
                        tipo: accionObj.id,
                        nombre: accionObj.nombre,
                        icon: accionObj.icon,
                        color: accionObj.color,
                        minuto: min,
                        segundo: sec,
                        tiempoAnotado: tiempoStr,
                        minutoMs: msActuales,
                        periodo: partidoObj?.cronometro?.periodo || '1ª Parte',
                        timestamp: Date.now(),
                        creadoPor: auth.currentUser ? auth.currentUser.uid : 'anon',
                        ambito: esAccionPropia ? 'propio' : 'rival',
                        esPropio: esAccionPropia,
                        rival: !esAccionPropia
                    };
                    if (accionObj.isPositive !== undefined) {
                        payload.isPositive = accionObj.isPositive;
                    }
                    await addDoc(collection(db, 'partidos', partidoIdActivo, 'efemerides'), payload);
                    mostrarNotificacion(`${accionObj.nombre} registrado`);
                } catch (err) {
                    console.error("Error saving quick action:", err);
                    mostrarNotificacion("Error al registrar acción", true);
                }
            }
        });
    }

    // Timeline Fullscreen
    const btnTimelineExpand = document.getElementById('btn-timeline-expand');
    if (btnTimelineExpand) {
        btnTimelineExpand.addEventListener('click', (e) => {
            e.stopPropagation();
            const container = document.getElementById('directo-timeline-container');
            if (container.classList.contains('absolute')) {
                container.classList.remove('absolute', 'inset-0', 'z-50', 'h-full');
                container.classList.add('h-10', 'sm:h-12', 'hover:h-48', 'sm:hover:h-64');
                btnTimelineExpand.innerHTML = '<i class="fa-solid fa-expand"></i>';
                btnTimelineExpand.title = "Pantalla completa";
            } else {
                container.classList.add('absolute', 'inset-0', 'z-50', 'h-full');
                container.classList.remove('h-10', 'sm:h-12', 'hover:h-48', 'sm:hover:h-64');
                btnTimelineExpand.innerHTML = '<i class="fa-solid fa-compress"></i>';
                btnTimelineExpand.title = "Minimizar";
            }
        });
    }

    // Deseleccionar
    document.getElementById('btn-unselect-jugador').addEventListener('click', clearSeleccionJugador);

    document.getElementById('btn-close-modal-roles').addEventListener('click', cerrarModalRoles);
    document.getElementById('btn-save-roles').addEventListener('click', guardarRolesSeleccionados);

    // Modal Sustitución
    document.getElementById('btn-close-modal-sustitucion').addEventListener('click', cerrarModalCambio);
    document.getElementById('btn-cancel-modal-sustitucion').addEventListener('click', cerrarModalCambio);
    document.getElementById('btn-save-modal-sustitucion').addEventListener('click', ejecutarCambio);

    // Edición de titulares / acciones desde directo
    document.getElementById('btn-edit-partido-directo')?.addEventListener('click', () => {
        if (partidoObj) abrirEdicionPartido(partidoObj);
    });
    document.getElementById('btn-quick-edit-campo')?.addEventListener('click', () => {
        if (partidoObj) abrirEdicionPartido(partidoObj);
    });
    document.getElementById('btn-add-accion-directo')?.addEventListener('click', () => {
        if (partidoObj) abrirModalAccionPartido(partidoObj, null, null);
    });
    
    document.addEventListener('equipoModificado', () => {
        if (partidoIdActivo && partidoObj) {
            renderJugadoresEnCampo();
        }
    });

    renderAcciones();
}


export function esTarjetaAmarillaPropia(ef) {
    if (!ef) return false;
    const t = (ef.tipo || ef.accionId || '').toLowerCase();
    const n = (ef.nombre || '').toLowerCase();
    if (ef.rival || ef.ambito === 'rival' || t.includes('rival') || n.includes('rival')) return false;
    return t === 'amarilla' || t === 'tarjeta-amarilla' || n.includes('amarilla');
}

export function esTarjetaRojaPropia(ef) {
    if (!ef) return false;
    const t = (ef.tipo || ef.accionId || '').toLowerCase();
    const n = (ef.nombre || '').toLowerCase();
    if (ef.rival || ef.ambito === 'rival' || t.includes('rival') || n.includes('rival')) return false;
    return t === 'roja' || t === 'tarjeta-roja' || (n.includes('roja') && !n.includes('amarilla'));
}

export function obtenerIdsExpulsados(efemerides = []) {
    const amarillasPorJugador = {};
    const expulsados = new Set();
    (efemerides || []).forEach(ef => {
        const jId = ef.jugadorId;
        if (!jId) return;
        if (esTarjetaRojaPropia(ef)) {
            expulsados.add(jId);
        } else if (esTarjetaAmarillaPropia(ef)) {
            amarillasPorJugador[jId] = (amarillasPorJugador[jId] || 0) + 1;
            if (ef.dobleAmarilla || amarillasPorJugador[jId] >= 2) {
                expulsados.add(jId);
            }
        }
    });
    return expulsados;
}

export function calcularJugadoresEnCampo(partido, efemerides = []) {
    if (!partido) return [];
    const titulares = (partido.titulares || []).filter(Boolean);
    const convocados = (partido.convocados || []).filter(Boolean);
    
    // Modalidad del equipo: Fútbol 7 (máx 7) o Fútbol 11 (máx 11)
    const equipo = todosLosEquipos.find(eq => eq.id === partido.equipoId);
    const esF7 = (equipo && equipo.modalidad === 'Fútbol 7') || partido.modalidad === 'Fútbol 7';
    const maxJugadores = esF7 ? 7 : 11;

    // Empezamos con los titulares que estén convocados (o todos los titulares si la convocatoria no tiene filtros)
    let enCampo = titulares.filter(id => convocados.length === 0 || convocados.includes(id));

    // Aplicar sustituciones y expulsiones (roja directa o doble amarilla) en orden cronológico ascendente
    const eventosOrdenados = [...(efemerides || [])].sort((a, b) => {
        const tA = (a.minutoMs !== undefined) ? a.minutoMs : (a.timestamp || 0);
        const tB = (b.minutoMs !== undefined) ? b.minutoMs : (b.timestamp || 0);
        return tA - tB;
    });

    const amarillasPorJugador = {};
    const expulsados = new Set();

    eventosOrdenados.forEach(ef => {
        const t = (ef.tipo || ef.accionId || '').toLowerCase();
        if (t === 'sustitucion' || t === 'sustitucion-lesion' || t === 'cambio') {
            const saleId = ef.jugadorId || ef.jugadorSaleId;
            const entraId = ef.jugadorEntraId;
            
            // Quitar al que sale si está en el campo
            if (saleId) {
                enCampo = enCampo.filter(id => id !== saleId);
            }
            // Meter al que entra si está convocado, no está expulsado y no está ya en el campo
            if (entraId && !expulsados.has(entraId) && (convocados.length === 0 || convocados.includes(entraId))) {
                if (!enCampo.includes(entraId)) {
                    enCampo.push(entraId);
                }
            }
            return;
        }

        const jId = ef.jugadorId;
        if (!jId) return;

        if (esTarjetaRojaPropia(ef)) {
            expulsados.add(jId);
            enCampo = enCampo.filter(id => id !== jId);
        } else if (esTarjetaAmarillaPropia(ef)) {
            amarillasPorJugador[jId] = (amarillasPorJugador[jId] || 0) + 1;
            if (ef.dobleAmarilla || amarillasPorJugador[jId] >= 2) {
                expulsados.add(jId);
                enCampo = enCampo.filter(id => id !== jId);
            }
        }
    });

    // Asegurar que si hay convocatoria definida, nadie desconvocado permanezca en el campo
    if (convocados.length > 0) {
        enCampo = enCampo.filter(id => convocados.includes(id));
    }

    // Limitar al número máximo de jugadores según la modalidad (11 en F11, 7 en F7)
    if (enCampo.length > maxJugadores) {
        enCampo = enCampo.slice(0, maxJugadores);
    }

    return enCampo;
}

function sincronizarTitularesEnCampo() {
    if (!partidoObj) return;
    
    // Si aún no han cargado las efemérides y el partido ya tiene jugadores en campo guardados,
    // esperamos a que carguen las efemérides para evitar sobreescribir sustituciones existentes
    if (!efemeridesCargadas && Array.isArray(partidoObj.enCampo) && partidoObj.enCampo.length > 0) {
        return;
    }

    const calculados = calcularJugadoresEnCampo(partidoObj, efemeridesList);
    const actuales = partidoObj.enCampo || [];
    const sonIguales = actuales.length === calculados.length && 
                       actuales.every((id, idx) => id === calculados[idx]);

    if (!sonIguales) {
        partidoObj.enCampo = calculados;
        if (partidoIdActivo && getRolActual() !== 'viewer') {
            updateDoc(doc(db, 'partidos', partidoIdActivo), { enCampo: calculados })
                .catch(e => console.error('Error al sincronizar titulares en campo:', e));
        }
    }
}

function abrirDirecto(id) {
    partidoIdActivo = id;
    efemeridesList = [];
    efemeridesCargadas = false;
    
    // Switch Views
    document.querySelectorAll('.app-view').forEach(v => v.classList.add('hidden'));
    document.getElementById('view-directo').classList.remove('hidden');
    
    // Ocultar sidebar
    const sidebar = document.getElementById('sidebar');
    if (sidebar) {
        if (window.innerWidth >= 768) {
            sidebar.classList.remove('md:flex');
            sidebar.classList.add('hidden');
        } else {
            sidebar.classList.add('hidden');
            sidebar.classList.remove('flex');
        }
    }

    // Subscribe to specific match
    if (unsubPartido) unsubPartido();
    unsubPartido = onSnapshot(doc(db, 'partidos', id), (docSnap) => {
        if (!docSnap.exists()) return;
        partidoObj = { id: docSnap.id, ...docSnap.data() };
        
        // Safety initialization if match doesn't have tracking fields yet
        if (partidoObj.equipoId && partidoObj.equipoId !== equipoIdActivo) {
            setEquipoActivo(partidoObj.equipoId);
        }

        if (!partidoObj.cronometro) {
            partidoObj.cronometro = { estado: 'pausado', ultimoInicioTimer: 0, tiempoAcumulado: 0, periodo: '1ª Parte' };
        }

        sincronizarTitularesEnCampo();

        if (rolesModalOpen) {
            renderModalRoles();
        }

        renderJugadoresEnCampo();
        updateCronoUI();
        manejarIntervaloCrono();
        renderAccionesRival();
        renderAcciones(); // update buttons just in case
    }, (err) => { if (err.code !== 'permission-denied' || auth.currentUser) console.error(err); });

    // Subscribe to efemerides
    if (unsubEfemerides) unsubEfemerides();
    if (auth.currentUser) {
        const qEfem = collection(db, 'partidos', id, 'efemerides');
        unsubEfemerides = onSnapshot(qEfem, (snapshot) => {
            efemeridesList = [];
            snapshot.forEach(docSnap => efemeridesList.push({ id: docSnap.id, ...docSnap.data() }));
            efemeridesList.sort(compararEfemeridesDesc); // Mas recientes en el partido primero
            efemeridesCargadas = true;
            renderEfemerides();
            renderAccionesRival();
            sincronizarTitularesEnCampo();
            renderJugadoresEnCampo();
        }, (err) => { if (err.code !== 'permission-denied' || auth.currentUser) console.error(err); });
    }

    clearSeleccionJugador();
    
    // Abrir roles
    abrirModalRoles();
}

function cerrarDirecto() {
    partidoIdActivo = null;
    efemeridesList = [];
    efemeridesCargadas = false;
    if (unsubPartido) unsubPartido();
    if (unsubEfemerides) unsubEfemerides();
    if (cronoInterval) clearInterval(cronoInterval);
    
    document.querySelectorAll('.app-view').forEach(v => v.classList.add('hidden'));
    document.getElementById('view-partidos').classList.remove('hidden');

    // Restaurar sidebar si estamos en escritorio
    const sidebar = document.getElementById('sidebar');
    if (sidebar && window.innerWidth >= 768) {
        sidebar.classList.add('md:flex');
        sidebar.classList.remove('hidden');
    }
}

// --------------------------------- CRONOMETRO ---------------------------------
async function toggleCrono() {
    if (!partidoObj) return;
    const c = partidoObj.cronometro;
    const isPlaying = c.estado === 'corriendo';
    
    const nuevoEstado = isPlaying ? 'pausado' : 'corriendo';
    const ahora = Date.now();
    let nuevoTiempoAcu = c.tiempoAcumulado;
    let nuevoInicio = c.ultimoInicioTimer;

    if (isPlaying) {
        // Stop
        nuevoTiempoAcu += (ahora - c.ultimoInicioTimer);
        nuevoInicio = 0;
    } else {
        // Start
        nuevoInicio = ahora;
    }

    try {
        await updateDoc(doc(db, 'partidos', partidoIdActivo), {
            'cronometro.estado': nuevoEstado,
            'cronometro.ultimoInicioTimer': nuevoInicio,
            'cronometro.tiempoAcumulado': nuevoTiempoAcu
        });
    } catch(err) {
        mostrarNotificacion("Error de conexión", true);
    }
}

function dialogOpcionesFin2daParte() {
    return new Promise(resolve => {
        document.querySelectorAll('.confirm-overlay-dialog').forEach(el => el.remove());
        const overlay = document.createElement('div');
        overlay.className = 'confirm-overlay-dialog fixed inset-0 bg-slate-900 bg-opacity-60 z-[70] flex items-center justify-center p-4 fade-in';
        overlay.innerHTML = `
            <div class="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden p-6 text-center">
                <div class="w-14 h-14 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center text-2xl mx-auto mb-4">
                    <i class="fa-solid fa-flag-checkered"></i>
                </div>
                <h3 class="text-lg font-bold text-slate-800 mb-1">Fin del 2º Tiempo</h3>
                <p class="text-slate-500 text-xs sm:text-sm mb-6">¿Deseas dar por finalizado el partido o disputar prórroga?</p>
                <div class="flex flex-col gap-2.5">
                    <button id="btn-choice-finalizar" class="w-full py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl shadow-sm transition-colors text-sm flex items-center justify-center gap-2">
                        <i class="fa-solid fa-flag-checkered"></i> Finalizar Partido
                    </button>
                    <button id="btn-choice-prorroga" class="w-full py-2.5 px-4 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold rounded-xl transition-colors text-sm flex items-center justify-center gap-2">
                        <i class="fa-solid fa-forward-step"></i> Jugar Prórroga
                    </button>
                    <button id="btn-choice-cancelar" class="w-full py-2 px-4 text-slate-500 hover:text-slate-700 font-medium text-xs mt-1 transition-colors">
                        Cancelar
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        const close = (val) => {
            overlay.remove();
            resolve(val);
        };

        overlay.querySelector('#btn-choice-finalizar').addEventListener('click', () => close('Finalizado'), { once: true });
        overlay.querySelector('#btn-choice-prorroga').addEventListener('click', () => close('Prórroga 1'), { once: true });
        overlay.querySelector('#btn-choice-cancelar').addEventListener('click', () => close(null), { once: true });
    });
}

function dialogOpcionesFinProrroga() {
    return new Promise(resolve => {
        document.querySelectorAll('.confirm-overlay-dialog').forEach(el => el.remove());
        const overlay = document.createElement('div');
        overlay.className = 'confirm-overlay-dialog fixed inset-0 bg-slate-900 bg-opacity-60 z-[70] flex items-center justify-center p-4 fade-in';
        overlay.innerHTML = `
            <div class="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden p-6 text-center">
                <div class="w-14 h-14 bg-purple-100 text-purple-600 rounded-full flex items-center justify-center text-2xl mx-auto mb-4">
                    <i class="fa-solid fa-flag-checkered"></i>
                </div>
                <h3 class="text-lg font-bold text-slate-800 mb-1">Fin de la Prórroga</h3>
                <p class="text-slate-500 text-xs sm:text-sm mb-6">¿Deseas finalizar el partido o pasar a tanda de penaltis?</p>
                <div class="flex flex-col gap-2.5">
                    <button id="btn-choice-finalizar-pro" class="w-full py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl shadow-sm transition-colors text-sm flex items-center justify-center gap-2">
                        <i class="fa-solid fa-flag-checkered"></i> Finalizar Partido
                    </button>
                    <button id="btn-choice-penaltis-pro" class="w-full py-2.5 px-4 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold rounded-xl transition-colors text-sm flex items-center justify-center gap-2">
                        <i class="fa-solid fa-futbol"></i> Tanda de Penaltis
                    </button>
                    <button id="btn-choice-cancelar-pro" class="w-full py-2 px-4 text-slate-500 hover:text-slate-700 font-medium text-xs mt-1 transition-colors">
                        Cancelar
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        const close = (val) => {
            overlay.remove();
            resolve(val);
        };

        overlay.querySelector('#btn-choice-finalizar-pro').addEventListener('click', () => close('Finalizado'), { once: true });
        overlay.querySelector('#btn-choice-penaltis-pro').addEventListener('click', () => close('Penaltis'), { once: true });
        overlay.querySelector('#btn-choice-cancelar-pro').addEventListener('click', () => close(null), { once: true });
    });
}

async function avanzarPeriodo() {
    if (!partidoObj) return;
    const c = partidoObj.cronometro || { estado: 'pausado', ultimoInicioTimer: 0, tiempoAcumulado: 0, periodo: '1ª Parte' };
    const periodoActual = c.periodo || '1ª Parte';
    let nextPeriodo = '2ª Parte';

    if (periodoActual === '1ª Parte') {
        nextPeriodo = '2ª Parte';
    } else if (periodoActual === '2ª Parte') {
        const choice = await dialogOpcionesFin2daParte();
        if (!choice) return;
        nextPeriodo = choice;
    } else if (periodoActual === 'Prórroga 1') {
        nextPeriodo = 'Prórroga 2';
    } else if (periodoActual === 'Prórroga 2') {
        const choice = await dialogOpcionesFinProrroga();
        if (!choice) return;
        nextPeriodo = choice;
    } else if (periodoActual === 'Penaltis') {
        const conf = await confirmarAccion("¿Dar por finalizado el partido definitivamente?", "Finalizar", "text-rose-600");
        if (!conf) return;
        nextPeriodo = 'Finalizado';
    } else {
        nextPeriodo = 'Finalizado';
    }

    const ahora = Date.now();
    let nuevoTiempoAcu = c.tiempoAcumulado || 0;
    if (c.estado === 'corriendo' && c.ultimoInicioTimer) {
        nuevoTiempoAcu += (ahora - c.ultimoInicioTimer);
    }

    // Al pasar al segundo tiempo, el marcador se resetea a los minutos de inicio de la 2ª parte (40 min por defecto o configurable)
    if (periodoActual === '1ª Parte' && nextPeriodo === '2ª Parte') {
        const duracionParteMin = parseInt(partidoObj.minutosParte || partidoObj.duracionParte || 40, 10);
        nuevoTiempoAcu = duracionParteMin * 60 * 1000;
    }

    // Actualización inmediata local en la UI para feedback instantáneo
    partidoObj.cronometro.estado = 'pausado';
    partidoObj.cronometro.ultimoInicioTimer = 0;
    partidoObj.cronometro.tiempoAcumulado = nuevoTiempoAcu;
    partidoObj.cronometro.periodo = nextPeriodo;
    updateCronoUI();
    manejarIntervaloCrono();

    try {
        await updateDoc(doc(db, 'partidos', partidoIdActivo), {
            'cronometro.estado': 'pausado',
            'cronometro.ultimoInicioTimer': 0,
            'cronometro.tiempoAcumulado': nuevoTiempoAcu,
            'cronometro.periodo': nextPeriodo
        });
        if (nextPeriodo === 'Finalizado') {
            mostrarNotificacion("Partido finalizado");
        } else {
            mostrarNotificacion(`Periodo actual: ${nextPeriodo}`);
        }
    } catch(err) {
        mostrarNotificacion("Error al actualizar periodo", true);
    }
}

function manejarIntervaloCrono() {
    if (cronoInterval) clearInterval(cronoInterval);
    
    if (partidoObj?.cronometro?.estado === 'corriendo') {
        cronoInterval = setInterval(updateCronoUI, 1000);
    }
}

function calcularMsActuales() {
    if (!partidoObj || !partidoObj.cronometro) return 0;
    const c = partidoObj.cronometro;
    let totalMs = c.tiempoAcumulado || 0;
    if (c.estado === 'corriendo' && c.ultimoInicioTimer) {
        totalMs += (Date.now() - c.ultimoInicioTimer);
    }
    return totalMs;
}

function formatoCrono(ms) {
    const totalSecs = Math.floor(ms / 1000);
    const m = Math.floor(totalSecs / 60).toString().padStart(2, '0');
    const s = (totalSecs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
}

const formatStringHora = (ms) => formatoCrono(ms);

function updateCronoUI() {
    if (!partidoObj) return;
    const c = partidoObj.cronometro;
    
    const msActuales = calcularMsActuales();
    document.getElementById('directo-cronometro').innerText = formatoCrono(msActuales);
    document.getElementById('directo-periodo').innerText = c.periodo || '1ª Parte';

    const btnStart = document.getElementById('btn-crono-start');
    const btnPause = document.getElementById('btn-crono-pause');
    const btnNext = document.getElementById('btn-crono-next');

    // Comprobar tiempo
    const hoyStr = new Date().toLocaleDateString('en-CA');
    const isPast = partidoObj.fecha && partidoObj.fecha < hoyStr;

    // Comprobar si está finalizado
    const isFinalizado = c.periodo === 'Finalizado' || isPast;
    const campoContainer = document.getElementById('directo-jugadores-list');

    const rivalContainer = document.getElementById('directo-acciones-rival-list');

    if (isFinalizado) {
        btnStart.classList.add('hidden');
        btnPause.classList.add('hidden');
        btnNext.classList.add('hidden');
        campoContainer.classList.add('pointer-events-none', 'opacity-70');
        document.getElementById('directo-acciones-list').classList.add('opacity-50', 'pointer-events-none');
        if (rivalContainer) rivalContainer.classList.add('opacity-50', 'pointer-events-none');
        document.getElementById('directo-cronometro').classList.remove('text-emerald-400');
    } else {
        btnNext.classList.remove('hidden');
        campoContainer.classList.remove('pointer-events-none', 'opacity-70');
        if (rivalContainer) rivalContainer.classList.remove('opacity-50', 'pointer-events-none');

        // Actualizar dinámicamente texto, icono, título y estilo del botón de periodo
        const periodoActual = c.periodo || '1ª Parte';
        if (periodoActual === '2ª Parte') {
            btnNext.innerHTML = '<span>Finalizar</span> <i class="fa-solid fa-flag-checkered ml-1.5 sm:ml-2"></i>';
            btnNext.setAttribute('title', 'Finalizar Partido');
            btnNext.classList.remove('bg-blue-600', 'hover:bg-blue-700');
            btnNext.classList.add('bg-rose-600', 'hover:bg-rose-700');
        } else if (periodoActual === 'Prórroga 1') {
            btnNext.innerHTML = '<span>Prórroga 2</span> <i class="fa-solid fa-forward-step ml-1.5 sm:ml-2"></i>';
            btnNext.setAttribute('title', 'Pasar a Prórroga 2');
            btnNext.classList.remove('bg-rose-600', 'hover:bg-rose-700');
            btnNext.classList.add('bg-blue-600', 'hover:bg-blue-700');
        } else if (periodoActual === 'Prórroga 2') {
            btnNext.innerHTML = '<span>Penaltis / Fin</span> <i class="fa-solid fa-flag-checkered ml-1.5 sm:ml-2"></i>';
            btnNext.setAttribute('title', 'Fin de Prórroga / Penaltis');
            btnNext.classList.remove('bg-blue-600', 'hover:bg-blue-700');
            btnNext.classList.add('bg-rose-600', 'hover:bg-rose-700');
        } else if (periodoActual === 'Penaltis') {
            btnNext.innerHTML = '<span>Finalizar</span> <i class="fa-solid fa-flag-checkered ml-1.5 sm:ml-2"></i>';
            btnNext.setAttribute('title', 'Finalizar Partido');
            btnNext.classList.remove('bg-blue-600', 'hover:bg-blue-700');
            btnNext.classList.add('bg-rose-600', 'hover:bg-rose-700');
        } else {
            // '1ª Parte' o inicial
            btnNext.innerHTML = '<span>2ª Parte</span> <i class="fa-solid fa-forward-step ml-1.5 sm:ml-2"></i>';
            btnNext.setAttribute('title', 'Pasar a 2ª Parte');
            btnNext.classList.remove('bg-rose-600', 'hover:bg-rose-700');
            btnNext.classList.add('bg-blue-600', 'hover:bg-blue-700');
        }

        if (c.estado === 'corriendo') {
            btnStart.classList.add('hidden');
            btnPause.classList.remove('hidden');
            document.getElementById('directo-cronometro').classList.add('text-emerald-400');
        } else {
            btnPause.classList.add('hidden');
            btnStart.classList.remove('hidden');
            document.getElementById('directo-cronometro').classList.remove('text-emerald-400');
        }
    }

    const isLocal = partidoObj.esLocal !== false;
    const rivalName = partidoObj.rival || 'Rival';
    const miEquipo = todosLosEquipos.find(eq => eq.id === partidoObj.equipoId)?.nombre || 'Mi Equipo';
    const matchTitle = isLocal ? `${miEquipo} vs ${rivalName}` : `${rivalName} vs ${miEquipo}`;
    document.getElementById('directo-titulo-partido').innerText = `${matchTitle} - Directo`;
    updateMarcadorDirecto();
}


// --------------------------------- JUGADORES ---------------------------------

function getOrdenPosicion(pos) {
    if (!pos) return 99;
    const p = pos.toLowerCase().trim();
    if (p.includes('porter') || p.includes('arquero') || p === 'por') return 1;
    if (p.includes('lateral') || p.includes('carriler') || p.includes('central') || p.includes('defens') || p === 'df' || p === 'def') return 2;
    if (p.includes('mediocentro') || p.includes('medio') || p.includes('centrocamp') || p.includes('pivote') || p.includes('interior') || p.includes('mediapunta') || p.includes('volante') || p === 'mc' || p === 'cen') return 3;
    if (p.includes('delanter') || p.includes('extremo') || p.includes('punta') || p.includes('ariete') || p === 'del' || p === 'dc') return 4;
    return 5;
}

function compararJugadoresPorPosicion(a, b) {
    const ordenA = getOrdenPosicion(a.posicion);
    const ordenB = getOrdenPosicion(b.posicion);
    if (ordenA !== ordenB) return ordenA - ordenB;
    return (parseInt(a.dorsal) || 0) - (parseInt(b.dorsal) || 0);
}

function renderJugadoresEnCampo() {
    const container = document.getElementById('directo-jugadores-list');
    const enCampo = partidoObj?.enCampo || [];
    
    document.getElementById('directo-count-campo').innerText = enCampo.length;

    if (enCampo.length === 0) {
        container.innerHTML = `<div class="col-span-full py-6 text-center text-slate-400"><i class="fa-solid fa-bed text-2xl mb-2"></i><br>Nadie en el campo</div>`;
        return;
    }

    const jugadoresObj = enCampo.map(id => {
        const found = todosLosJugadores.find(j => j.id === id);
        return found || { id, nombre: 'Jugador', dorsal: '?', posicion: '' };
    });
    jugadoresObj.sort(compararJugadoresPorPosicion);

    const amarillasPorJugador = {};
    (efemeridesList || []).forEach(ef => {
        if (ef.jugadorId && esTarjetaAmarillaPropia(ef)) {
            amarillasPorJugador[ef.jugadorId] = (amarillasPorJugador[ef.jugadorId] || 0) + 1;
        }
    });

    container.innerHTML = jugadoresObj.map(j => {
        const isSelected = j.id === jugadorSeleccionadoId;
        const colorEstado = j.estado === 'Tocado' ? 'bg-amber-500' : (j.estado === 'Lesionado' ? 'bg-red-500' : (j.estado === 'Sancionado' ? 'bg-purple-600' : 'bg-emerald-500'));
        const numAmarillas = amarillasPorJugador[j.id] || 0;
        const badgeAmarilla = numAmarillas > 0
            ? `<span class="inline-flex items-center shrink-0 ml-1" title="${numAmarillas === 1 ? 'Amonestado (la próxima amarilla será roja)' : numAmarillas + ' tarjetas amarillas'}"><span class="w-2.5 h-3.5 sm:w-3 sm:h-4 rounded-[2px] bg-amber-400 border border-amber-500 shadow-xs inline-block"></span></span>`
            : '';

        return `
            <div class="jugador-campo-card relative flex items-center p-1 sm:p-2 rounded-lg sm:rounded-xl border ${isSelected ? 'border-blue-500 bg-blue-50 shadow-md ring-1 ring-blue-500' : 'border-slate-200 bg-white hover:bg-slate-50 cursor-pointer'} transition-all" data-id="${j.id}">
                <div class="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 shrink-0 font-bold mr-2 sm:mr-3 relative text-xs sm:text-base">
                    ${j.dorsal || '?'}
                    <div class="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 sm:w-3 sm:h-3 ${colorEstado} border-2 border-white rounded-full"></div>
                </div>
                <div class="font-semibold text-slate-800 text-[10px] sm:text-sm truncate flex-1" title="${j.nombre}">${j.nombre}</div>
                ${badgeAmarilla}
            </div>
        `;
    }).join('');

    container.querySelectorAll('.jugador-campo-card').forEach(c => {
        c.addEventListener('click', (e) => {
            const id = e.currentTarget.getAttribute('data-id');
            const j = todosLosJugadores.find(x => x.id === id);
            seleccionarJugador(j);
        });
    });
}

function seleccionarJugador(jug) {
    if (!jug) return;
    if (jugadorSeleccionadoId === jug.id) {
        clearSeleccionJugador(); // click again to unselect
        return;
    }

    jugadorSeleccionadoId = jug.id;
    document.getElementById('directo-jugador-sel-name').innerText = `#${jug.dorsal} ${jug.nombre}`;
    document.getElementById('btn-unselect-jugador').classList.remove('hidden');
    document.getElementById('directo-acciones-list').classList.remove('opacity-50', 'pointer-events-none');
    
    renderJugadoresEnCampo(); // Re-render to show selection highlight
}

function clearSeleccionJugador() {
    jugadorSeleccionadoId = null;
    document.getElementById('directo-jugador-sel-name').innerText = 'Nadie';
    document.getElementById('btn-unselect-jugador').classList.add('hidden');
    document.getElementById('directo-acciones-list').classList.add('opacity-50', 'pointer-events-none');
    if (partidoObj) renderJugadoresEnCampo();
}


// --------------------------------- CONFIG ACCIONES ---------------------------------
function actualizarTabsMatch() {
    const tabPropias = document.getElementById('tab-match-propias');
    const tabRival = document.getElementById('tab-match-rival');
    if (!tabPropias || !tabRival) return;

    if (currentMatchTab === 'propias') {
        tabPropias.className = "px-4 py-2 border-b-2 border-slate-800 font-bold text-slate-800";
        tabRival.className = "px-4 py-2 border-b-2 border-transparent font-medium text-slate-500 hover:text-slate-700";
    } else {
        tabRival.className = "px-4 py-2 border-b-2 border-slate-800 font-bold text-slate-800";
        tabPropias.className = "px-4 py-2 border-b-2 border-transparent font-medium text-slate-500 hover:text-slate-700";
    }
}

function abrirModalConfigAcciones() {
    let needsUpdate = false;
    // Si no tiene config propia, la inicializamos con los defaults
    if (!partidoObj.configAcciones) {
        partidoObj.configAcciones = getGlobalAcciones();
        needsUpdate = true;
    }
    if (!partidoObj.configAccionesRival) {
        partidoObj.configAccionesRival = getGlobalAccionesRival();
        needsUpdate = true;
    } else {
        const migrada = asegurarCornersEnLista(partidoObj.configAccionesRival);
        if (JSON.stringify(migrada) !== JSON.stringify(partidoObj.configAccionesRival)) {
            partidoObj.configAccionesRival = migrada;
            needsUpdate = true;
        }
    }

    if (needsUpdate) {
        // Save back to db so we have it
        updateDoc(doc(db, 'partidos', partidoIdActivo), { 
            configAcciones: partidoObj.configAcciones,
            configAccionesRival: partidoObj.configAccionesRival
        });
    }

    currentMatchTab = 'propias';
    actualizarTabsMatch();
    resetFormAccion();
    renderListaConfigAcciones();
    document.getElementById('modal-config-acciones').classList.remove('hidden');
}

function cerrarModalConfigAcciones() {
    document.getElementById('modal-config-acciones').classList.add('hidden');
    renderAcciones(); // Re-render main actions
    renderAccionesRival();
}

function renderListaConfigAcciones() {
    const container = document.getElementById('list-acciones-config');
    const list = currentMatchTab === 'propias' ? getAccionesPartido() : getAccionesRivalPartido();
    
    const defaultModuloMap = [...DEFAULT_ACCIONES, ...DEFAULT_ACCIONES_RIVAL].reduce((map, defAcc) => {
        map[defAcc.id] = defAcc.modulo;
        return map;
    }, {});

    async function reordenarAccionesPartido(fromIdx, toIdx) {
        if (fromIdx === toIdx || isNaN(fromIdx) || isNaN(toIdx)) return;
        const isPropias = currentMatchTab === 'propias';
        const currentList = isPropias ? [...(partidoObj.configAcciones || getAccionesPartido())] : [...(partidoObj.configAccionesRival || getAccionesRivalPartido())];
        if (fromIdx < 0 || toIdx < 0 || fromIdx >= currentList.length || toIdx >= currentList.length) return;

        const [draggedItem] = currentList.splice(fromIdx, 1);
        currentList.splice(toIdx, 0, draggedItem);

        if (isPropias) {
            partidoObj.configAcciones = currentList;
            await updateDoc(doc(db, 'partidos', partidoIdActivo), { configAcciones: currentList });
        } else {
            partidoObj.configAccionesRival = currentList;
            await updateDoc(doc(db, 'partidos', partidoIdActivo), { configAccionesRival: currentList });
        }
        renderListaConfigAcciones();
    }

    container.innerHTML = list.map((acc, index) => {
        const isActive = acc.isActive !== false; // true by default
        const mod = acc.modulo || defaultModuloMap[acc.id] || 'General';

        return `
            <div class="draggable-accion flex items-center justify-between p-2 sm:p-3 border rounded-lg bg-white shadow-sm gap-2 transition-all ${isActive ? 'opacity-100' : 'opacity-50'}" draggable="true" data-id="${acc.id}" data-index="${index}">
                <div class="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
                    <div class="flex items-center gap-0.5 shrink-0">
                        <div class="drag-handle touch-none select-none p-1.5 cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-600 rounded" title="Arrastrar para reordenar">
                            <i class="fa-solid fa-grip-vertical text-sm"></i>
                        </div>
                        <div class="flex flex-col">
                            <button type="button" class="btn-move-accion-up w-5 h-3.5 flex items-center justify-center rounded text-slate-400 hover:text-blue-600 hover:bg-slate-100 text-[10px] ${index === 0 ? 'opacity-20 pointer-events-none' : ''}" data-index="${index}" title="Subir posición">
                                <i class="fa-solid fa-chevron-up"></i>
                            </button>
                            <button type="button" class="btn-move-accion-down w-5 h-3.5 flex items-center justify-center rounded text-slate-400 hover:text-blue-600 hover:bg-slate-100 text-[10px] ${index === list.length - 1 ? 'opacity-20 pointer-events-none' : ''}" data-index="${index}" title="Bajar posición">
                                <i class="fa-solid fa-chevron-down"></i>
                            </button>
                        </div>
                    </div>
                    <input type="checkbox" class="chk-active-accion w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer shrink-0" data-id="${acc.id}" ${isActive ? 'checked' : ''} title="Mostrar en el partido">
                    <i class="fa-solid ${acc.icon} ${acc.color} w-6 text-center text-lg shrink-0"></i>
                    <span class="font-medium text-slate-700 truncate ${isActive ? '' : 'line-through'}">${acc.nombre} ${acc.score !== undefined ? `<span class="text-xs text-slate-500 font-normal ml-1">(${acc.score} pt)</span>` : ''} ${acc.isChange ? '<span class="text-xs bg-amber-100 text-amber-700 px-1 rounded ml-1">[S]</span>' : ''} ${mod !== 'General' ? `<span class="text-[10px] bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded ml-1 border border-blue-100">${mod}</span>` : ''}</span>
                </div>
                <div class="flex gap-1 shrink-0">
                    <button class="require-editor btn-edit-accion w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors" data-id="${acc.id}" title="Editar"><i class="fa-solid fa-pen"></i></button>
                    <button class="require-editor btn-delete-accion w-8 h-8 rounded-full bg-red-50 hover:bg-red-100 text-red-500 flex items-center justify-center transition-colors" data-id="${acc.id}" title="Eliminar"><i class="fa-solid fa-trash"></i></button>
                </div>
            </div>
        `;
    }).join('');

    // Reordenar mediante botones táctiles (Subir / Bajar)
    container.querySelectorAll('.btn-move-accion-up').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const idx = parseInt(btn.getAttribute('data-index'), 10);
            if (idx > 0) {
                reordenarAccionesPartido(idx, idx - 1);
            }
        });
    });

    container.querySelectorAll('.btn-move-accion-down').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const idx = parseInt(btn.getAttribute('data-index'), 10);
            if (idx < list.length - 1) {
                reordenarAccionesPartido(idx, idx + 1);
            }
        });
    });

    // Reordenar mediante touch (táctil para Tablets / Móviles)
    let touchSourceItem = null;
    let touchSourceIdx = null;
    let currentHoverTarget = null;

    container.querySelectorAll('.drag-handle').forEach(handle => {
        handle.addEventListener('touchstart', (e) => {
            const item = handle.closest('.draggable-accion');
            if (!item) return;
            touchSourceItem = item;
            touchSourceIdx = parseInt(item.getAttribute('data-index'), 10);
            item.classList.add('opacity-40', 'ring-2', 'ring-blue-500', 'bg-blue-50');
        }, { passive: true });

        handle.addEventListener('touchmove', (e) => {
            if (!touchSourceItem) return;
            if (e.cancelable) e.preventDefault();
            const touch = e.touches[0];
            const elem = document.elementFromPoint(touch.clientX, touch.clientY);
            const targetItem = elem ? elem.closest('.draggable-accion') : null;

            container.querySelectorAll('.draggable-accion').forEach(el => {
                el.classList.remove('border-b-2', 'border-b-blue-500', 'border-t-2', 'border-t-blue-500');
            });

            if (targetItem && targetItem !== touchSourceItem) {
                currentHoverTarget = targetItem;
                const targetIdx = parseInt(targetItem.getAttribute('data-index'), 10);
                if (targetIdx > touchSourceIdx) {
                    targetItem.classList.add('border-b-2', 'border-b-blue-500');
                } else {
                    targetItem.classList.add('border-t-2', 'border-t-blue-500');
                }
            } else {
                currentHoverTarget = null;
            }
        }, { passive: false });

        handle.addEventListener('touchend', async () => {
            if (touchSourceItem) {
                touchSourceItem.classList.remove('opacity-40', 'ring-2', 'ring-blue-500', 'bg-blue-50');
            }
            container.querySelectorAll('.draggable-accion').forEach(el => {
                el.classList.remove('border-b-2', 'border-b-blue-500', 'border-t-2', 'border-t-blue-500');
            });

            if (touchSourceItem && currentHoverTarget && currentHoverTarget !== touchSourceItem) {
                const targetIdx = parseInt(currentHoverTarget.getAttribute('data-index'), 10);
                if (!isNaN(touchSourceIdx) && !isNaN(targetIdx) && touchSourceIdx !== targetIdx) {
                    await reordenarAccionesPartido(touchSourceIdx, targetIdx);
                }
            }

            touchSourceItem = null;
            touchSourceIdx = null;
            currentHoverTarget = null;
        });

        handle.addEventListener('touchcancel', () => {
            if (touchSourceItem) {
                touchSourceItem.classList.remove('opacity-40', 'ring-2', 'ring-blue-500', 'bg-blue-50');
            }
            container.querySelectorAll('.draggable-accion').forEach(el => {
                el.classList.remove('border-b-2', 'border-b-blue-500', 'border-t-2', 'border-t-blue-500');
            });
            touchSourceItem = null;
            touchSourceIdx = null;
            currentHoverTarget = null;
        });
    });

    // Reordenar mediante Drag and Drop de escritorio (HTML5)
    let draggedItemIdx = null;

    container.querySelectorAll('.draggable-accion').forEach(item => {
        item.addEventListener('dragstart', (e) => {
            draggedItemIdx = parseInt(item.getAttribute('data-index'), 10);
            e.dataTransfer.effectAllowed = 'move';
            setTimeout(() => item.classList.add('opacity-40', 'border-dashed', 'border-slate-400'), 0);
        });

        item.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            
            const targetItem = e.target.closest('.draggable-accion');
            if (targetItem && targetItem !== item) {
                const targetIdx = parseInt(targetItem.getAttribute('data-index'), 10);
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
            const targetItem = e.target.closest('.draggable-accion');
            if (targetItem) {
                targetItem.classList.remove('border-b-2', 'border-b-blue-500', 'border-t-2', 'border-t-blue-500');
            }
        });

        item.addEventListener('drop', async (e) => {
            e.preventDefault();
            const targetItem = e.target.closest('.draggable-accion');
            if (targetItem) {
                targetItem.classList.remove('border-b-2', 'border-b-blue-500', 'border-t-2', 'border-t-blue-500');
            }
            
            if (targetItem && draggedItemIdx !== null) {
                const targetIdx = parseInt(targetItem.getAttribute('data-index'), 10);
                if (draggedItemIdx !== targetIdx) {
                    await reordenarAccionesPartido(draggedItemIdx, targetIdx);
                }
            }
        });

        item.addEventListener('dragend', () => {
            item.classList.remove('opacity-40', 'border-dashed', 'border-slate-400');
            container.querySelectorAll('.draggable-accion').forEach(el => {
                el.classList.remove('border-b-2', 'border-b-blue-500', 'border-t-2', 'border-t-blue-500');
            });
            draggedItemIdx = null;
        });
    });

    container.querySelectorAll('.chk-active-accion').forEach(cb => {
        cb.addEventListener('change', async (e) => {
            const id = e.currentTarget.getAttribute('data-id');
            const isActive = e.currentTarget.checked;
            const refList = currentMatchTab === 'propias' ? partidoObj.configAcciones : partidoObj.configAccionesRival;
            const idx = refList.findIndex(a => a.id === id);
            if (idx !== -1) {
                refList[idx].isActive = isActive;
                const updateObj = currentMatchTab === 'propias' ? { configAcciones: refList } : { configAccionesRival: refList };
                await updateDoc(doc(db, 'partidos', partidoIdActivo), updateObj);
                renderListaConfigAcciones();
            }
        });
    });

    container.querySelectorAll('.btn-edit-accion').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const id = e.currentTarget.getAttribute('data-id');
            const list = currentMatchTab === 'propias' ? getAccionesPartido() : getAccionesRivalPartido();
            const acc = list.find(a => a.id === id);
            if (acc) {
                document.getElementById('input-accion-id').value = acc.id;
                document.getElementById('input-accion-nombre').value = acc.nombre;
                document.getElementById('input-accion-icon').value = acc.icon;
                document.getElementById('input-accion-color').value = acc.color;
                document.getElementById('input-accion-isChange').checked = !!acc.isChange;
                document.getElementById('input-accion-score').value = acc.score !== undefined ? acc.score : '';
                document.getElementById('input-accion-modulo').value = acc.modulo || 'General';
                document.getElementById('title-form-accion').innerText = currentMatchTab === 'propias' ? 'Editar Acción' : 'Editar Acción Rival';
                document.getElementById('btn-save-accion').innerText = 'Guardar Cambios';
                document.getElementById('btn-cancel-accion').classList.remove('hidden');
                document.getElementById('btn-save-accion').classList.remove('w-full');
            }
        });
    });

    container.querySelectorAll('.btn-delete-accion').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const id = e.currentTarget.getAttribute('data-id');
            if (await confirmarAccion('¿Seguro que quieres eliminar esta acción?')) {
                const list = currentMatchTab === 'propias' ? getAccionesPartido() : getAccionesRivalPartido();
                const newList = list.filter(a => a.id !== id);
                if (currentMatchTab === 'propias') {
                    partidoObj.configAcciones = newList;
                    await updateDoc(doc(db, 'partidos', partidoIdActivo), { configAcciones: newList });
                } else {
                    partidoObj.configAccionesRival = newList;
                    await updateDoc(doc(db, 'partidos', partidoIdActivo), { configAccionesRival: newList });
                }
                renderListaConfigAcciones();
            }
        });
    });
}

function resetFormAccion() {
    document.getElementById('input-accion-id').value = '';
    document.getElementById('input-accion-nombre').value = '';
    document.getElementById('input-accion-icon').value = 'fa-bolt';
    document.getElementById('input-accion-color').value = 'text-slate-500';
    document.getElementById('input-accion-isChange').checked = false;
    document.getElementById('input-accion-score').value = '';
    document.getElementById('input-accion-modulo').value = 'General';
    document.getElementById('title-form-accion').innerText = currentMatchTab === 'propias' ? 'Nueva Acción' : 'Nueva Acción Rival';
    document.getElementById('btn-save-accion').innerText = 'Añadir Acción';
    document.getElementById('btn-cancel-accion').classList.add('hidden');
    document.getElementById('btn-save-accion').classList.add('w-full');
}

async function guardarNuevaAccion() {
    const idField = document.getElementById('input-accion-id').value;
    const nombre = document.getElementById('input-accion-nombre').value.trim();
    let icon = document.getElementById('input-accion-icon').value.trim();
    const color = document.getElementById('input-accion-color').value;
    const isChange = document.getElementById('input-accion-isChange').checked;
    const scoreVal = document.getElementById('input-accion-score').value.trim();
    const score = scoreVal !== '' ? parseFloat(scoreVal) : undefined;
    const modulo = document.getElementById('input-accion-modulo').value;

    if (!nombre) {
        mostrarNotificacion('El nombre es obligatorio', true);
        return;
    }
    if (!icon) {
        icon = isChange ? 'fa-arrows-rotate' : 'fa-bolt'; // default icon
    }
    
    // Remove "fa-solid" just keep the icon name if user copied whole class
    icon = icon.replace('fa-solid ', '').trim();
    if (!icon.startsWith('fa-')) icon = 'fa-' + icon;

    let newList = currentMatchTab === 'propias' ? [...getAccionesPartido()] : [...getAccionesRivalPartido()];

    if (idField) {
        // Edit
        const idx = newList.findIndex(a => a.id === idField);
        if (idx !== -1) {
            newList[idx] = { ...newList[idx], nombre, icon, color, isChange, modulo };
            if (score !== undefined) newList[idx].score = score;
            else delete newList[idx].score;
        }
    } else {
        // Add
        const newId = 'acc_' + Date.now().toString(36);
        const newAcc = { id: newId, nombre, icon, color, isChange, isActive: true, modulo };
        if (score !== undefined) newAcc.score = score;
        newList.push(newAcc);
    }

    if (currentMatchTab === 'propias') {
        partidoObj.configAcciones = newList;
        await updateDoc(doc(db, 'partidos', partidoIdActivo), { configAcciones: newList });
    } else {
        partidoObj.configAccionesRival = newList;
        await updateDoc(doc(db, 'partidos', partidoIdActivo), { configAccionesRival: newList });
    }
    
    resetFormAccion();
    renderListaConfigAcciones();
}

// --------------------------------- ACCIONES ---------------------------------
function renderAcciones() {
    const container = document.getElementById('directo-acciones-list');
    
    // Si no hemos escogido modulos y el modal no está abierto, no renderizar botones
    if (misModulosActivos.length === 0 && !rolesModalOpen) {
        container.innerHTML = `<div class="col-span-full p-4 text-center text-slate-500 text-sm">No has seleccionado ningún módulo de rastreo. <button class="btn-abrir-roles text-blue-500 underline ml-1">Seleccionar</button></div>`;
        container.querySelector('.btn-abrir-roles')?.addEventListener('click', abrirModalRoles);
        return;
    }

    const defaultModuloMap = [...DEFAULT_ACCIONES, ...DEFAULT_ACCIONES_RIVAL].reduce((map, defAcc) => {
        map[defAcc.id] = defAcc.modulo;
        return map;
    }, {});

    const list = getAccionesPartido().filter(acc => {
        if (acc.isActive === false) return false;
        
        const mod = acc.modulo || defaultModuloMap[acc.id] || 'General'; 

        // Muestra si la accion está asignada al modulo que tiene el usuario
        return misModulosActivos.includes(mod);
    });

    container.innerHTML = list.map(acc => {
        let btnCls = 'bg-white border hover:bg-slate-50';
        if (acc.isChange) btnCls = 'bg-amber-50 border-amber-200 hover:bg-amber-100 text-amber-700';

        return `
            <button class="btn-accion flex flex-col sm:flex-row items-center justify-start sm:justify-center p-2 rounded-lg transition-colors shadow-sm text-left sm:text-center ${btnCls}" data-id="${acc.id}">
                <i class="fa-solid ${acc.icon} ${acc.color} text-lg sm:text-2xl mb-1 sm:mb-2 mr-2 sm:mr-0 shrink-0 w-6 text-center"></i>
                <span class="text-[10px] sm:text-xs font-bold text-slate-700 leading-tight flex-1 break-words">${acc.nombre}</span>
            </button>
        `;
    }).join('');

    container.querySelectorAll('.btn-accion').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const id = e.currentTarget.getAttribute('data-id');
            manejarClickAccion(id);
        });
    });
}

function contarAccionBarraDirecto(accionId) {
    if (!Array.isArray(efemeridesList) || efemeridesList.length === 0) return 0;
    return efemeridesList.reduce((acc, ef) => {
        const t = (ef.tipo || ef.accionId || '').toLowerCase();
        if (accionId === 'corner-favor') {
            return (t === 'corner-favor' || t === 'corner') ? acc + 1 : acc;
        }
        if (accionId === 'corner-contra') {
            return (t === 'corner-contra' || t === 'corner-rival') ? acc + 1 : acc;
        }
        return t === accionId.toLowerCase() ? acc + 1 : acc;
    }, 0);
}

function renderAccionesRival() {
    const container = document.getElementById('directo-acciones-rival-list');
    if (!container) return;
    container.className = 'grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2 shrink-0 mb-2';
    const list = getAccionesRivalPartido().filter(acc => acc.isActive !== false);
    container.innerHTML = list.map(acc => {
        const count = contarAccionBarraDirecto(acc.id);
        let btnCls = 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700';
        let badgeCls = 'bg-slate-100 text-slate-700';

        if (acc.id === 'corner-favor' || acc.esPropio) {
            btnCls = 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100 text-emerald-800';
            badgeCls = 'bg-emerald-200/80 text-emerald-900';
        } else if (acc.id === 'corner-contra') {
            btnCls = 'bg-orange-50 border-orange-200 hover:bg-orange-100 text-orange-800';
            badgeCls = 'bg-orange-200/80 text-orange-900';
        } else if (acc.id === 'amarilla-rival' || (acc.color && acc.color.includes('yellow'))) {
            btnCls = 'bg-yellow-50 border-yellow-300 hover:bg-yellow-100 text-yellow-800';
            badgeCls = 'bg-yellow-200/80 text-yellow-900';
        } else if (acc.id === 'roja-rival' || (acc.color && acc.color.includes('red'))) {
            btnCls = 'bg-red-50 border-red-200 hover:bg-red-100 text-red-700';
            badgeCls = 'bg-red-200/80 text-red-800';
        }

        return `
            <button class="btn-add-accion-rival w-full border rounded-lg px-2 sm:px-2.5 py-1.5 flex items-center justify-between sm:justify-center transition-colors shadow-sm gap-1.5 ${btnCls}" data-id="${acc.id}">
                <span class="flex items-center gap-1.5 min-w-0 truncate">
                    <i class="fa-solid ${acc.icon} ${acc.color} text-xs sm:text-sm shrink-0"></i>
                    <span class="text-[11px] sm:text-xs font-bold font-sans truncate">${acc.nombre}</span>
                </span>
                <span class="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none shrink-0 ${badgeCls}" title="Total acumulado en el partido">${count}</span>
            </button>
        `;
    }).join('');
}

function manejarClickAccion(accionId) {
    if (!jugadorSeleccionadoId || !partidoIdActivo) return;
    
    const acc = getAccionesPartido().find(a => a.id === accionId);
    if (!acc) return;

    if (acc.isChange) {
        accionCambioPendiente = acc;
        abrirModalSustitucion();
    } else {
        registrarEfemeride(acc);
    }
}

async function registrarEfemeride(accDef, extraData = {}) {
    if (!jugadorSeleccionadoId) return;

    const jInfo = todosLosJugadores.find(j => j.id === jugadorSeleccionadoId);
    if (!jInfo) return;

    const esAmarilla = esTarjetaAmarillaPropia({ tipo: accDef.id, nombre: accDef.nombre, ...extraData });
    const esRojaDirecta = esTarjetaRojaPropia({ tipo: accDef.id, nombre: accDef.nombre, ...extraData });
    let esDobleAmarilla = false;

    if (esAmarilla) {
        const previas = (efemeridesList || []).filter(ef => ef.jugadorId === jInfo.id && esTarjetaAmarillaPropia(ef)).length;
        if (previas >= 1) {
            const ok = await confirmarAccion(
                `${jInfo.nombre} ya tiene una tarjeta amarilla. La 2ª amarilla supone TARJETA ROJA, expulsión del campo y 1 partido de sanción. ¿Registrar expulsión?`,
                'Registrar 2ª Amarilla',
                'text-rose-600'
            );
            if (!ok) return;
            esDobleAmarilla = true;
        }
    } else if (esRojaDirecta) {
        const ok = await confirmarAccion(
            `¿Registrar tarjeta roja directa y expulsión de ${jInfo.nombre}? Saldrá del campo. Podrás indicar los partidos de sanción en su ficha cuando conozcas la resolución.`,
            'Expulsar',
            'text-rose-600'
        );
        if (!ok) return;
    }

    const msActuales = calcularMsActuales();
    const totalSecs = Math.floor(msActuales / 1000);
    const min = Math.floor(totalSecs / 60);
    const sec = totalSecs % 60;
    const tiempoStr = formatoCrono(msActuales);
    
    const e = {
        tipo: accDef.id,
        nombre: esDobleAmarilla ? '2ª Amarilla (Tarjeta Roja)' : accDef.nombre,
        jugadorId: jInfo.id,
        jugadorNombre: jInfo.nombre,
        jugadorDorsal: jInfo.dorsal,
        minuto: min,
        segundo: sec,
        tiempoAnotado: tiempoStr,
        minutoMs: msActuales,
        periodo: partidoObj?.cronometro?.periodo || '1ª Parte',
        timestamp: Date.now(),
        icon: esDobleAmarilla ? 'fa-square' : accDef.icon,
        color: esDobleAmarilla ? 'text-rose-600' : accDef.color,
        creadoPor: auth.currentUser ? auth.currentUser.uid : 'anon',
        ...(esDobleAmarilla ? { dobleAmarilla: true, nota: extraData.nota || 'Expulsión por doble tarjeta amarilla' } : {}),
        ...extraData
    };

    try {
        await addDoc(collection(db, 'partidos', partidoIdActivo, 'efemerides'), e);
        if (esDobleAmarilla) {
            mostrarNotificacion(`2ª Amarilla (Roja) — ${jInfo.nombre} expulsado`);
        } else if (esRojaDirecta) {
            mostrarNotificacion(`Tarjeta Roja — ${jInfo.nombre} expulsado`);
        } else {
            mostrarNotificacion(`${accDef.nombre} registrado`);
        }
    } catch(err) {
        console.error("Error al guardar acción:", err);
        mostrarNotificacion("Error al guardar acción", true);
    }

    clearSeleccionJugador();
}


// --------------------------------- SUSTITUCIÓN ---------------------------------
function abrirModalSustitucion() {
    const banquilloContainer = document.getElementById('sustitucion-banquillo-list');
    const jSale = todosLosJugadores.find(j => j.id === jugadorSeleccionadoId);
    
    document.getElementById('sustitucion-jugador-sale').innerText = `#${jSale?.dorsal || ''} ${jSale?.nombre || 'Error'}`;

    const convocados = partidoObj?.convocados || [];
    const enCampo = partidoObj?.enCampo || [];

    // Banquillo = Convocados que no están enCampo ni expulsados
    const expulsados = obtenerIdsExpulsados(efemeridesList);
    const banquilloIds = convocados.filter(id => !enCampo.includes(id) && !expulsados.has(id));
    const jugadoresBanquillo = todosLosJugadores.filter(j => banquilloIds.includes(j.id));
    jugadoresBanquillo.sort(compararJugadoresPorPosicion);

    if (jugadoresBanquillo.length === 0) {
        banquilloContainer.innerHTML = '<div class="text-slate-400 p-4 text-center">No hay jugadores en el banquillo.</div>';
        document.getElementById('btn-save-modal-sustitucion').disabled = true;
    } else {
        banquilloContainer.innerHTML = jugadoresBanquillo.map(j => `
            <label class="flex items-center p-3 border rounded-lg hover:bg-blue-50 cursor-pointer transition-colors bg-white">
                <input type="radio" name="radio-entra" value="${j.id}" class="w-5 h-5 mr-3 text-blue-600 focus:ring-blue-500">
                <span class="font-bold w-8 text-slate-400 shrink-0">#${j.dorsal}</span>
                <span class="font-semibold text-slate-800">${j.nombre}</span>
            </label>
        `).join('');
        document.getElementById('btn-save-modal-sustitucion').disabled = false;
    }

    document.getElementById('modal-sustitucion').classList.remove('hidden');
}

function cerrarModalCambio() {
    document.getElementById('modal-sustitucion').classList.add('hidden');
    accionCambioPendiente = null;
}

async function ejecutarCambio() {
    const radioSelected = document.querySelector('input[name="radio-entra"]:checked');
    if (!radioSelected) {
        alert("Selecciona quién entra al campo.");
        return;
    }

    const jEntraId = radioSelected.value;
    const jSaleId = jugadorSeleccionadoId;
    const jEntra = todosLosJugadores.find(j => j.id === jEntraId);

    // 1. Guardar efeméride del cambio
    await registrarEfemeride(accionCambioPendiente, {
        jugadorEntraId: jEntraId,
        jugadorEntraNombre: jEntra?.nombre,
        jugadorEntraDorsal: jEntra?.dorsal
    });

    cerrarModalCambio();
    
    // 2. Modificar EnCampo en el partido
    try {
        let nuevosEnCampo = [...(partidoObj.enCampo || [])];
        
        // Quitar al que sale
        if (jSaleId) {
            nuevosEnCampo = nuevosEnCampo.filter(id => id !== jSaleId);
        }
        
        // Añadir al que entra
        if (jEntraId && !nuevosEnCampo.includes(jEntraId)) {
            nuevosEnCampo.push(jEntraId);
        }

        const eqModalidad = todosLosEquipos.find(eq => eq.id === partidoObj.equipoId)?.modalidad;
        const maxJug = (eqModalidad === 'Fútbol 7' || partidoObj.modalidad === 'Fútbol 7') ? 7 : 11;
        if (nuevosEnCampo.length > maxJug) {
            nuevosEnCampo = nuevosEnCampo.slice(0, maxJug);
        }

        partidoObj.enCampo = nuevosEnCampo;

        await updateDoc(doc(db, 'partidos', partidoIdActivo), {
            enCampo: nuevosEnCampo
        });
        
        clearSeleccionJugador();
    } catch(e) {
        console.error("Error al actualizar enCampo:", e);
    }
}


function updateMarcadorDirecto() {
    let golesMios = 0;
    let golesRival = 0;
    efemeridesList.forEach(e => {
        const eTipo = e.tipo || e.accionId;
        if (eTipo && typeof eTipo === 'string' && eTipo.startsWith('gol-')) {
            if (eTipo === 'gol-rival') {
                golesRival++;
            } else {
                golesMios++;
            }
        }
    });

    const lblIzq = document.getElementById('directo-marcador-izq') || document.getElementById('directo-marcador-mio');
    const lblDer = document.getElementById('directo-marcador-der') || document.getElementById('directo-marcador-rival');
    const lblIzqNom = document.getElementById('directo-marcador-izq-nom');
    const lblDerNom = document.getElementById('directo-marcador-der-nom');

    const isLocal = !partidoObj || partidoObj.esLocal !== false;
    const rivalName = partidoObj?.rival || 'Rival';
    const miEquipo = todosLosEquipos.find(eq => eq.id === partidoObj?.equipoId)?.nombre || 'Mi Equipo';

    if (isLocal) {
        // Mi equipo juega en CASA / LOCAL (Izquierda), Rival es VISITANTE (Derecha)
        if (lblIzq) {
            lblIzq.innerText = golesMios;
            lblIzq.className = 'text-xl sm:text-2xl font-bold text-emerald-400 leading-tight';
            lblIzq.title = `${miEquipo} (Local)`;
        }
        if (lblIzqNom) lblIzqNom.innerText = miEquipo;

        if (lblDer) {
            lblDer.innerText = golesRival;
            lblDer.className = 'text-xl sm:text-2xl font-bold text-rose-400 leading-tight';
            lblDer.title = `${rivalName} (Visitante)`;
        }
        if (lblDerNom) lblDerNom.innerText = rivalName;
    } else {
        // Mi equipo juega FUERA / VISITANTE (Derecha), Rival es LOCAL (Izquierda)
        if (lblIzq) {
            lblIzq.innerText = golesRival;
            lblIzq.className = 'text-xl sm:text-2xl font-bold text-rose-400 leading-tight';
            lblIzq.title = `${rivalName} (Local)`;
        }
        if (lblIzqNom) lblIzqNom.innerText = rivalName;

        if (lblDer) {
            lblDer.innerText = golesMios;
            lblDer.className = 'text-xl sm:text-2xl font-bold text-emerald-400 leading-tight';
            lblDer.title = `${miEquipo} (Visitante)`;
        }
        if (lblDerNom) lblDerNom.innerText = miEquipo;
    }
    
    if (partidoObj && partidoIdActivo) {
        let resultadoStr;
        if (partidoObj.esLocal === false) {
            resultadoStr = `${golesRival} - ${golesMios}`;
        } else {
            resultadoStr = `${golesMios} - ${golesRival}`;
        }
        
        if (partidoObj.resultado !== resultadoStr && getRolActual() !== 'viewer') {
            updateDoc(doc(db, 'partidos', partidoIdActivo), { resultado: resultadoStr }).catch(e => console.error(e));
        }
    }
}

// --------------------------------- TIMELINE (EFEMÉRIDES) ---------------------------------
function renderEfemerides() {
    updateMarcadorDirecto();
    const container = document.getElementById('directo-timeline');
    
    if (efemeridesList.length === 0) {
        container.innerHTML = '<div class="text-center text-slate-400 py-6">Aún no hay acciones registradas.</div>';
        return;
    }

    const miEquipoNom = todosLosEquipos.find(eq => eq.id === partidoObj?.equipoId)?.nombre || 'Mi Equipo';
    const rivalNom = partidoObj?.rival || 'Rival';

    const segundasAmarillasIds = new Set();
    const amarillasCrono = {};
    [...efemeridesList].reverse().forEach(ef => {
        if (ef.jugadorId && esTarjetaAmarillaPropia(ef)) {
            amarillasCrono[ef.jugadorId] = (amarillasCrono[ef.jugadorId] || 0) + 1;
            if (ef.dobleAmarilla || amarillasCrono[ef.jugadorId] >= 2) {
                segundasAmarillasIds.add(ef.id);
            }
        }
    });

    container.innerHTML = efemeridesList.map(e => {
        const isSust = (e.tipo === 'sustitucion' || e.tipo === 'sustitucion-lesion');
        const tieneJugador = Boolean(e.jugadorId || (e.jugadorNombre && e.jugadorNombre !== 'undefined'));
        const esDobleAm = Boolean(e.dobleAmarilla || segundasAmarillasIds.has(e.id));

        let desc = '';
        if (tieneJugador) {
            const dorsalTxt = (e.jugadorDorsal !== undefined && e.jugadorDorsal !== null && e.jugadorDorsal !== '' && e.jugadorDorsal !== 'undefined') ? `#${e.jugadorDorsal} ` : '';
            desc = `<span class="font-bold text-slate-800">${dorsalTxt}${e.jugadorNombre || ''}</span>`;
            if (isSust) {
                desc += ` <i class="fa-solid fa-arrow-right-long text-slate-400 mx-2"></i> <span class="font-bold text-slate-800">#${e.jugadorEntraDorsal ?? ''} ${e.jugadorEntraNombre || ''}</span>`;
            }
        } else if (e.esPropio || e.ambito === 'propio' || e.tipo === 'corner-favor') {
            desc = `<span class="font-semibold text-emerald-700">${miEquipoNom}</span>`;
        } else {
            desc = `<span class="font-semibold text-rose-600">${rivalNom}</span>`;
        }

        const tInfo = extraerTiempoEfemeride(e);
        const displayTiempo = e.tiempoAnotado || formatearTiempoAnotado(tInfo.min, tInfo.sec);
        const iconoHtml = esDobleAm
            ? `<span class="relative inline-block w-4 h-4 shrink-0" title="Expulsión por doble amarilla">
                    <span class="absolute left-0 top-0 w-2.5 h-3.5 rounded-[2px] bg-amber-400 border border-amber-500"></span>
                    <span class="absolute right-0 bottom-0 w-2.5 h-3.5 rounded-[2px] bg-rose-600 border border-rose-700"></span>
               </span>`
            : `<i class="fa-solid ${e.icon} ${e.color} text-xs sm:text-sm"></i>`;
        const tituloAccion = esDobleAm ? '2ª Amarilla (Tarjeta Roja)' : e.nombre;

        return `
            <div class="flex items-center gap-2 sm:gap-3 p-1.5 sm:p-2 bg-white/80 border border-slate-100 rounded-lg shadow-sm group hover:bg-white transition-colors">
                <div class="text-[10px] sm:text-xs font-bold text-slate-400 w-10 sm:w-12 text-center shrink-0">
                    <div>${displayTiempo}</div>
                    <div class="text-[8px] sm:text-[9px] uppercase leading-none mt-0.5">${e.periodo}</div>
                </div>
                <div class="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-slate-50 flex items-center justify-center shrink-0">
                    ${iconoHtml}
                </div>
                <div class="flex-1 min-w-0">
                    <div class="text-xs sm:text-sm font-bold ${esDobleAm ? 'text-rose-600' : 'text-slate-600'} mb-0.5 truncate">${tituloAccion}</div>
                    <div class="text-[10px] sm:text-xs truncate">${desc}</div>
                </div>
                <div class="flex items-center gap-0.5 shrink-0">
                    <button class="require-editor btn-edit-efemeride text-slate-300 hover:text-blue-500 md:opacity-0 group-hover:opacity-100 transition-opacity p-1 sm:p-2" data-id="${e.id}" title="Editar"><i class="fa-solid fa-pen text-xs"></i></button>
                    <button class="require-editor btn-del-efemeride text-slate-300 hover:text-red-500 md:opacity-0 group-hover:opacity-100 transition-opacity p-1 sm:p-2" data-id="${e.id}" title="Eliminar"><i class="fa-solid fa-trash text-xs"></i></button>
                </div>
            </div>
        `;
    }).join('');

    container.querySelectorAll('.btn-edit-efemeride').forEach(btn => {
        btn.addEventListener('click', (ev) => {
            const id = ev.currentTarget.getAttribute('data-id');
            const ef = efemeridesList.find(x => x.id === id);
            if (ef && partidoObj) {
                abrirModalAccionPartido(partidoObj, ef, null);
            }
        });
    });

    container.querySelectorAll('.btn-del-efemeride').forEach(btn => {
        btn.addEventListener('click', async (ev) => {
            const id = ev.currentTarget.getAttribute('data-id');
            if (await confirmarAccion("¿Eliminar este registro?")) {
                try {
                    await deleteDoc(doc(db, 'partidos', partidoIdActivo, 'efemerides', id));
                    await recalcularResultadoPartido(partidoIdActivo);
                    mostrarNotificacion("Registro eliminado");
                } catch(err) {
                    mostrarNotificacion("Error al eliminar", true);
                }
            }
        });
    });
}
