import { auth, db, collection, doc, setDoc, onSnapshot, query, limit, serverTimestamp } from './firebase-config.js';
import { equipoIdActivo } from './mod-jugadores.js';
import { esSuperadmin, todosLosEquipos } from './mod-equipos.js';

const HEARTBEAT_INTERVAL_MS = 90 * 1000;
const ONLINE_WINDOW_MS = 3 * 60 * 1000;
const RECENT_WINDOW_MS = 15 * 60 * 1000;
const UI_REFRESH_INTERVAL_MS = 15 * 1000;
const MIN_VISIBILITY_PING_MS = 30 * 1000;
const DEBOUNCE_CHANGE_MS = 2500;

const VISTAS_LABELS = {
    'view-dashboard': 'Inicio',
    'view-plantilla': 'Plantilla',
    'view-ejercicios': 'Ejercicios',
    'view-sesiones': 'Sesiones',
    'view-partidos': 'Partidos',
    'view-directo': 'Directo',
    'view-pizarra': 'Pizarra',
    'view-estadisticas': 'Estadísticas',
    'view-configuracion': 'Configuración'
};

let presenciaEventsBound = false;
let heartbeatTimer = null;
let uiRefreshTimer = null;
let changeDebounceTimer = null;
let unsubPresencia = null;
let lastPingAt = 0;
let lastSnapshotKey = '';
let activeUserUid = null;

let registrosPresencia = [];
let filtroEstado = 'online'; // 'online' | 'todos'
let searchTerm = '';

function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function logFirestoreError(error, operationType, path) {
    const info = {
        error: error instanceof Error ? error.message : String(error),
        operationType,
        path,
        authInfo: {
            userId: auth.currentUser?.uid || null,
            email: auth.currentUser?.email || null,
            emailVerified: auth.currentUser?.emailVerified ?? null,
            isAnonymous: auth.currentUser?.isAnonymous ?? null
        }
    };
    console.error('Firestore Error:', JSON.stringify(info));
}

function obtenerVistaActiva() {
    const visibleSection = document.querySelector('.view-section:not(.hidden)');
    const id = visibleSection?.id || 'view-dashboard';
    return String(id).slice(0, 60);
}

function obtenerNombreEquipoActivo() {
    if (!equipoIdActivo) return '';
    const eq = todosLosEquipos.find(e => e.id === equipoIdActivo);
    return String(eq?.nombre || '').trim().slice(0, 100);
}

function construirPayloadPresencia(online = true) {
    const user = auth.currentUser;
    if (!user || user.isAnonymous || !user.emailVerified) return null;

    const fallbackNombre = user.email ? user.email.split('@')[0] : 'Entrenador';
    const nombre = String(user.displayName || fallbackNombre).trim().slice(0, 100) || 'Entrenador';
    const payload = {
        uid: user.uid,
        nombre,
        equipoId: String(equipoIdActivo || '').slice(0, 128),
        equipoNombre: obtenerNombreEquipoActivo(),
        vista: obtenerVistaActiva(),
        online: Boolean(online),
        lastSeen: serverTimestamp()
    };
    if (user.email) {
        payload.email = String(user.email).trim().slice(0, 160);
    }
    return payload;
}

async function enviarPresencia(online = true, { force = false } = {}) {
    const user = auth.currentUser;
    if (!user || user.isAnonymous || !user.emailVerified) return;

    const payload = construirPayloadPresencia(online);
    if (!payload) return;

    const stateKey = `${payload.online}|${payload.equipoId}|${payload.equipoNombre}|${payload.vista}`;
    const ahora = Date.now();
    if (!force && online && stateKey === lastSnapshotKey && ahora - lastPingAt < MIN_VISIBILITY_PING_MS) {
        return;
    }

    lastPingAt = ahora;
    lastSnapshotKey = stateKey;

    const path = `presencia/${user.uid}`;
    try {
        await setDoc(doc(db, 'presencia', user.uid), payload, { merge: true });
    } catch (err) {
        if (err?.code !== 'permission-denied' || auth.currentUser) {
            logFirestoreError(err, 'write', path);
        }
    }
}

