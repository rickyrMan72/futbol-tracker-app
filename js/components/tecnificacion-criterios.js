export const ESCALA_TECNIFICACION = [
    { valor: 1, texto: 'Empezando' },
    { valor: 2, texto: 'En camino' },
    { valor: 3, texto: 'Va bien' },
    { valor: 4, texto: 'Muy cerca' },
    { valor: 5, texto: 'Su mejor versión' }
];

export const FRECUENCIAS_EVALUACION = [
    'Semanal',
    'Quincenal',
    'Mensual',
    'Extra'
];

export const MESES_ES = [
    'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
    'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
];

export const SECCIONES_PORTERO = [
    {
        id: 'tecnico',
        titulo: 'TÉCNICO',
        criterios: [
            { key: 'gk_blocaje', label: 'Blocaje y agarre' },
            { key: 'gk_desvios', label: 'Desvíos y rechaces' },
            { key: 'gk_caidas', label: 'Caídas y estiradas' },
            { key: 'gk_pies', label: 'Juego con los pies' },
            { key: 'gk_1v1', label: '1 contra 1 y achiques' },
            { key: 'gk_saques', label: 'Saques y distribución' }
        ]
    },
    {
        id: 'tactico',
        titulo: 'TÁCTICO',
        criterios: [
            { key: 'gk_colocacion', label: 'Colocación y bisectriz' },
            { key: 'gk_lectura', label: 'Lectura y salidas' },
            { key: 'gk_comunicacion', label: 'Comunicación y mando' },
            { key: 'gk_espalda', label: 'Gestión del espacio a la espalda' }
        ]
    },
    {
        id: 'fisico',
        titulo: 'FÍSICO',
        criterios: [
            { key: 'gk_velocidad', label: 'Velocidad y agilidad' },
            { key: 'gk_fuerza', label: 'Fuerza y potencia de salto' },
            { key: 'gk_coordinacion', label: 'Coordinación y reflejos' }
        ]
    },
    {
        id: 'psicologico',
        titulo: 'PSICOLÓGICO',
        criterios: [
            { key: 'psi_actitud', label: 'Actitud y esfuerzo' },
            { key: 'psi_valentia', label: 'Valentía e iniciativa' },
            { key: 'psi_concentracion', label: 'Concentración y escucha' },
            { key: 'psi_companerismo', label: 'Compañerismo y respeto' }
        ]
    }
];

export const SECCIONES_JUGADOR = [
    {
        id: 'tecnico',
        titulo: 'TÉCNICO',
        criterios: [
            { key: 'jug_control', label: 'Control y primer toque' },
            { key: 'jug_conduccion', label: 'Conducción y regate' },
            { key: 'jug_pase', label: 'Pase corto y largo' },
            { key: 'jug_tiro', label: 'Tiro y finalización' },
            { key: 'jug_pierna_no_habil', label: 'Dominio pierna no hábil' },
            { key: 'jug_aereo', label: 'Juego aéreo y perfilación' }
        ]
    },
    {
        id: 'tactico',
        titulo: 'TÁCTICO',
        criterios: [
            { key: 'jug_decisiones', label: 'Toma de decisiones' },
            { key: 'jug_desmarques', label: 'Desmarques y ocupación de espacios' },
            { key: 'jug_orientacion', label: 'Orientación corporal y visión' },
            { key: 'jug_presion', label: 'Presión y balance defensivo' }
        ]
    },
    {
        id: 'fisico',
        titulo: 'FÍSICO',
        criterios: [
            { key: 'jug_velocidad', label: 'Velocidad y aceleración' },
            { key: 'jug_agilidad', label: 'Agilidad y cambios de dirección' },
            { key: 'jug_coordinacion', label: 'Coordinación y equilibrio' }
        ]
    },
    {
        id: 'psicologico',
        titulo: 'PSICOLÓGICO',
        criterios: [
            { key: 'psi_actitud', label: 'Actitud y esfuerzo' },
            { key: 'psi_valentia', label: 'Valentía e iniciativa' },
            { key: 'psi_concentracion', label: 'Concentración y escucha' },
            { key: 'psi_companerismo', label: 'Compañerismo y respeto' }
        ]
    }
];

export function esPorteroPosicion(posicion) {
    const p = String(posicion || '').trim().toLowerCase();
    if (!p) return false;
    return p.includes('porter') || p === 'por' || p === 'gk' || p.includes('arquero') || p.includes('guardameta');
}

export function perfilPorPosicion(posicion) {
    return esPorteroPosicion(posicion) ? 'portero' : 'jugador';
}

export function obtenerSeccionesPorPerfil(perfil) {
    return String(perfil || '').toLowerCase() === 'portero' ? SECCIONES_PORTERO : SECCIONES_JUGADOR;
}

export function calcularPromediosEvaluacion(puntuaciones = {}, perfil = 'jugador') {
    const secciones = obtenerSeccionesPorPerfil(perfil);
    const porSeccion = {};
    let totalSuma = 0;
    let totalCount = 0;

    secciones.forEach(sec => {
        let sum = 0;
        let cnt = 0;
        sec.criterios.forEach(c => {
            const v = Number(puntuaciones?.[c.key]);
            if (Number.isFinite(v) && v >= 1 && v <= 5) {
                sum += v;
                cnt++;
                totalSuma += v;
                totalCount++;
            }
        });
        porSeccion[sec.id] = cnt > 0 ? Number((sum / cnt).toFixed(2)) : null;
    });

    const mediaGlobal = totalCount > 0 ? Number((totalSuma / totalCount).toFixed(2)) : 0;
    return { porSeccion, mediaGlobal, totalRespondidas: totalCount };
}

export function formatearMesNombre(ym) {
    if (!ym || typeof ym !== 'string') return '';
    const match = ym.match(/^(\d{4})-(\d{2})$/);
    if (!match) return ym.toUpperCase();
    const idx = parseInt(match[2], 10) - 1;
    return MESES_ES[idx] || ym;
}

export function formatearFechaCorta(fechaStr) {
    if (!fechaStr) return '-';
    const parts = String(fechaStr).split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return fechaStr;
}
