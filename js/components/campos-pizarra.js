export const BASES_CAMPO_LABELS = {
    'completo': 'Completo F11',
    'completo-f7': 'Completo F7',
    'medio': 'Medio campo',
    'medio-f7': 'Medio campo F7 (12 m)',
    'doble-area': 'Doble área',
    'area': 'Área',
    'rectangulo': 'Rectángulo / Cuadrado',
    'cuadricula': 'Cuadrícula / Zonas',
    'vacio': 'Libre (sin líneas)'
};

export const ESTILOS_LINEA_LABELS = {
    'solida': 'Sólida',
    'discontinua': 'Discontinua',
    'punteada': 'Punteada'
};

export const PALETAS_ZONA_LABELS = {
    'tactica': 'Táctica multicolor',
    'alterna': 'Alterna (ajedrez)',
    'carriles': 'Carriles verticales',
    'bandas': 'Zonas horizontales'
};

const VALID_BASES = new Set(Object.keys(BASES_CAMPO_LABELS));
const VALID_ESTILOS_LINEA = new Set(Object.keys(ESTILOS_LINEA_LABELS));
const VALID_PALETAS_ZONA = new Set(Object.keys(PALETAS_ZONA_LABELS));

const PALETAS_COLORES_HEX = {
    tactica: ['#2563eb', '#f59e0b', '#065f46', '#e11d48', '#7c3aed', '#0891b2'],
    alterna: ['#ffffff', '#064e3b'],
    carriles: ['#38bdf8', '#fde047', '#065f46', '#f472b6', '#a78bfa'],
    bandas: ['#0ea5e9', '#f59e0b', '#e11d48', '#8b5cf6', '#065f46']
};

export const DEFAULT_CAMPOS_PIZARRA = [
    {
        id: 'completo',
        nombre: 'Completo F11',
        visible: true,
        base: 'completo',
        ancho: 600,
        alto: 400,
        margen: 20,
        colorFondo: '#10b981',
        cespedFranjas: false,
        colorLineas: '#ffffff',
        opacidadLineas: 0.6,
        grosorLinea: 2,
        estiloLineas: 'solida',
        filas: 1,
        columnas: 1,
        zonasColores: false,
        paletaZonas: 'tactica',
        opacidadZonas: 0.18,
        mostrarLineaMedia: true,
        mostrarCirculo: true,
        mostrarAreas: true,
        mostrarPorterias: true,
        mostrarCorners: true
    },
    {
        id: 'completo-f7',
        nombre: 'Completo F7',
        visible: true,
        base: 'completo-f7',
        ancho: 800,
        alto: 600,
        margen: 20,
        colorFondo: '#10b981',
        cespedFranjas: false,
        colorLineas: '#ffffff',
        opacidadLineas: 0.6,
        grosorLinea: 2,
        estiloLineas: 'solida',
        filas: 1,
        columnas: 1,
        zonasColores: false,
        paletaZonas: 'tactica',
        opacidadZonas: 0.18,
        mostrarLineaMedia: true,
        mostrarCirculo: true,
        mostrarAreas: true,
        mostrarPorterias: true,
        mostrarCorners: true
    },
    {
        id: 'medio',
        nombre: 'Medio',
        visible: true,
        base: 'medio',
        ancho: 500,
        alto: 450,
        margen: 20,
        colorFondo: '#10b981',
        cespedFranjas: false,
        colorLineas: '#ffffff',
        opacidadLineas: 0.6,
        grosorLinea: 2,
        estiloLineas: 'solida',
        filas: 1,
        columnas: 1,
        zonasColores: false,
        paletaZonas: 'tactica',
        opacidadZonas: 0.18,
        mostrarLineaMedia: true,
        mostrarCirculo: true,
        mostrarAreas: true,
        mostrarPorterias: true,
        mostrarCorners: true
    },
    {
        id: 'medio-f7',
        nombre: 'Medio F7 (12 m)',
        visible: true,
        base: 'medio-f7',
        ancho: 540,
        alto: 460,
        margen: 20,
        colorFondo: '#10b981',
        cespedFranjas: false,
        colorLineas: '#ffffff',
        opacidadLineas: 0.6,
        grosorLinea: 2,
        estiloLineas: 'solida',
        filas: 1,
        columnas: 1,
        zonasColores: false,
        paletaZonas: 'tactica',
        opacidadZonas: 0.18,
        mostrarLineaMedia: true,
        mostrarCirculo: true,
        mostrarAreas: true,
        mostrarPorterias: true,
        mostrarCorners: true
    },
    {
        id: 'doble-area',
        nombre: 'Doble área',
        visible: true,
        base: 'doble-area',
        ancho: 600,
        alto: 490,
        margen: 20,
        colorFondo: '#10b981',
        cespedFranjas: true,
        colorLineas: '#ffffff',
        opacidadLineas: 0.75,
        grosorLinea: 2,
        estiloLineas: 'discontinua',
        filas: 1,
        columnas: 1,
        zonasColores: false,
        paletaZonas: 'tactica',
        opacidadZonas: 0.18,
        mostrarLineaMedia: true,
        mostrarCirculo: true,
        mostrarAreas: true,
        mostrarPorterias: true,
        mostrarCorners: true
    },
    {
        id: 'area',
        nombre: 'Área',
        visible: true,
        base: 'area',
        ancho: 600,
        alto: 320,
        margen: 20,
        colorFondo: '#10b981',
        cespedFranjas: false,
        colorLineas: '#ffffff',
        opacidadLineas: 0.6,
        grosorLinea: 2,
        estiloLineas: 'solida',
        filas: 1,
        columnas: 1,
        zonasColores: false,
        paletaZonas: 'tactica',
        opacidadZonas: 0.18,
        mostrarLineaMedia: false,
        mostrarCirculo: true,
        mostrarAreas: true,
        mostrarPorterias: true,
        mostrarCorners: true
    },
    {
        id: 'cuadrado',
        nombre: 'Cuadrado',
        visible: true,
        base: 'rectangulo',
        ancho: 400,
        alto: 400,
        margen: 20,
        colorFondo: '#10b981',
        cespedFranjas: false,
        colorLineas: '#ffffff',
        opacidadLineas: 0.6,
        grosorLinea: 2,
        estiloLineas: 'solida',
        filas: 1,
        columnas: 1,
        zonasColores: false,
        paletaZonas: 'tactica',
        opacidadZonas: 0.18,
        mostrarLineaMedia: false,
        mostrarCirculo: false,
        mostrarAreas: false,
        mostrarPorterias: false,
        mostrarCorners: false
    },
    {
        id: 'cuadricula2',
        nombre: 'Cuadrícula 2x2',
        visible: true,
        base: 'cuadricula',
        ancho: 400,
        alto: 400,
        margen: 20,
        colorFondo: '#10b981',
        cespedFranjas: false,
        colorLineas: '#ffffff',
        opacidadLineas: 0.6,
        grosorLinea: 2,
        estiloLineas: 'solida',
        filas: 2,
        columnas: 2,
        zonasColores: false,
        paletaZonas: 'tactica',
        opacidadZonas: 0.18,
        mostrarLineaMedia: false,
        mostrarCirculo: false,
        mostrarAreas: false,
        mostrarPorterias: false,
        mostrarCorners: false
    },
    {
        id: 'cuadricula3',
        nombre: 'Cuadrícula 3x3',
        visible: true,
        base: 'cuadricula',
        ancho: 450,
        alto: 450,
        margen: 20,
        colorFondo: '#10b981',
        cespedFranjas: false,
        colorLineas: '#ffffff',
        opacidadLineas: 0.6,
        grosorLinea: 2,
        estiloLineas: 'solida',
        filas: 3,
        columnas: 3,
        zonasColores: false,
        paletaZonas: 'tactica',
        opacidadZonas: 0.18,
        mostrarLineaMedia: false,
        mostrarCirculo: false,
        mostrarAreas: false,
        mostrarPorterias: false,
        mostrarCorners: false
    }
];