function programarActualizacionPresencia() {
    if (changeDebounceTimer) clearTimeout(changeDebounceTimer);
    changeDebounceTimer = setTimeout(() => {
        if (document.visibilityState === 'visible') {
            enviarPresencia(true);
        }
    }, DEBOUNCE_CHANGE_MS);
}

function detenerTimersYListeners() {
    if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
    }
    if (uiRefreshTimer) {
        clearInterval(uiRefreshTimer);
        uiRefreshTimer = null;
    }
    if (changeDebounceTimer) {
        clearTimeout(changeDebounceTimer);
        changeDebounceTimer = null;
    }
    if (unsubPresencia) {
        unsubPresencia();
        unsubPresencia = null;
    }
}

export async function marcarPresenciaOffline() {
    detenerTimersYListeners();
    try {
        await enviarPresencia(false, { force: true });
    } catch (_) {
        // Best-effort during sign-out
    }
}

function obtenerTimestampMs(reg) {
    const ls = reg?.lastSeen;
    if (!ls) return 0;
    if (typeof ls.toMillis === 'function') return ls.toMillis();
    if (typeof ls.seconds === 'number') return ls.seconds * 1000;
    if (typeof ls === 'number') return ls;
    return 0;
}

function clasificarEstado(reg, ahora = Date.now()) {
    const ms = obtenerTimestampMs(reg);
    const diff = ms > 0 ? Math.max(0, ahora - ms) : Infinity;
    if (reg?.online === true && diff <= ONLINE_WINDOW_MS) return 'online';
    if (diff <= RECENT_WINDOW_MS) return 'reciente';
    return 'offline';
}

