import { calcularPromediosEvaluacion, formatearMesNombre } from './tecnificacion-criterios.js';

export let evaluacionesEquipo = [];

export function setEvaluacionesEquipo(lista) {
    evaluacionesEquipo = Array.isArray(lista) ? lista : [];
}

export function obtenerEvaluacionesPorJugador(jugadorId) {
    if (!jugadorId) return [];
    return evaluacionesEquipo
        .filter(ev => ev.jugadorId === jugadorId)
        .slice()
        .sort((a, b) => {
            const fA = String(a.fecha || '');
            const fB = String(b.fecha || '');
            if (fA !== fB) return fB.localeCompare(fA);
            return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
        });
}

export function obtenerUltimaEvaluacionJugador(jugadorId) {
    const lista = obtenerEvaluacionesPorJugador(jugadorId);
    return lista.length > 0 ? lista[0] : null;
}

export function obtenerResumenEvaluacionJugador(jugadorId) {
    const lista = obtenerEvaluacionesPorJugador(jugadorId);
    if (lista.length === 0) {
        return { total: 0, ultima: null, mediaGlobal: null, mesCorto: '' };
    }
    const ultima = lista[0];
    const media = Number.isFinite(Number(ultima.mediaGlobal)) && Number(ultima.mediaGlobal) > 0
        ? Number(ultima.mediaGlobal)
        : calcularPromediosEvaluacion(ultima.puntuaciones || {}, ultima.perfil || 'jugador').mediaGlobal;

    const mesLabel = (ultima.mesNombre || formatearMesNombre(ultima.mes || '') || '').slice(0, 3);
    return {
        total: lista.length,
        ultima,
        mediaGlobal: media > 0 ? media : null,
        mesCorto: mesLabel
    };
}