export const PRESETS_CAMPOS_PIZARRA = [
    {
        key: 'doble-area',
        etiqueta: 'Doble área',
        icono: 'fa-arrows-up-down',
        config: {
            nombre: 'Doble área',
            base: 'doble-area',
            ancho: 600,
            alto: 490,
            margen: 20,
            colorFondo: '#10b981',
            cespedFranjas: true,
            colorLineas: '#ffffff',
            opacidadLineas: 0.75,
            grosorLinea: 2,
            estiloLineas: 'discontinua',
            filas: 1,
            columnas: 1,
            zonasColores: false,
            paletaZonas: 'tactica',
            opacidadZonas: 0.18,
            mostrarLineaMedia: true,
            mostrarCirculo: true,
            mostrarAreas: true,
            mostrarPorterias: true,
            mostrarCorners: true
        }
    },
    {
        key: 'medio-f7',
        etiqueta: 'Medio F7 (12 m)',
        icono: 'fa-square-poll-vertical',
        config: {
            nombre: 'Medio F7 (12 m)',
            base: 'medio-f7',
            ancho: 540,
            alto: 460,
            margen: 20,
            colorFondo: '#10b981',
            cespedFranjas: false,
            colorLineas: '#ffffff',
            opacidadLineas: 0.75,
            grosorLinea: 2,
            estiloLineas: 'solida',
            filas: 1,
            columnas: 1,
            zonasColores: false,
            paletaZonas: 'tactica',
            opacidadZonas: 0.18,
            mostrarLineaMedia: true,
            mostrarCirculo: true,
            mostrarAreas: true,
            mostrarPorterias: true,
            mostrarCorners: true
        }
    },
    {
        key: 'cuad-2x2-dash',
        etiqueta: '2×2 discontinua',
        icono: 'fa-table-cells-large',
        config: {
            nombre: 'Cuadrícula 2×2 discontinua',
            base: 'cuadricula',
            ancho: 440,
            alto: 440,
            margen: 20,
            colorFondo: '#10b981',
            cespedFranjas: false,
            colorLineas: '#ffffff',
            opacidadLineas: 0.8,
            grosorLinea: 2,
            estiloLineas: 'discontinua',
            filas: 2,
            columnas: 2,
            zonasColores: false,
            paletaZonas: 'alterna',
            opacidadZonas: 0.16,
            mostrarLineaMedia: false,
            mostrarCirculo: false,
            mostrarAreas: false,
            mostrarPorterias: false,
            mostrarCorners: false
        }
    },
    {
        key: 'cuad-3x3-zonas',
        etiqueta: '3×3 zonas color',
        icono: 'fa-palette',
        config: {
            nombre: 'Cuadrícula 3×3 zonas',
            base: 'cuadricula',
            ancho: 500,
            alto: 420,
            margen: 20,
            colorFondo: '#10b981',
            cespedFranjas: false,
            colorLineas: '#ffffff',
            opacidadLineas: 0.75,
            grosorLinea: 2,
            estiloLineas: 'discontinua',
            filas: 3,
            columnas: 3,
            zonasColores: true,
            paletaZonas: 'tactica',
            opacidadZonas: 0.2,
            mostrarLineaMedia: false,
            mostrarCirculo: false,
            mostrarAreas: false,
            mostrarPorterias: false,
            mostrarCorners: false
        }
    },
    {
        key: 'carriles-3',
        etiqueta: '3 carriles',
        icono: 'fa-table-columns',
        config: {
            nombre: '3 carriles verticales',
            base: 'cuadricula',
            ancho: 560,
            alto: 380,
            margen: 20,
            colorFondo: '#10b981',
            cespedFranjas: false,
            colorLineas: '#ffffff',
            opacidadLineas: 0.75,
            grosorLinea: 2,
            estiloLineas: 'discontinua',
            filas: 1,
            columnas: 3,
            zonasColores: true,
            paletaZonas: 'carriles',
            opacidadZonas: 0.18,
            mostrarLineaMedia: false,
            mostrarCirculo: true,
            mostrarAreas: false,
            mostrarPorterias: false,
            mostrarCorners: false
        }
    },
    {
        key: 'bandas-3',
        etiqueta: '3 zonas horiz.',
        icono: 'fa-bars-staggered',
        config: {
            nombre: '3 zonas horizontales',
            base: 'cuadricula',
            ancho: 520,
            alto: 420,
            margen: 20,
            colorFondo: '#10b981',
            cespedFranjas: false,
            colorLineas: '#ffffff',
            opacidadLineas: 0.75,
            grosorLinea: 2,
            estiloLineas: 'punteada',
            filas: 3,
            columnas: 1,
            zonasColores: true,
            paletaZonas: 'bandas',
            opacidadZonas: 0.18,
            mostrarLineaMedia: false,
            mostrarCirculo: false,
            mostrarAreas: false,
            mostrarPorterias: false,
            mostrarCorners: false
        }
    }
];