function formatearHaceCuanto(ms, ahora = Date.now()) {
    if (!ms) return 'Sin datos';
    const diffSec = Math.max(0, Math.floor((ahora - ms) / 1000));
    if (diffSec < 45) return 'Ahora mismo';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `Hace ${diffMin} min`;
    const diffHoras = Math.floor(diffMin / 60);
    if (diffHoras < 24) return `Hace ${diffHoras} h`;
    const fecha = new Date(ms);
    return fecha.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' })
        + ' ' + fecha.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

function suscribirPresenciaSuperadmin() {
    if (unsubPresencia) {
        unsubPresencia();
        unsubPresencia = null;
    }
    if (!esSuperadmin()) {
        registrosPresencia = [];
        renderPanelPresencia();
        return;
    }

    const q = query(collection(db, 'presencia'), limit(100));
    unsubPresencia = onSnapshot(q, (snapshot) => {
        registrosPresencia = [];
        snapshot.forEach((docSnap) => {
            registrosPresencia.push({ id: docSnap.id, ...docSnap.data() });
        });
        renderPanelPresencia();
    }, (err) => {
        if (err?.code !== 'permission-denied' || auth.currentUser) {
            logFirestoreError(err, 'list', 'presencia');
        }
    });

    if (!uiRefreshTimer) {
        uiRefreshTimer = setInterval(() => {
            if (document.visibilityState === 'visible') {
                renderPanelPresencia();
            }
        }, UI_REFRESH_INTERVAL_MS);
    }
}

function actualizarTabsFiltroPresencia() {
    const btnOnline = document.getElementById('btn-presencia-filter-online');
    const btnTodos = document.getElementById('btn-presencia-filter-todos');
    if (!btnOnline || !btnTodos) return;

    const activeCls = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white transition-colors';
    const inactiveCls = 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors';

    btnOnline.className = filtroEstado === 'online' ? activeCls : inactiveCls;
    btnTodos.className = filtroEstado === 'todos' ? activeCls : inactiveCls;
}

export function renderPanelPresencia() {
    const tbody = document.getElementById('superadmin-presencia-list');
    const elOnline = document.getElementById('superadmin-presencia-online');
    const elRecientes = document.getElementById('superadmin-presencia-recientes');
    const elTotal = document.getElementById('superadmin-presencia-total');
    const elBadge = document.getElementById('superadmin-presencia-badge');

    if (!tbody) return;
    if (!esSuperadmin()) {
        tbody.innerHTML = '';
        return;
    }

    const ahora = Date.now();
    const enriched = registrosPresencia.map(reg => {
        const ms = obtenerTimestampMs(reg);
        const estado = clasificarEstado(reg, ahora);
        return { ...reg, _ms: ms, _estado: estado };
    });

    const ordenPeso = { online: 0, reciente: 1, offline: 2 };
    enriched.sort((a, b) => {
        const diffPeso = ordenPeso[a._estado] - ordenPeso[b._estado];
        if (diffPeso !== 0) return diffPeso;
        return b._ms - a._ms;
    });

    const countOnline = enriched.filter(r => r._estado === 'online').length;
    const countRecientes = enriched.filter(r => r._estado === 'reciente').length;
    const countTotal = enriched.length;

    if (elOnline) elOnline.textContent = String(countOnline);
    if (elRecientes) elRecientes.textContent = String(countRecientes);
    if (elTotal) elTotal.textContent = String(countTotal);
    if (elBadge) {
        elBadge.textContent = `${countOnline} ${countOnline === 1 ? 'activo' : 'activos'} ahora`;
    }

    actualizarTabsFiltroPresencia();

    const filtrados = enriched.filter(r => {
        if (filtroEstado === 'online' && r._estado === 'offline') return false;
        if (!searchTerm) return true;
        const eqNombreLive = todosLosEquipos.find(e => e.id === r.equipoId)?.nombre || r.equipoNombre || '';
        const haystack = [
            r.nombre,
            r.email,
            eqNombreLive,
            VISTAS_LABELS[r.vista] || r.vista
        ].filter(Boolean).join(' ').toLowerCase();
        return haystack.includes(searchTerm);
    });

    if (filtrados.length === 0) {
        const msg = filtroEstado === 'online'
            ? 'No hay otros entrenadores activos en los últimos 15 minutos.'
            : 'No se encontraron entrenadores con ese filtro.';
        tbody.innerHTML = `<tr><td colspan="4" class="px-4 py-8 text-center text-slate-400 text-sm">${escapeHtml(msg)}</td></tr>`;
        return;
    }

    const uidActual = auth.currentUser?.uid;
    tbody.innerHTML = filtrados.map(r => {
        const eqInfo = r.equipoId ? todosLosEquipos.find(e => e.id === r.equipoId) : null;
        const eqNombre = eqInfo?.nombre || r.equipoNombre || 'Sin equipo activo';
        const vistaLabel = VISTAS_LABELS[r.vista] || r.vista || '—';
        const esYo = r.uid === uidActual;

        let badgeHtml = '';
        if (r._estado === 'online') {
            badgeHtml = `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>En línea</span>`;
        } else if (r._estado === 'reciente') {
            badgeHtml = `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200"><span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span>Reciente</span>`;
        } else {
            badgeHtml = `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200"><span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span>Desconectado</span>`;
        }

        const btnEquipoHtml = (r.equipoId && eqInfo)
            ? `<button type="button" class="btn-presencia-ver-equipo px-2 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-semibold transition-colors shrink-0" data-id="${escapeHtml(r.equipoId)}" title="Inspeccionar este equipo"><i class="fa-solid fa-eye mr-1"></i>Ver</button>`
            : '';

        return `
            <tr class="hover:bg-slate-50 transition-colors">
                <td class="px-4 py-3">
                    <div class="font-semibold text-slate-800 flex items-center gap-1.5 min-w-[160px]">
                        <span class="truncate max-w-[200px]">${escapeHtml(r.nombre || 'Entrenador')}</span>
                        ${esYo ? '<span class="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">Tú</span>' : ''}
                    </div>
                    ${r.email ? `<div class="text-[11px] text-slate-500 truncate max-w-[220px]">${escapeHtml(r.email)}</div>` : ''}
                </td>
                <td class="px-4 py-3 whitespace-nowrap">
                    <div class="flex flex-col items-start gap-0.5">
                        ${badgeHtml}
                        <span class="text-[11px] text-slate-400">${escapeHtml(formatearHaceCuanto(r._ms, ahora))}</span>
                    </div>
                </td>
                <td class="px-4 py-3">
                    <div class="flex items-center gap-2 min-w-[150px]">
                        <span class="text-sm text-slate-700 font-medium truncate max-w-[180px]" title="${escapeHtml(eqNombre)}">${escapeHtml(eqNombre)}</span>
                        ${btnEquipoHtml}
                    </div>
                </td>
                <td class="px-4 py-3 whitespace-nowrap">
                    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium border border-slate-200">
                        ${escapeHtml(vistaLabel)}
                    </span>
                </td>
            </tr>
        `;
    }).join('');
}

function bindEventsPresencia() {
    if (presenciaEventsBound) return;
    presenciaEventsBound = true;

    document.addEventListener('equipoModificado', () => {
        programarActualizacionPresencia();
        if (esSuperadmin()) renderPanelPresencia();
    });

    document.addEventListener('equiposActualizados', () => {
        if (esSuperadmin()) renderPanelPresencia();
    });

    document.addEventListener('click', (e) => {
        const navLink = e.target.closest('.nav-link[data-target]');
        if (navLink) {
            programarActualizacionPresencia();
        }
    });

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            if (Date.now() - lastPingAt >= MIN_VISIBILITY_PING_MS) {
                enviarPresencia(true, { force: true });
            }
            if (esSuperadmin()) renderPanelPresencia();
        }
    });

    window.addEventListener('pagehide', () => {
        if (auth.currentUser && !auth.currentUser.isAnonymous && auth.currentUser.emailVerified) {
            enviarPresencia(false, { force: true });
        }
    });

    document.getElementById('btn-presencia-filter-online')?.addEventListener('click', () => {
        filtroEstado = 'online';
        renderPanelPresencia();
    });

    document.getElementById('btn-presencia-filter-todos')?.addEventListener('click', () => {
        filtroEstado = 'todos';
        renderPanelPresencia();
    });

    document.getElementById('input-superadmin-search-presencia')?.addEventListener('input', (e) => {
        searchTerm = e.target.value.trim().toLowerCase();
        renderPanelPresencia();
    });

    document.getElementById('btn-presencia-refresh')?.addEventListener('click', () => {
        renderPanelPresencia();
    });

    document.getElementById('superadmin-presencia-list')?.addEventListener('click', (e) => {
        const btn = e.target.closest('.btn-presencia-ver-equipo');
        if (!btn) return;
        const equipoId = btn.getAttribute('data-id');
        if (!equipoId) return;
        document.dispatchEvent(new CustomEvent('superadminInspectEquipo', { detail: { equipoId } }));
    });
}

export function initPresencia() {
    bindEventsPresencia();

    const user = auth.currentUser;
    if (!user || user.isAnonymous || !user.emailVerified) {
        activeUserUid = null;
        detenerTimersYListeners();
        registrosPresencia = [];
        renderPanelPresencia();
        return;
    }

    if (activeUserUid !== user.uid) {
        activeUserUid = user.uid;
        lastPingAt = 0;
        lastSnapshotKey = '';
    }

    enviarPresencia(true, { force: true });

    if (!heartbeatTimer) {
        heartbeatTimer = setInterval(() => {
            if (document.visibilityState === 'visible') {
                enviarPresencia(true, { force: true });
            }
        }, HEARTBEAT_INTERVAL_MS);
    }

    suscribirPresenciaSuperadmin();
}