function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
}

function clamp(num, min, max, fallback) {
    const n = Number(num);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

function sanitizeHex(hex, fallback) {
    const str = String(hex || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(str)) return str.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(str)) {
        return ('#' + str[1] + str[1] + str[2] + str[2] + str[3] + str[3]).toLowerCase();
    }
    return fallback;
}

function sanitizeId(id) {
    return String(id || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 64);
}

export function hexToRgba(hex, alpha = 0.6) {
    const safeHex = sanitizeHex(hex, '#ffffff');
    const a = clamp(alpha, 0.1, 1, 0.6);
    const r = parseInt(safeHex.slice(1, 3), 16);
    const g = parseInt(safeHex.slice(3, 5), 16);
    const b = parseInt(safeHex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${a})`;
}

export function normalizarCampoConfig(raw, fallbackIndex = 0) {
    const baseDefault = DEFAULT_CAMPOS_PIZARRA[0];
    if (!raw || typeof raw !== 'object') {
        return clone(DEFAULT_CAMPOS_PIZARRA[fallbackIndex] || baseDefault);
    }

    const rawId = sanitizeId(raw.id);
    const defaultMatch = DEFAULT_CAMPOS_PIZARRA.find(c => c.id === rawId);
    const def = defaultMatch || baseDefault;

    const base = VALID_BASES.has(raw.base) ? raw.base : def.base;
    const nombre = String(raw.nombre ?? def.nombre ?? 'Campo').trim().slice(0, 48) || 'Campo';

    const estiloLineas = VALID_ESTILOS_LINEA.has(raw.estiloLineas) ? raw.estiloLineas : (def.estiloLineas || 'solida');
    const paletaZonas = VALID_PALETAS_ZONA.has(raw.paletaZonas) ? raw.paletaZonas : (def.paletaZonas || 'tactica');

    return {
        id: rawId || `campo_${Date.now().toString(36)}_${fallbackIndex}`,
        nombre,
        visible: raw.visible !== false,
        base,
        ancho: Math.round(clamp(raw.ancho, 240, 1200, def.ancho)),
        alto: Math.round(clamp(raw.alto, 200, 900, def.alto)),
        margen: Math.round(clamp(raw.margen, 0, 80, def.margen)),
        colorFondo: sanitizeHex(raw.colorFondo, def.colorFondo),
        cespedFranjas: Boolean(raw.cespedFranjas),
        colorLineas: sanitizeHex(raw.colorLineas, def.colorLineas),
        opacidadLineas: Number(clamp(raw.opacidadLineas, 0.15, 1, def.opacidadLineas).toFixed(2)),
        grosorLinea: Number(clamp(raw.grosorLinea, 1, 6, def.grosorLinea).toFixed(1)),
        estiloLineas,
        filas: Math.round(clamp(raw.filas, 1, 10, def.filas)),
        columnas: Math.round(clamp(raw.columnas, 1, 10, def.columnas)),
        zonasColores: Boolean(raw.zonasColores),
        paletaZonas,
        opacidadZonas: Number(clamp(raw.opacidadZonas, 0.06, 0.5, def.opacidadZonas ?? 0.18).toFixed(2)),
        mostrarLineaMedia: raw.mostrarLineaMedia !== undefined ? Boolean(raw.mostrarLineaMedia) : def.mostrarLineaMedia,
        mostrarCirculo: raw.mostrarCirculo !== undefined ? Boolean(raw.mostrarCirculo) : def.mostrarCirculo,
        mostrarAreas: raw.mostrarAreas !== undefined ? Boolean(raw.mostrarAreas) : def.mostrarAreas,
        mostrarPorterias: raw.mostrarPorterias !== undefined ? Boolean(raw.mostrarPorterias) : def.mostrarPorterias,
        mostrarCorners: raw.mostrarCorners !== undefined ? Boolean(raw.mostrarCorners) : def.mostrarCorners
    };
}

export function normalizarListaCampos(lista) {
    if (!Array.isArray(lista) || lista.length === 0) {
        return clone(DEFAULT_CAMPOS_PIZARRA);
    }
    const seen = new Set();
    const out = [];
    lista.forEach((item, idx) => {
        const norm = normalizarCampoConfig(item, idx);
        let id = norm.id;
        let suffix = 2;
        while (seen.has(id)) {
            id = `${norm.id}_${suffix++}`;
        }
        norm.id = id;
        seen.add(id);
        out.push(norm);
    });
    return out.length > 0 ? out : clone(DEFAULT_CAMPOS_PIZARRA);
}

let camposConfigurados = clone(DEFAULT_CAMPOS_PIZARRA);

export function getCamposConfigurados() {
    return clone(camposConfigurados);
}

export function getCamposVisibles() {
    const visibles = camposConfigurados.filter(c => c.visible !== false);
    return clone(visibles.length > 0 ? visibles : [camposConfigurados[0] || DEFAULT_CAMPOS_PIZARRA[0]]);
}

export function getCampoById(id) {
    const key = String(id || 'completo');
    const found = camposConfigurados.find(c => c.id === key);
    if (found) return clone(found);
    const def = DEFAULT_CAMPOS_PIZARRA.find(c => c.id === key);
    if (def) return clone(def);
    return clone(camposConfigurados[0] || DEFAULT_CAMPOS_PIZARRA[0]);
}

export function getFieldDims(idOrConfig) {
    const cfg = typeof idOrConfig === 'object' && idOrConfig !== null
        ? normalizarCampoConfig(idOrConfig)
        : getCampoById(idOrConfig);
    return { w: cfg.ancho, h: cfg.alto };
}

export function getFieldBackgroundColor(idOrConfig) {
    const cfg = typeof idOrConfig === 'object' && idOrConfig !== null
        ? normalizarCampoConfig(idOrConfig)
        : getCampoById(idOrConfig);
    return cfg.colorFondo || '#10b981';
}

export function setCamposConfigurados(lista, { emitirEvento = true } = {}) {
    camposConfigurados = normalizarListaCampos(lista);
    if (emitirEvento && typeof document !== 'undefined') {
        document.dispatchEvent(new CustomEvent('camposConfigActualizados', {
            detail: { campos: getCamposConfigurados() }
        }));
    }
}

export function poblarSelectCampos(selectEl, selectedValue = null, { incluirOcultoActual = true } = {}) {
    if (!selectEl) return 'completo';

    const visibles = getCamposVisibles();
    const valorDeseado = selectedValue ?? selectEl.value ?? visibles[0]?.id ?? 'completo';

    selectEl.innerHTML = '';

    visibles.forEach(campo => {
        const opt = document.createElement('option');
        opt.value = campo.id;
        opt.textContent = campo.nombre;
        selectEl.appendChild(opt);
    });

    const estaVisible = visibles.some(c => c.id === valorDeseado);
    if (!estaVisible && incluirOcultoActual && valorDeseado) {
        const oculto = camposConfigurados.find(c => c.id === valorDeseado)
            || DEFAULT_CAMPOS_PIZARRA.find(c => c.id === valorDeseado);
        if (oculto) {
            const opt = document.createElement('option');
            opt.value = oculto.id;
            opt.textContent = `${oculto.nombre} (oculto)`;
            selectEl.appendChild(opt);
        }
    }

    const existeEnSelect = Array.from(selectEl.options).some(o => o.value === valorDeseado);
    const valorFinal = existeEnSelect ? valorDeseado : (selectEl.options[0]?.value || 'completo');
    selectEl.value = valorFinal;
    return valorFinal;
}

export function drawConfiguredFieldOnCanvas(targetCanvas, typeOrConfig) {
    if (!targetCanvas) return null;

    const cfg = typeof typeOrConfig === 'object' && typeOrConfig !== null
        ? normalizarCampoConfig(typeOrConfig)
        : getCampoById(typeOrConfig);

    targetCanvas.getObjects().slice().forEach(o => {
        if (
            o.isFieldLine ||
            (o.type === 'group' && o.getObjects().length >= 5 && !o.isPlayer && !o.isBall && !o.isCone && !o.isPica && !o.isMiniPorteria && !o.isPorteria && !o.isZonaRect)
        ) {
            targetCanvas.remove(o);
        }
    });

    const bgColor = cfg.colorFondo || '#10b981';
    targetCanvas.setBackgroundColor(bgColor, () => {});

    const elements = [];
    const cw = cfg.ancho;
    const ch = cfg.alto;
    const l0 = Math.min(cfg.margen, Math.floor(cw * 0.2));
    const t0 = Math.min(cfg.margen, Math.floor(ch * 0.2));
    const w = Math.max(40, cw - l0 * 2);
    const h = Math.max(40, ch - t0 * 2);

    const strokeColor = hexToRgba(cfg.colorLineas, cfg.opacidadLineas);
    const sw = cfg.grosorLinea || 2;
    const dotRadius = Math.max(2, sw * 1.25);

    const getDashArray = (estilo) => {
        if (estilo === 'discontinua') return [Math.max(6, sw * 4.5), Math.max(4, sw * 3)];
        if (estilo === 'punteada') return [Math.max(2, sw * 1.1), Math.max(4, sw * 2.8)];
        return null;
    };
    const innerDash = getDashArray(cfg.estiloLineas);

    const rectTransp = (l, t, rw, rh) => new fabric.Rect({
        left: l, top: t, width: rw, height: rh,
        fill: 'transparent', stroke: strokeColor, strokeWidth: sw
    });
    const rectFill = (l, t, rw, rh) => new fabric.Rect({
        left: l, top: t, width: rw, height: rh,
        fill: bgColor, stroke: strokeColor, strokeWidth: sw
    });
    const line = (x1, y1, x2, y2, dashArray = null) => new fabric.Line([x1, y1, x2, y2], {
        stroke: strokeColor,
        strokeWidth: sw,
        ...(dashArray ? { strokeDashArray: dashArray } : {})
    });
    const circleTransp = (l, t, r) => new fabric.Circle({
        left: l, top: t, radius: r,
        fill: 'transparent', stroke: strokeColor, strokeWidth: sw,
        originX: 'center', originY: 'center'
    });
    const arc = (l, t, r, startA, endA) => new fabric.Circle({
        left: l, top: t, radius: r,
        fill: 'transparent', stroke: strokeColor, strokeWidth: sw,
        originX: 'center', originY: 'center',
        startAngle: startA, endAngle: endA
    });
    const svgArc = (d) => new fabric.Path(d, {
        fill: 'transparent',
        stroke: strokeColor,
        strokeWidth: sw,
        objectCaching: false
    });
    const dot = (l, t) => new fabric.Circle({
        left: l, top: t, radius: dotRadius,
        fill: strokeColor, originX: 'center', originY: 'center'
    });

    if (cfg.cespedFranjas) {
        const stripeCount = 10;
        const stripeW = w / stripeCount;
        for (let i = 0; i < stripeCount; i += 2) {
            elements.push(new fabric.Rect({
                left: l0 + i * stripeW,
                top: t0,
                width: stripeW,
                height: h,
                fill: 'rgba(255,255,255,0.06)',
                strokeWidth: 0
            }));
        }
    }

    if (cfg.base === 'completo') {
        const sx = w / 560;
        const sy = h / 360;
        const sc = Math.min(sx, sy);

        elements.push(rectTransp(l0, t0, w, h));

        if (cfg.mostrarLineaMedia) {
            elements.push(line(l0 + w / 2, t0, l0 + w / 2, t0 + h, innerDash));
        }
        if (cfg.mostrarCirculo) {
            elements.push(circleTransp(l0 + w / 2, t0 + h / 2, 60 * sc));
            elements.push(dot(l0 + w / 2, t0 + h / 2));
        }

        if (cfg.mostrarCorners) {
            const cr = 10 * sc;
            elements.push(arc(l0, t0, cr, 0, Math.PI / 2));
            elements.push(arc(l0 + w, t0, cr, Math.PI / 2, Math.PI));
            elements.push(arc(l0, t0 + h, cr, Math.PI * 1.5, Math.PI * 2));
            elements.push(arc(l0 + w, t0 + h, cr, Math.PI, Math.PI * 1.5));
        }

        if (cfg.mostrarAreas) {
            const penW = 85 * sx;
            const penH = 180 * sy;
            const goalAreaW = 30 * sx;
            const goalAreaH = 70 * sy;
            const penSpotOffset = 65 * sx;
            const dRadius = 50 * sc;

            // Left area
            elements.push(circleTransp(l0 + penSpotOffset, t0 + h / 2, dRadius));
            elements.push(rectFill(l0, t0 + (h / 2) - penH / 2, penW, penH));
            elements.push(rectTransp(l0, t0 + (h / 2) - goalAreaH / 2, goalAreaW, goalAreaH));
            elements.push(dot(l0 + penSpotOffset, t0 + h / 2));

            // Right area
            elements.push(circleTransp(l0 + w - penSpotOffset, t0 + h / 2, dRadius));
            elements.push(rectFill(l0 + w - penW, t0 + (h / 2) - penH / 2, penW, penH));
            elements.push(rectTransp(l0 + w - goalAreaW, t0 + (h / 2) - goalAreaH / 2, goalAreaW, goalAreaH));
            elements.push(dot(l0 + w - penSpotOffset, t0 + h / 2));
        }

        if (cfg.mostrarPorterias) {
            const goalDepth = Math.max(8, Math.min(18, 15 * sx));
            const goalH = 50 * sy;
            elements.push(rectTransp(l0 - goalDepth, t0 + (h / 2) - goalH / 2, goalDepth, goalH));
            elements.push(rectTransp(l0 + w, t0 + (h / 2) - goalH / 2, goalDepth, goalH));
        }

    } else if (cfg.base === 'completo-f7') {
        // Official Fútbol 7 layout scaled proportionally (60 m × 40 m reference):
        // - Goal: 6 m wide
        // - Goal area (área de meta): 3 m deep × 12 m wide (3 m beyond each post)
        // - Penalty area (área de penalti): 9 m deep × 24 m wide (9 m beyond each post)
        // - Penalty spot: on the 9 m front line of the penalty area
        // - Penalty arc: radius 6 m centered on the penalty spot, bulging outward
        // - Offside line (línea de campo atrás / fuera de juego): 12 m from each goal line
        // - Center circle: radius 6 m
        const sx = w / 60;
        const sy = h / 40;
        const sc = Math.min(sx, sy);
        const cy = t0 + h / 2;

        const svgArc = (d) => new fabric.Path(d, {
            fill: 'transparent',
            stroke: strokeColor,
            strokeWidth: sw,
            objectCaching: false
        });

        // Outer field lines
        elements.push(rectTransp(l0, t0, w, h));

        // Halfway line
        if (cfg.mostrarLineaMedia) {
            elements.push(line(l0 + w / 2, t0, l0 + w / 2, t0 + h, innerDash));
        }

        // Center circle (r = 6 m) & spot
        if (cfg.mostrarCirculo) {
            elements.push(circleTransp(l0 + w / 2, cy, 6 * sc));
            elements.push(dot(l0 + w / 2, cy));
        }

        // Corner arcs (inside the pitch)
        if (cfg.mostrarCorners) {
            const cr = Math.max(8, 0.9 * sc);
            elements.push(svgArc(`M ${l0 + cr} ${t0} A ${cr} ${cr} 0 0 1 ${l0} ${t0 + cr}`));
            elements.push(svgArc(`M ${l0 + w} ${t0 + cr} A ${cr} ${cr} 0 0 1 ${l0 + w - cr} ${t0}`));
            elements.push(svgArc(`M ${l0 + w - cr} ${t0 + h} A ${cr} ${cr} 0 0 1 ${l0 + w} ${t0 + h - cr}`));
            elements.push(svgArc(`M ${l0} ${t0 + h - cr} A ${cr} ${cr} 0 0 1 ${l0 + cr} ${t0 + h}`));
        }

        // Areas, penalty spots, outward 6 m penalty arcs, and 12 m offside lines
        if (cfg.mostrarAreas) {
            const offsideX = 12 * sx;
            const penW = 9 * sx;
            const penH = Math.min(h * 0.85, 24 * sy);
            const goalAreaW = 3 * sx;
            const goalAreaH = Math.min(penH * 0.8, 12 * sy);
            const dRadius = 6 * sc;
            const spotRadius = Math.max(3, sw * 1.45);
            const spotDot = (lx, ly) => new fabric.Circle({
                left: lx, top: ly, radius: spotRadius,
                fill: strokeColor, originX: 'center', originY: 'center'
            });

            // 12 m offside lines (línea de campo atrás)
            elements.push(line(l0 + offsideX, t0, l0 + offsideX, t0 + h, innerDash));
            elements.push(line(l0 + w - offsideX, t0, l0 + w - offsideX, t0 + h, innerDash));

            // Left side
            const leftPenX = l0 + penW;
            elements.push(rectTransp(l0, cy - penH / 2, penW, penH));
            elements.push(rectTransp(l0, cy - goalAreaH / 2, goalAreaW, goalAreaH));
            elements.push(svgArc(`M ${leftPenX} ${cy - dRadius} A ${dRadius} ${dRadius} 0 0 1 ${leftPenX} ${cy + dRadius}`));
            elements.push(spotDot(leftPenX, cy));

            // Right side
            const rightPenX = l0 + w - penW;
            elements.push(rectTransp(rightPenX, cy - penH / 2, penW, penH));
            elements.push(rectTransp(l0 + w - goalAreaW, cy - goalAreaH / 2, goalAreaW, goalAreaH));
            elements.push(svgArc(`M ${rightPenX} ${cy + dRadius} A ${dRadius} ${dRadius} 0 0 1 ${rightPenX} ${cy - dRadius}`));
            elements.push(spotDot(rightPenX, cy));
        }

        // Goals (6 m wide) with subtle post markers on the goal line
        if (cfg.mostrarPorterias) {
            const goalDepth = Math.max(8, Math.min(18, 1.4 * sx));
            const goalH = 6 * sy;
            const postR = Math.max(2.2, sw * 1.1);
            const postDot = (px, py) => new fabric.Circle({
                left: px, top: py, radius: postR,
                fill: strokeColor, originX: 'center', originY: 'center'
            });

            // Left goal
            elements.push(rectTransp(l0 - goalDepth, cy - goalH / 2, goalDepth, goalH));
            elements.push(postDot(l0, cy - goalH / 2));
            elements.push(postDot(l0, cy + goalH / 2));

            // Right goal
            elements.push(rectTransp(l0 + w, cy - goalH / 2, goalDepth, goalH));
            elements.push(postDot(l0 + w, cy - goalH / 2));
            elements.push(postDot(l0 + w, cy + goalH / 2));
        }

    } else if (cfg.base === 'medio') {
        // Reserve bottom space for the protruding center circle and extend both sidelines to frame it
        const mh = Math.max(40, ch - t0 - Math.round(ch * 0.22));
        const sx = w / 460;
        const sy = mh / 330;
        const sc = Math.min(sx, sy);
        const sideBottomY = t0 + h;

        const svgArc = (d) => new fabric.Path(d, {
            fill: 'transparent',
            stroke: strokeColor,
            strokeWidth: sw,
            objectCaching: false
        });

        elements.push(rectTransp(l0, t0, w, mh));

        if (cfg.mostrarCirculo) {
            const maxCenterR = Math.max(20, sideBottomY - (t0 + mh) - 4);
            const centerR = Math.min(70 * sc, maxCenterR);
            // Continue both sidelines down past the halfway line to match the full center circle
            elements.push(line(l0, t0 + mh, l0, sideBottomY));
            elements.push(line(l0 + w, t0 + mh, l0 + w, sideBottomY));
            elements.push(circleTransp(l0 + w / 2, t0 + mh, centerR));
            elements.push(dot(l0 + w / 2, t0 + mh));
        }

        if (cfg.mostrarCorners) {
            const cr = 10 * sc;
            elements.push(svgArc(`M ${l0 + cr} ${t0} A ${cr} ${cr} 0 0 1 ${l0} ${t0 + cr}`));
            elements.push(svgArc(`M ${l0 + w} ${t0 + cr} A ${cr} ${cr} 0 0 1 ${l0 + w - cr} ${t0}`));
        }

        if (cfg.mostrarAreas) {
            const penW = 220 * sx;
            const penH = 100 * sy;
            const goalAreaW = 90 * sx;
            const goalAreaH = 40 * sy;
            const penSpotY = t0 + 80 * sy;

            elements.push(circleTransp(l0 + w / 2, penSpotY, 60 * sc));
            elements.push(rectFill(l0 + (w / 2) - penW / 2, t0, penW, penH));
            elements.push(rectTransp(l0 + (w / 2) - penW / 2, t0, penW, penH));
            elements.push(rectTransp(l0 + (w / 2) - goalAreaW / 2, t0, goalAreaW, goalAreaH));
            elements.push(dot(l0 + w / 2, penSpotY));
        }

        if (cfg.mostrarPorterias) {
            const goalW = 60 * sx;
            const goalH = Math.max(8, Math.min(18, 15 * sy));
            elements.push(rectTransp(l0 + (w / 2) - goalW / 2, t0 - goalH, goalW, goalH));
        }

    } else if (cfg.base === 'medio-f7') {
        // Half Fútbol 7 pitch (40 m wide × 30 m half-length) with 12 m offside line
        const mh = Math.max(40, ch - t0 - Math.round(ch * 0.2));
        const sx = w / 40;
        const sy = mh / 30;
        const sc = Math.min(sx, sy);
        const cx = l0 + w / 2;
        const sideBottomY = t0 + h;

        // Outer half-pitch lines
        elements.push(rectTransp(l0, t0, w, mh));

        // Center circle (r = 6 m) & extended sidelines to frame it
        if (cfg.mostrarCirculo) {
            const maxCenterR = Math.max(20, sideBottomY - (t0 + mh) - 4);
            const centerR = Math.min(6 * sc, maxCenterR);
            elements.push(line(l0, t0 + mh, l0, sideBottomY));
            elements.push(line(l0 + w, t0 + mh, l0 + w, sideBottomY));
            elements.push(circleTransp(cx, t0 + mh, centerR));
            elements.push(dot(cx, t0 + mh));
        }

        // Top corners (inward)
        if (cfg.mostrarCorners) {
            const cr = Math.max(8, 0.9 * sc);
            elements.push(svgArc(`M ${l0 + cr} ${t0} A ${cr} ${cr} 0 0 1 ${l0} ${t0 + cr}`));
            elements.push(svgArc(`M ${l0 + w} ${t0 + cr} A ${cr} ${cr} 0 0 1 ${l0 + w - cr} ${t0}`));
        }

        // Penalty area (9 m × 24 m), goal area (3 m × 12 m), penalty spot, outward 6 m arc, and 12 m offside line
        if (cfg.mostrarAreas) {
            const offsideY = t0 + 12 * sy;
            const penW = Math.min(w * 0.85, 24 * sx);
            const penH = 9 * sy;
            const goalAreaW = Math.min(penW * 0.8, 12 * sx);
            const goalAreaH = 3 * sy;
            const dRadius = 6 * sc;
            const penLineY = t0 + penH;
            const spotRadius = Math.max(3, sw * 1.45);

            // 12 m offside line (línea de campo atrás)
            elements.push(line(l0, offsideY, l0 + w, offsideY, innerDash));

            elements.push(rectTransp(cx - penW / 2, t0, penW, penH));
            elements.push(rectTransp(cx - goalAreaW / 2, t0, goalAreaW, goalAreaH));
            elements.push(svgArc(`M ${cx + dRadius} ${penLineY} A ${dRadius} ${dRadius} 0 0 1 ${cx - dRadius} ${penLineY}`));
            elements.push(new fabric.Circle({
                left: cx, top: penLineY, radius: spotRadius,
                fill: strokeColor, originX: 'center', originY: 'center'
            }));
        }

        // Goal (6 m wide) with post markers
        if (cfg.mostrarPorterias) {
            const goalW = 6 * sx;
            const goalH = Math.max(8, Math.min(18, 1.6 * sy));
            const postR = Math.max(2.2, sw * 1.1);
            const postDot = (px, py) => new fabric.Circle({
                left: px, top: py, radius: postR,
                fill: strokeColor, originX: 'center', originY: 'center'
            });
            elements.push(rectTransp(cx - goalW / 2, t0 - goalH, goalW, goalH));
            elements.push(postDot(cx - goalW / 2, t0));
            elements.push(postDot(cx + goalW / 2, t0));
        }

    } else if (cfg.base === 'doble-area') {
        // Vertical F11 half-pitch (68 m × 52.5 m reference) for "Doble área / Defensa de área":
        // - Top: goal, penalty area (16.5 × 40.32 m), goal area (5.5 × 18.32 m), penalty spot (11 m), outward D-arc (r = 9.15 m), top corners & 9.15 m ticks
        // - Middle: horizontal dividing line at 50% height (respects inner line style, default dashed)
        // - Sides: two subtle vertical wide-channel reference lines (~11 m from each sideline)
        // - Bottom (halfway line): second outward goal + top semicircle of the center circle (r = 9.15 m)
        const sx = w / 68;
        const sy = h / 52.5;
        const sc = Math.min(sx, sy);
        const cx = l0 + w / 2;
        const bottomY = t0 + h;

        // Outer boundary rectangle
        elements.push(rectTransp(l0, t0, w, h));

        // Subtle vertical wide-channel lines (carriles laterales)
        if (cfg.mostrarAreas) {
            const channelOffset = 11 * sx;
            const guideColor = hexToRgba(cfg.colorLineas, Math.max(0.15, cfg.opacidadLineas * 0.75));
            const guideSw = Math.max(1, sw * 0.55);
            elements.push(new fabric.Line([l0 + channelOffset, t0, l0 + channelOffset, bottomY], {
                stroke: guideColor, strokeWidth: guideSw
            }));
            elements.push(new fabric.Line([l0 + w - channelOffset, t0, l0 + w - channelOffset, bottomY], {
                stroke: guideColor, strokeWidth: guideSw
            }));
        }

        // Horizontal dividing line at mid-height (default dashed)
        if (cfg.mostrarLineaMedia) {
            elements.push(line(l0, t0 + h / 2, l0 + w, t0 + h / 2, innerDash));
        }

        // Top corners (inward arcs) + subtle 9.15 m corner-kick distance ticks
        if (cfg.mostrarCorners) {
            const cr = Math.max(8, 1.3 * sc);
            const tick = Math.max(4, Math.min(7, t0 - 4));
            elements.push(svgArc(`M ${l0 + cr} ${t0} A ${cr} ${cr} 0 0 1 ${l0} ${t0 + cr}`));
            elements.push(svgArc(`M ${l0 + w} ${t0 + cr} A ${cr} ${cr} 0 0 1 ${l0 + w - cr} ${t0}`));

            const dist915x = 9.15 * sx;
            const dist915y = 9.15 * sy;
            if (tick > 2) {
                elements.push(line(l0 + dist915x, t0 - tick, l0 + dist915x, t0));
                elements.push(line(l0 + w - dist915x, t0 - tick, l0 + w - dist915x, t0));
                elements.push(line(l0 - tick, t0 + dist915y, l0, t0 + dist915y));
                elements.push(line(l0 + w, t0 + dist915y, l0 + w + tick, t0 + dist915y));
            }
        }

        // Top penalty area, goal area, penalty spot, and outward D-arc
        if (cfg.mostrarAreas) {
            const penW = 40.32 * sx;
            const penH = 16.5 * sy;
            const goalAreaW = 18.32 * sx;
            const goalAreaH = 5.5 * sy;
            const penSpotY = t0 + 11 * sy;
            const dRadius = 9.15 * sc;
            const dy = Math.max(0, penH - 11 * sy);
            const arcHalfX = dy < dRadius ? Math.sqrt(Math.max(0, dRadius * dRadius - dy * dy)) : 0;
            const penLineY = t0 + penH;

            elements.push(rectTransp(cx - penW / 2, t0, penW, penH));
            elements.push(rectTransp(cx - goalAreaW / 2, t0, goalAreaW, goalAreaH));
            if (arcHalfX > 1) {
                elements.push(svgArc(`M ${cx + arcHalfX} ${penLineY} A ${dRadius} ${dRadius} 0 0 1 ${cx - arcHalfX} ${penLineY}`));
            }
            elements.push(dot(cx, penSpotY));
        }

        // Bottom center-circle semicircle arching upward from the bottom line
        if (cfg.mostrarCirculo) {
            const centerR = Math.min(9.15 * sc, h * 0.24);
            elements.push(svgArc(`M ${cx - centerR} ${bottomY} A ${centerR} ${centerR} 0 0 1 ${cx + centerR} ${bottomY}`));
        }

        // Goals on top and bottom edges (outward)
        if (cfg.mostrarPorterias) {
            const goalW = Math.max(44, 7.32 * sx * 1.15);
            const goalDepth = Math.max(8, Math.min(16, Math.max(10, t0 - 3)));
            elements.push(rectTransp(cx - goalW / 2, t0 - goalDepth, goalW, goalDepth));
            elements.push(rectTransp(cx - goalW / 2, bottomY, goalW, goalDepth));
        }

    } else if (cfg.base === 'area') {
        const sx = w / 560;
        const sy = h / 260;
        const sc = Math.min(sx, sy);

        // 1/4 pitch: goal line and both sidelines down to the bottom margin (open toward midfield)
        elements.push(line(l0, t0, l0 + w, t0));
        elements.push(line(l0, t0, l0, t0 + h));
        elements.push(line(l0 + w, t0, l0 + w, t0 + h));

        if (cfg.mostrarCorners) {
            const cr = Math.max(8, 12 * sc);
            elements.push(svgArc(`M ${l0 + cr} ${t0} A ${cr} ${cr} 0 0 1 ${l0} ${t0 + cr}`));
            elements.push(svgArc(`M ${l0 + w} ${t0 + cr} A ${cr} ${cr} 0 0 1 ${l0 + w - cr} ${t0}`));
        }

        if (cfg.mostrarAreas) {
            const pw = 300 * sx;
            const ph = 120 * sy;
            const gw = 100 * sx;
            const gh = 40 * sy;
            const penSpotY = t0 + 90 * sy;

            elements.push(circleTransp(l0 + w / 2, penSpotY, 70 * sc));
            elements.push(rectFill(l0 + (w / 2) - pw / 2, t0, pw, ph));
            elements.push(rectTransp(l0 + (w / 2) - pw / 2, t0, pw, ph));
            elements.push(rectTransp(l0 + (w / 2) - gw / 2, t0, gw, gh));
            elements.push(dot(l0 + w / 2, penSpotY));
        }

        if (cfg.mostrarPorterias) {
            const goalW = 70 * sx;
            const goalH = Math.max(8, Math.min(18, 15 * sy));
            elements.push(rectTransp(l0 + (w / 2) - goalW / 2, t0 - goalH, goalW, goalH));
        }

    } else if (cfg.base === 'rectangulo') {
        elements.push(rectTransp(l0, t0, w, h));
        if (cfg.mostrarLineaMedia) {
            elements.push(line(l0 + w / 2, t0, l0 + w / 2, t0 + h, innerDash));
        }
        if (cfg.mostrarCirculo) {
            const cr = Math.min(w, h) * 0.16;
            elements.push(circleTransp(l0 + w / 2, t0 + h / 2, cr));
            elements.push(dot(l0 + w / 2, t0 + h / 2));
        }

    } else if (cfg.base === 'cuadricula') {
        const cols = Math.max(1, Math.min(10, cfg.columnas || 2));
        const rows = Math.max(1, Math.min(10, cfg.filas || 2));

        // Optional colored zone fills rendered underneath the grid lines
        if (cfg.zonasColores) {
            const palette = PALETAS_COLORES_HEX[cfg.paletaZonas] || PALETAS_COLORES_HEX.tactica;
            const zoneAlpha = clamp(cfg.opacidadZonas, 0.06, 0.5, 0.18);
            const cellW = w / cols;
            const cellH = h / rows;

            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    let hex;
                    if (cfg.paletaZonas === 'alterna') {
                        hex = palette[(r + c) % 2];
                    } else if (cfg.paletaZonas === 'carriles') {
                        hex = palette[c % palette.length];
                    } else if (cfg.paletaZonas === 'bandas') {
                        hex = palette[r % palette.length];
                    } else {
                        // Tactica: shift by row so adjacent cells vertically also differ
                        hex = palette[(r * 2 + c) % palette.length];
                    }
                    elements.push(new fabric.Rect({
                        left: l0 + c * cellW,
                        top: t0 + r * cellH,
                        width: cellW,
                        height: cellH,
                        fill: hexToRgba(hex, zoneAlpha),
                        strokeWidth: 0
                    }));
                }
            }
        }

        // Solid outer border
        elements.push(rectTransp(l0, t0, w, h));

        // Inner division lines (support solid, dashed, or dotted style)
        for (let c = 1; c < cols; c++) {
            const x = l0 + (w * c) / cols;
            elements.push(line(x, t0, x, t0 + h, innerDash));
        }
        for (let r = 1; r < rows; r++) {
            const y = t0 + (h * r) / rows;
            elements.push(line(l0, y, l0 + w, y, innerDash));
        }
        if (cfg.mostrarLineaMedia && cols % 2 === 1) {
            elements.push(line(l0 + w / 2, t0, l0 + w / 2, t0 + h, innerDash));
        }
        if (cfg.mostrarCirculo) {
            const cr = Math.min(w, h) * 0.14;
            elements.push(circleTransp(l0 + w / 2, t0 + h / 2, cr));
            elements.push(dot(l0 + w / 2, t0 + h / 2));
        }
    }

    if (elements.length === 0) {
        targetCanvas.renderAll();
        return null;
    }

    const group = new fabric.Group(elements, {
        selectable: false,
        evented: false,
        excludeFromExport: true,
        isFieldLine: true
    });
    targetCanvas.add(group);
    targetCanvas.sendToBack(group);
    targetCanvas.renderAll();
    return group;
}
