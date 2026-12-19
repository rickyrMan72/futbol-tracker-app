// component for handling tactical board (pizarra) logic
import { confirmarAccion, mostrarNotificacion } from '../ui.js';
import { todosLosJugadores, equipoIdActivo } from '../mod-jugadores.js';
let canvas = null;
let fieldLinesGroup = null;
export let currentStep = 1;

let undoStack = [];
let isStateLocked = false;

export function getMaxSteps() {
    let max = 1;
    if (!canvas) return max;
    canvas.getObjects().forEach(o => {
        if (!o.isFieldLine && o.keyframes) {
            for (let s in o.keyframes) {
                if (parseInt(s) > max) max = parseInt(s);
            }
        }
    });
    return max;
}

export function updateStepUI() {
    let maxSteps = getMaxSteps();
    let displayMax = Math.max(maxSteps, currentStep);
    
    document.getElementById('step-display').innerText = `${currentStep}/${displayMax}`;
    const prevBtn = document.getElementById('step-prev');
    if (prevBtn) prevBtn.disabled = currentStep <= 1;

    const nextBtn = document.getElementById('step-next');
    if (nextBtn) {
        if (currentStep < displayMax) {
            nextBtn.innerHTML = '<i class="fa-solid fa-chevron-right text-[10px]"></i>';
            nextBtn.title = "Paso siguiente";
        } else {
            nextBtn.innerHTML = '<i class="fa-solid fa-plus text-[10px]"></i>';
            nextBtn.title = "Añadir nuevo paso";
        }
    }

    const delBtn = document.getElementById('step-delete');
    if (delBtn) {
        if (currentStep === displayMax && displayMax > 1) {
            delBtn.classList.remove('hidden');
        } else {
            delBtn.classList.add('hidden');
        }
    }
}

export function saveState() {
    if (isStateLocked || !canvas) return;
    
    canvas.getObjects().forEach(o => {
        if (!o.id) o.id = Math.random().toString(36).substr(2, 9);
    });
    
    const state = JSON.stringify(canvas.toJSON([
        'id', 'isPlayer', 'isBall', 'isCone', 'isPortero', 'isPica', 'isMiniPorteria', 'isPorteria', 'isZonaRect', 'rectTrama', 'strokeUniform', 'playerDorsal', 'playerNombre', 'playerColor', 'playerScale', 'keyframes', 'isFieldLine', 
        'hasControls', 'hasBorders', 'lockScalingX', 'lockScalingY', 'lockRotation'
    ]));
    
    if (undoStack.length > 0 && undoStack[undoStack.length - 1] === state) return;

    undoStack.push(state);
    if(undoStack.length > 30) undoStack.shift();
}

export function clearUndoStack() {
    undoStack = [];
}

export function undo() {
    if (undoStack.length <= 1 || isStateLocked || !canvas) return;
    
    isStateLocked = true;
    undoStack.pop(); 
    const prevState = undoStack[undoStack.length - 1]; 
    
    const activeObjects = canvas.getActiveObjects();
    if(activeObjects.length) {
        canvas.discardActiveObject();
    }
    
    canvas.loadFromJSON(prevState, () => {
        fieldLinesGroup = null;
        let type = document.getElementById('pizarra-fondo') ? document.getElementById('pizarra-fondo').value : 'completo';
        drawField(type);
        canvas.renderAll();
        isStateLocked = false;
    });
}


export const canvasDims = {
    'completo': { w: 600, h: 400 },
    'completo-f7': { w: 800, h: 600 },
    'medio': { w: 500, h: 450 },
    'area': { w: 600, h: 320 },
    'cuadrado': { w: 400, h: 400 },
    'cuadricula2': { w: 400, h: 400 },
    'cuadricula3': { w: 450, h: 450 }
};

export function getCanvas() {
    return canvas;
}

export function drawFieldOnCanvas(targetCanvas, type) {
    if (!targetCanvas) return null;
    targetCanvas.getObjects().forEach(o => {
        if (o.isFieldLine || (o.type === 'group' && o.getObjects().length >= 5 && !o.isPlayer && !o.isBall && !o.isCone && !o.isPica && !o.isMiniPorteria && !o.isPorteria && !o.isZonaRect)) {
            targetCanvas.remove(o);
        }
    });

    const elements = [];
    const strokeColor = 'rgba(255,255,255,0.6)';
    const sw = 2; // strokeWidth
    const greenFill = '#10b981'; 
    
    const rectTransp = (l, t, w, h) => new fabric.Rect({ left: l, top: t, width: w, height: h, fill: 'transparent', stroke: strokeColor, strokeWidth: sw });
    const rectFill = (l, t, w, h) => new fabric.Rect({ left: l, top: t, width: w, height: h, fill: greenFill, stroke: strokeColor, strokeWidth: sw });
    const line = (x1, y1, x2, y2) => new fabric.Line([x1, y1, x2, y2], { stroke: strokeColor, strokeWidth: sw });
    const circleTransp = (l, t, r) => new fabric.Circle({ left: l, top: t, radius: r, fill: 'transparent', stroke: strokeColor, strokeWidth: sw, originX: 'center', originY: 'center' });
    const arc = (l, t, r, startA, endA) => new fabric.Circle({ left: l, top: t, radius: r, fill: 'transparent', stroke: strokeColor, strokeWidth: sw, originX: 'center', originY: 'center', startAngle: startA, endAngle: endA });
    const dot = (l, t) => new fabric.Circle({ left: l, top: t, radius: 2.5, fill: strokeColor, originX: 'center', originY: 'center' });

    if (type === 'completo') {
        const w = 560, h = 360, l0 = 20, t0 = 20;
        elements.push(rectTransp(l0, t0, w, h));
        elements.push(line(l0+w/2, t0, l0+w/2, t0+h));
        elements.push(circleTransp(l0+w/2, t0+h/2, 60));
        elements.push(dot(l0+w/2, t0+h/2));

        // Corner arcs
        elements.push(arc(l0, t0, 10, 0, Math.PI/2));
        elements.push(arc(l0+w, t0, 10, Math.PI/2, Math.PI));
        elements.push(arc(l0, t0+h, 10, Math.PI*1.5, Math.PI*2));
        elements.push(arc(l0+w, t0+h, 10, Math.PI, Math.PI*1.5));

        // Left side
        elements.push(circleTransp(l0+65, t0+h/2, 50));  // D arc
        elements.push(rectFill(l0, t0+(h/2)-90, 85, 180)); // Penalty box
        elements.push(rectTransp(l0, t0+(h/2)-35, 30, 70)); // Goal area
        elements.push(dot(l0+65, t0+h/2)); // Penalty mark
        elements.push(rectTransp(l0-15, t0+(h/2)-25, 15, 50)); // Goal

        // Right side
        elements.push(circleTransp(l0+w-65, t0+h/2, 50));
        elements.push(rectFill(l0+w-85, t0+(h/2)-90, 85, 180)); 
        elements.push(rectTransp(l0+w-30, t0+(h/2)-35, 30, 70)); 
        elements.push(dot(l0+w-65, t0+h/2)); 
        elements.push(rectTransp(l0+w, t0+(h/2)-25, 15, 50));
        
    } else if (type === 'completo-f7') {
        const svgPathString = "M101.23 125.73L101.23 474.3Z M101.23 474.3L698.78 474.3 M698.78 474.3L698.78 125.73Z M698.78 125.73L101.23 125.73 M400.01 125.73L400.01 474.3Z M220.74 125.73L220.74 474.3Z M579.27 125.73L579.27 474.3Z M459.76 300.01L459.56 304.88 L458.97 309.72 L457.98 314.5 L456.61 319.17 L454.86 323.72 L452.74 328.11 L450.28 332.32 L447.48 336.31 L444.36 340.06 L440.95 343.54 L437.26 346.73 L433.33 349.61 L429.18 352.16 L424.83 354.37 L420.32 356.21 L415.67 357.68 L410.92 358.76 L406.09 359.46 L401.23 359.76 L396.35 359.66 L391.5 359.16 L386.71 358.27 L382.01 356.99 L377.42 355.34 L372.99 353.31 L368.73 350.93 L364.69 348.21 L360.88 345.17 L357.33 341.83 L354.06 338.22 L351.1 334.34 L348.46 330.24 L346.17 325.94 L344.24 321.47 L342.67 316.85 L341.49 312.12 L340.7 307.31 L340.3 302.45 L340.3 297.58Z M340.3 297.58L340.7 292.72 L341.49 287.91 L342.67 283.18 L344.24 278.56 L346.17 274.09 L348.46 269.78 L351.1 265.68 L354.06 261.81 L357.33 258.19 L360.88 254.85 L364.69 251.81 L368.73 249.1 L372.99 246.72 L377.42 244.69 L382.01 243.03 L386.71 241.76 L391.5 240.87 L396.35 240.37 L401.23 240.27 L406.09 240.57 L410.92 241.26 L415.67 242.35 L420.32 243.82 L424.83 245.66 L429.18 247.86 L433.33 250.41 L437.26 253.3 L440.95 256.49 L444.36 259.97 L447.48 263.72 L450.28 267.71 L452.74 271.91 L454.86 276.3 L456.61 280.85 L457.98 285.53 L458.97 290.3 L459.56 295.14 L459.76 300.01 M190.87 179.51L190.87 420.52Z M131.11 239.26L131.11 360.76Z M101.73 269.64L101.59 269.99 L101.23 270.14 L100.88 269.99 L100.74 269.64 L100.88 269.29 L101.23 269.14 L101.59 269.29 L101.73 269.64 M101.73 330.39L101.59 330.74 L101.23 330.89 L100.88 330.74 L100.74 330.39 L100.88 330.04 L101.23 329.89 L101.59 330.04 L101.73 330.39 M101.23 239.26L131.11 239.26 M101.23 360.76L131.11 360.76 M101.23 179.51L190.87 179.51 M101.23 420.52L190.87 420.52 M698.78 239.26L668.9 239.26 M668.9 239.26L668.9 360.76Z M698.78 360.76L668.9 360.76 M698.78 420.52L609.15 420.52 M609.15 179.51L609.15 420.52Z M698.78 179.51L609.15 179.51 M699.28 269.64L699.13 269.99 L698.78 270.14 L698.43 269.99 L698.28 269.64 L698.43 269.29 L698.78 269.14 L699.13 269.29 L699.28 269.64 M699.28 330.39L699.13 330.74 L698.78 330.89 L698.43 330.74 L698.28 330.39 L698.43 330.04 L698.78 329.89 L699.13 330.04 L699.28 330.39 M220.74 125.73 L220.74 474.3 M579.27 125.73 L579.27 474.3";
        const f7Path = new fabric.Path(svgPathString, {
            fill: 'transparent',
            stroke: strokeColor,
            strokeWidth: sw,
            originX: 'center', originY: 'center',
            left: 400, top: 300
        });
        
        // Also add the arcs since string combining A commands might be tricky
        elements.push(f7Path);
        elements.push(arc(190.87, 299.8, 59.75, Math.PI/2, Math.PI*1.5));
        elements.push(arc(609.15, 299.8, 59.75, Math.PI*1.5, Math.PI/2));
        elements.push(arc(101.23, 131.7, 5.975, Math.PI, Math.PI*1.5));
        elements.push(arc(101.23, 468.3, 5.975, Math.PI/2, Math.PI));
        elements.push(arc(698.78, 131.7, 5.975, Math.PI*1.5, Math.PI*2));
        elements.push(arc(698.78, 468.3, 5.975, 0, Math.PI/2));
        
    } else if (type === 'medio') {
        const w = 460, h = 330, l0 = 20, t0 = 20;
        // Outline field
        elements.push(rectTransp(l0, t0, w, h));
        // Center circle (full circle visible)
        elements.push(circleTransp(l0+w/2, t0+h, 70)); 
        elements.push(dot(l0+w/2, t0+h));
        
        // Corners arcs at the top
        elements.push(arc(l0, t0, 10, 0, Math.PI/2));
        elements.push(arc(l0+w, t0, 10, Math.PI/2, Math.PI));

        // Top Area
        elements.push(circleTransp(l0+w/2, t0+80, 60)); // D arc
        elements.push(rectFill(l0+(w/2)-110, t0, 220, 100)); // Penalty box
        elements.push(rectTransp(l0+(w/2)-110, t0, 220, 100)); // Penalty box boundary
        elements.push(rectTransp(l0+(w/2)-45, t0, 90, 40)); // Goal area
        elements.push(dot(l0+w/2, t0+80)); // Penalty mark
        
        // Goal
        elements.push(rectTransp(l0+(w/2)-30, t0-15, 60, 15));
        
    } else if (type === 'area') {
        const w = 560, h = 260, l0 = 20, t0 = 20;
        // Outline field - only sides and top
        elements.push(line(l0, t0, l0+w, t0)); // top sideline
        elements.push(line(l0, t0, l0, t0+h)); // left sideline
        elements.push(line(l0+w, t0, l0+w, t0+h)); // right sideline
        
        // Area bounds
        const pw = 300, ph = 120, gw = 100, gh = 40;
        elements.push(circleTransp(l0+w/2, t0+90, 70)); // D arc
        elements.push(rectFill(l0+(w/2)-(pw/2), t0, pw, ph)); // Penalty box backgr
        elements.push(rectTransp(l0+(w/2)-(pw/2), t0, pw, ph)); // Penalty box lines
        elements.push(rectTransp(l0+(w/2)-(gw/2), t0, gw, gh)); // Goal area
        elements.push(dot(l0+w/2, t0+90)); // Penalty mark
        
        // Goal
        elements.push(rectTransp(l0+(w/2)-35, t0-15, 70, 15));
        
    } else if (type === 'cuadrado') {
        const w = 360, h = 360, l0 = 20, t0 = 20;
        elements.push(rectTransp(l0, t0, w, h));
    } else if (type === 'cuadricula2') {
        const w = 360, h = 360, l0 = 20, t0 = 20;
        elements.push(rectTransp(l0, t0, w, h));
        elements.push(line(l0+w/2, t0, l0+w/2, t0+h));
        elements.push(line(l0, t0+h/2, l0+w, t0+h/2));
    } else if (type === 'cuadricula3') {
        const w = 405, h = 405, l0 = 20, t0 = 20;
        elements.push(rectTransp(l0, t0, w, h));
        elements.push(line(l0+w/3, t0, l0+w/3, t0+h));
        elements.push(line(l0+w*2/3, t0, l0+w*2/3, t0+h));
        elements.push(line(l0, t0+h/3, l0+w, t0+h/3));
        elements.push(line(l0, t0+h*2/3, l0+w, t0+h*2/3));
    }

    const group = new fabric.Group(elements, {
        selectable: false, evented: false, excludeFromExport: true,
        isFieldLine: true
    });
    targetCanvas.add(group);
    targetCanvas.sendToBack(group);
    return group;
}

export function drawField(type) {
    if (!canvas) return;
    if (fieldLinesGroup) canvas.remove(fieldLinesGroup);
    fieldLinesGroup = drawFieldOnCanvas(canvas, type);
}

export function getPosForStep(obj, step) {
    if (!obj.keyframes) return { x: obj.left, y: obj.top };
    if (obj.keyframes[step]) return obj.keyframes[step];

    let bestBefore = -1;
    let posBefore = null;
    for (let s in obj.keyframes) {
        let sNum = parseInt(s);
        if (sNum <= step && sNum > bestBefore) {
            bestBefore = sNum;
            posBefore = obj.keyframes[s];
        }
    }
    if (posBefore) return posBefore;

    let bestAfter = Infinity;
    let posAfter = null;
    for (let s in obj.keyframes) {
        let sNum = parseInt(s);
        if (sNum > step && sNum < bestAfter) {
            bestAfter = sNum;
            posAfter = obj.keyframes[s];
        }
    }
    if (posAfter) return posAfter;
    return { x: obj.left, y: obj.top };
}

export function resizeCanvas() {
    if (!canvas) return;
    const type = document.getElementById('pizarra-fondo').value || 'completo';
    const dims = canvasDims[type];
    
    const wrapper = document.getElementById('pizarra-container-wrapper');
    if(!wrapper) return;
    
    // We want it to fit inside the wrapper both horizontally and vertically
    const isFullscreen = !!document.fullscreenElement;
    const availableWidth = wrapper.clientWidth; 
    const availableHeight = isFullscreen ? wrapper.clientHeight : (wrapper.clientHeight > 0 ? wrapper.clientHeight : window.innerHeight * 0.5);

    let scaleW = availableWidth / dims.w;
    let scaleH = availableHeight / dims.h;
    
    let scale = Math.min(scaleW, scaleH);
    if (!isFullscreen && scale > 1) scale = 1; // Don't scale up past 100% when not fullscreen
    if (scale <= 0) scale = 0.5; // fallback
    
    canvas.setDimensions({
        width: dims.w * scale,
        height: dims.h * scale
    });
    canvas.setZoom(scale);
    
    const container = document.getElementById('pizarra-container');
    container.style.width = (dims.w * scale) + 'px';
    container.style.height = (dims.h * scale) + 'px';
    
    canvas.renderAll();
}

// Ensure resize triggers zoom
window.addEventListener('resize', resizeCanvas);

export function initCanvas() {
    const type = document.getElementById('pizarra-fondo').value || 'completo';

    currentStep = 1;
    updateStepUI();
    document.dispatchEvent(new CustomEvent('pizarra-reset-tools'));

    if (canvas) {
        canvas.clear();
        canvas.skipTargetFind = false;
        canvas.defaultCursor = 'default';
        drawField(type);
        resizeCanvas();
        undoStack = [];
        saveState();
        return;
    }
    
    canvas = new fabric.Canvas('pizarra-canvas', {
        backgroundColor: '#10b981',
        selection: false, // Deshabilita la selección drag box para no interferir con las flechas
        fireRightClick: true, // Habilitar click derecho
        stopContextMenu: true // Evitar menu contextual de navegador
    });

    const canvasElement = document.getElementById('pizarra-canvas');
    if (canvasElement && canvasElement.parentElement) {
        canvasElement.parentElement.addEventListener('contextmenu', e => e.preventDefault());
    }

    drawField(type);
    resizeCanvas();
    
    setupCanvasEvents();
    undoStack = [];
    saveState();
}

function setupCanvasEvents() {
    document.getElementById('pizarra-fondo').addEventListener('change', (e) => {
        const ntype = e.target.value;
        drawField(ntype);
        resizeCanvas();
    });

    const PLAYER_SIZE_PRESETS = [
        { key: 'S', scale: 0.75 },
        { key: 'M', scale: 1 },
        { key: 'L', scale: 1.25 },
        { key: 'XL', scale: 1.55 }
    ];

    const normalizePlayerScale = (raw) => {
        const n = Number(raw);
        if (!Number.isFinite(n) || n <= 0) return 1;
        return Math.max(0.5, Math.min(2.5, Number(n.toFixed(2))));
    };

    const getPlayerSizeLabel = (scale) => {
        const val = normalizePlayerScale(scale);
        let best = PLAYER_SIZE_PRESETS[1];
        let minDiff = Infinity;
        PLAYER_SIZE_PRESETS.forEach(p => {
            const diff = Math.abs(p.scale - val);
            if (diff < minDiff) {
                minDiff = diff;
                best = p;
            }
        });
        return best.key;
    };

    const createPlayerGroup = ({ color, isPortero = false, dorsal = '', nombre = '', left, top, angle = 0, scale = 1 }) => {
        const cleanColor = color || '#dc2626';
        const cleanDorsal = String(dorsal ?? '').trim().slice(0, 4);
        const cleanNombre = String(nombre ?? '').trim().slice(0, 22);
        const cleanScale = normalizePlayerScale(scale);
        const isLightBg = ['#f8fafc', '#ffffff', '#eab308', '#facc15'].includes(cleanColor.toLowerCase());
        const innerFill = isLightBg ? '#0f172a' : '#ffffff';

        const circle = new fabric.Circle({
            left: 0,
            top: 0,
            radius: 12,
            fill: cleanColor,
            stroke: '#ffffff',
            strokeWidth: 2,
            originX: 'center',
            originY: 'center',
            shadow: new fabric.Shadow({ color: 'rgba(0,0,0,0.3)', blur: 4, offsetY: 2 })
        });

        let innerText;
        if (cleanDorsal) {
            const dorsalFontSize = cleanDorsal.length >= 3 ? 9.5 : (cleanDorsal.length === 2 ? 11 : 12.5);
            innerText = new fabric.Text(cleanDorsal, {
                left: 0,
                top: 0.5,
                fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                fontWeight: 800,
                fontSize: dorsalFontSize,
                fill: innerFill,
                originX: 'center',
                originY: 'center'
            });
        } else {
            innerText = new fabric.Text(isPortero ? '\uf4c2' : '\uf007', {
                left: 0,
                top: 0,
                fontFamily: '"Font Awesome 6 Free", "Font Awesome 6 Brands"',
                fontWeight: 900,
                fontSize: 13,
                fill: isPortero && cleanColor.toLowerCase() !== '#f8fafc' ? '#ffffff' : innerFill,
                originX: 'center',
                originY: 'center'
            });
        }

        const items = [circle, innerText];
        if (cleanNombre) {
            const labelText = new fabric.Text(cleanNombre, {
                left: 0,
                top: 20,
                fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                fontWeight: 700,
                fontSize: 10,
                fill: '#ffffff',
                originX: 'center',
                originY: 'center'
            });
            const pillW = Math.max(24, Math.ceil((labelText.width || cleanNombre.length * 6) + 10));
            const labelBg = new fabric.Rect({
                left: 0,
                top: 20,
                width: pillW,
                height: 14,
                rx: 4,
                ry: 4,
                fill: 'rgba(15, 23, 42, 0.84)',
                stroke: 'rgba(255, 255, 255, 0.4)',
                strokeWidth: 0.8,
                originX: 'center',
                originY: 'center',
                shadow: new fabric.Shadow({ color: 'rgba(0,0,0,0.28)', blur: 3, offsetY: 1 })
            });
            items.push(labelBg, labelText);
        }

        return new fabric.Group(items, {
            left,
            top,
            angle,
            scaleX: cleanScale,
            scaleY: cleanScale,
            originX: 'center',
            originY: 'center',
            hasControls: false,
            hasBorders: true,
            lockScalingX: true,
            lockScalingY: true,
            lockRotation: true,
            transparentCorners: false,
            isPlayer: true,
            isPortero: Boolean(isPortero),
            playerDorsal: cleanDorsal,
            playerNombre: cleanNombre,
            playerColor: cleanColor,
            playerScale: cleanScale
        });
    };

    const applyScaleToPlayer = (target, nextScaleRaw) => {
        if (!target || !target.isPlayer) return;
        const oldScaleY = Number(target.scaleY) || Number(target.playerScale) || 1;
        const nextScale = normalizePlayerScale(nextScaleRaw);
        const circleObj = target.getObjects ? target.getObjects()[0] : null;
        const localOffsetY = Number(circleObj?.top) || 0;
        const localDeltaY = localOffsetY * (oldScaleY - nextScale);
        const angleRad = ((target.angle || 0) * Math.PI) / 180;
        const dx = -localDeltaY * Math.sin(angleRad);
        const dy = localDeltaY * Math.cos(angleRad);

        target.set({
            left: (target.left || 0) + dx,
            top: (target.top || 0) + dy,
            scaleX: nextScale,
            scaleY: nextScale,
            playerScale: nextScale
        });

        if (target.keyframes) {
            for (const s in target.keyframes) {
                const kf = target.keyframes[s];
                if (kf) {
                    target.keyframes[s] = { x: kf.x + dx, y: kf.y + dy };
                }
            }
        }
        target.setCoords();
    };

    const updatePlayerGroup = (target, { color, dorsal, nombre, scale }) => {
        if (!canvas || !target || !target.isPlayer) return null;
        const oldCircle = target.getObjects ? target.getObjects()[0] : null;
        const oldScaleY = Number(target.scaleY) || Number(target.playerScale) || 1;
        const nextColor = color || target.playerColor || oldCircle?.fill || getColor();
        const nextScale = normalizePlayerScale(scale !== undefined ? scale : (target.playerScale ?? target.scaleX ?? 1));
        const newGroup = createPlayerGroup({
            color: nextColor,
            isPortero: Boolean(target.isPortero),
            dorsal,
            nombre,
            left: target.left,
            top: target.top,
            angle: target.angle || 0,
            scale: nextScale
        });

        const newCircle = newGroup.getObjects()[0];
        const oldOffsetY = (Number(oldCircle?.top) || 0) * oldScaleY;
        const newOffsetY = (Number(newCircle?.top) || 0) * nextScale;
        const localDeltaY = oldOffsetY - newOffsetY;
        const angleRad = ((target.angle || 0) * Math.PI) / 180;
        const dx = -localDeltaY * Math.sin(angleRad);
        const dy = localDeltaY * Math.cos(angleRad);

        newGroup.set({
            left: target.left + dx,
            top: target.top + dy
        });
        newGroup.id = target.id || Math.random().toString(36).substr(2, 9);

        const nextKeyframes = {};
        if (target.keyframes) {
            for (const s in target.keyframes) {
                const kf = target.keyframes[s];
                if (kf) nextKeyframes[s] = { x: kf.x + dx, y: kf.y + dy };
            }
        }
        if (!nextKeyframes[currentStep]) {
            nextKeyframes[currentStep] = { x: newGroup.left, y: newGroup.top };
        }
        newGroup.keyframes = nextKeyframes;

        const objs = canvas.getObjects();
        const idx = objs.indexOf(target);
        canvas.remove(target);
        if (idx >= 0) {
            canvas.insertAt(newGroup, idx, false);
        } else {
            canvas.add(newGroup);
        }
        newGroup.setCoords();
        canvas.setActiveObject(newGroup);
        canvas.renderAll();
        saveState();
        return newGroup;
    };

    const addEntity = (color, type, isBall = false, extra = {}) => {
        const zoom = canvas.getZoom() || 1;
        const centerX = canvas.getWidth() / (2 * zoom);
        const centerY = canvas.getHeight() / (2 * zoom);
        let group;
        if (isBall) {
            const text = new fabric.Text('⚽', { fontSize: 20, originX: 'center', originY: 'center' });
            group = new fabric.Group([text], {
                left: centerX, top: centerY, originX: 'center', originY: 'center', hasControls: false, transparentCorners: false,
                isBall: true
            });
        } else if (type === 'cono') {
            const path = new fabric.Path('M 0 20 L 10 0 L 20 20 Z', { fill: color, stroke: '#ea580c', strokeWidth: 1, originX: 'center', originY: 'center', shadow: new fabric.Shadow({color: 'rgba(0,0,0,0.3)', blur: 4, offsetY: 2}) });
            group = new fabric.Group([path], {
                left: centerX, top: centerY, originX: 'center', originY: 'center', hasControls: false, transparentCorners: false,
                isCone: true
            });
        } else if (type === 'pica') {
            const base = new fabric.Circle({
                left: 0, top: 10, radius: 5, fill: '#1e293b', stroke: '#0f172a', strokeWidth: 1,
                originX: 'center', originY: 'center',
                shadow: new fabric.Shadow({ color: 'rgba(0,0,0,0.35)', blur: 4, offsetY: 2 })
            });
            const pole = new fabric.Rect({
                left: 0, top: -2, width: 4.5, height: 24, rx: 2, ry: 2,
                fill: '#facc15', stroke: '#ca8a04', strokeWidth: 1,
                originX: 'center', originY: 'center',
                shadow: new fabric.Shadow({ color: 'rgba(0,0,0,0.28)', blur: 3, offsetY: 1 })
            });
            const band = new fabric.Rect({
                left: 0, top: -8, width: 4.5, height: 4.5,
                fill: '#ffffff', stroke: '#ca8a04', strokeWidth: 0.5,
                originX: 'center', originY: 'center'
            });
            group = new fabric.Group([base, pole, band], {
                left: centerX, top: centerY, originX: 'center', originY: 'center', hasControls: false, transparentCorners: false,
                isPica: true
            });
        } else if (type === 'miniporteria') {
            const netBg = new fabric.Rect({
                left: 0, top: 0, width: 32, height: 13,
                fill: 'rgba(255, 255, 255, 0.24)', stroke: 'rgba(255, 255, 255, 0.5)', strokeWidth: 1,
                originX: 'center', originY: 'center'
            });
            const netMesh = new fabric.Path(
                'M -10 -6 L -10 6 M -3 -6 L -3 6 M 3 -6 L 3 6 M 10 -6 L 10 6 M -16 0 L 16 0',
                {
                    fill: 'transparent', stroke: 'rgba(255, 255, 255, 0.55)', strokeWidth: 0.9,
                    originX: 'center', originY: 'center'
                }
            );
            const frame = new fabric.Path('M -16 6.5 L -16 -6.5 L 16 -6.5 L 16 6.5', {
                fill: 'transparent', stroke: '#ffffff', strokeWidth: 3.2,
                strokeLineCap: 'round', strokeLineJoin: 'round',
                originX: 'center', originY: 'center',
                shadow: new fabric.Shadow({ color: 'rgba(15,23,42,0.45)', blur: 4, offsetY: 2 })
            });
            group = new fabric.Group([netBg, netMesh, frame], {
                left: centerX, top: centerY, originX: 'center', originY: 'center', hasControls: false, transparentCorners: false,
                isMiniPorteria: true
            });
        } else if (type === 'porteria') {
            const netBg = new fabric.Rect({
                left: 0, top: 0, width: 60, height: 18,
                fill: 'rgba(255, 255, 255, 0.22)', stroke: 'rgba(255, 255, 255, 0.5)', strokeWidth: 1,
                originX: 'center', originY: 'center'
            });
            const netMesh = new fabric.Path(
                'M -22 -9 L -22 9 M -14 -9 L -14 9 M -6 -9 L -6 9 M 2 -9 L 2 9 M 10 -9 L 10 9 M 18 -9 L 18 9 M -30 -3 L 30 -3 M -30 3 L 30 3',
                {
                    fill: 'transparent', stroke: 'rgba(255, 255, 255, 0.52)', strokeWidth: 0.9,
                    originX: 'center', originY: 'center'
                }
            );
            const frame = new fabric.Path('M -30 9 L -30 -9 L 30 -9 L 30 9', {
                fill: 'transparent', stroke: '#ffffff', strokeWidth: 3.6,
                strokeLineCap: 'round', strokeLineJoin: 'round',
                originX: 'center', originY: 'center',
                shadow: new fabric.Shadow({ color: 'rgba(15,23,42,0.5)', blur: 5, offsetY: 2 })
            });
            group = new fabric.Group([netBg, netMesh, frame], {
                left: centerX, top: centerY, originX: 'center', originY: 'center', hasControls: false, transparentCorners: false,
                isPorteria: true
            });
        } else {
            group = createPlayerGroup({
                color,
                isPortero: type === 'portero',
                dorsal: extra.dorsal || '',
                nombre: extra.nombre || '',
                left: centerX,
                top: centerY,
                scale: extra.scale !== undefined ? extra.scale : playerDefaultScale
            });
        }
        
        group.keyframes = {};
        group.keyframes[currentStep] = { x: group.left, y: group.top };
        
        canvas.add(group); canvas.setActiveObject(group);
        saveState();
    };

    const colorInput = document.getElementById('tool-color');
    const colorPicker = document.getElementById('tool-color-picker');
    const colorBtn = document.getElementById('tool-color-btn');
    const colorSwatch = document.getElementById('tool-color-swatch');
    const colorMenu = document.getElementById('tool-color-menu');
    const toolPlayerBtn = document.getElementById('tool-player');
    const toolPorteroBtn = document.getElementById('tool-portero');
    
    const updateIconColors = () => {
        const color = colorInput ? colorInput.value : '#dc2626';
        if (colorSwatch) colorSwatch.style.backgroundColor = color;
        if (toolPlayerBtn) toolPlayerBtn.style.color = color;
        if (toolPorteroBtn) toolPorteroBtn.style.color = color;
    };
    
    const getColor = () => (colorInput ? colorInput.value : '#dc2626');
    if (colorInput) {
        colorInput.addEventListener('change', updateIconColors);
    }
    if (colorBtn && colorMenu) {
        colorBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            closePlayerMenu();
            const willOpen = colorMenu.classList.contains('hidden');
            colorMenu.classList.toggle('hidden', !willOpen);
            colorBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        });
        colorMenu.querySelectorAll('.tool-color-opt').forEach(optBtn => {
            optBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const chosen = optBtn.getAttribute('data-color');
                if (chosen && colorInput) {
                    colorInput.value = chosen;
                    updateIconColors();
                }
                colorMenu.classList.add('hidden');
                colorBtn.setAttribute('aria-expanded', 'false');
            });
        });
        document.addEventListener('click', (e) => {
            if (colorPicker && !colorPicker.contains(e.target)) {
                colorMenu.classList.add('hidden');
                colorBtn.setAttribute('aria-expanded', 'false');
            }
        });
    }
    // Set initial color
    updateIconColors();

    toolPlayerBtn.addEventListener('click', () => {
        closePlayerMenu();
        addEntity(getColor(), 'jugador');
    });
    toolPorteroBtn.addEventListener('click', () => {
        closePlayerMenu();
        addEntity(getColor(), 'portero');
    });

    // --- Desplegable de Ficha de Jugador (Dorsal, Nombre debajo, Plantilla y Edición) ---
    const playerPicker = document.getElementById('tool-player-picker');
    const playerOptsBtn = document.getElementById('tool-player-opts-btn');
    const playerMenu = document.getElementById('tool-player-menu');
    const playerMenuTitle = document.getElementById('tool-player-menu-title');
    const playerMenuClose = document.getElementById('tool-player-menu-close');
    const playerSquadSelect = document.getElementById('tool-player-squad-select');
    const playerDorsalInput = document.getElementById('tool-player-dorsal');
    const playerNombreInput = document.getElementById('tool-player-nombre');
    const playerActionsAdd = document.getElementById('tool-player-actions-add');
    const playerActionsEdit = document.getElementById('tool-player-actions-edit');
    const btnAddCustomPlayer = document.getElementById('tool-player-add-custom');
    const btnAddCustomPortero = document.getElementById('tool-portero-add-custom');
    const btnClearPlayerFields = document.getElementById('tool-player-clear-fields');
    const btnApplyPlayerEdit = document.getElementById('tool-player-apply-edit');
    const btnApplySizeAll = document.getElementById('tool-player-apply-size-all');
    const btnEditPlayerToolbar = document.getElementById('tool-edit-player');

    let editingPlayerTarget = null;
    let playerFormColor = getColor();
    let playerDefaultScale = 1;
    let playerFormScale = 1;
    let lastOpenedPlayerMenuAt = 0;

    const updatePlayerFormColorUI = (col) => {
        playerFormColor = col || '#dc2626';
        document.querySelectorAll('.tool-player-color-opt').forEach(btn => {
            const isSelected = (btn.getAttribute('data-player-color') || '').toLowerCase() === playerFormColor.toLowerCase();
            btn.classList.toggle('ring-2', isSelected);
            btn.classList.toggle('ring-emerald-500', isSelected);
            btn.classList.toggle('ring-offset-1', isSelected);
        });
    };

    const updatePlayerFormSizeUI = (scaleVal) => {
        playerFormScale = normalizePlayerScale(scaleVal);
        const activeKey = getPlayerSizeLabel(playerFormScale);
        document.querySelectorAll('.tool-player-size-opt').forEach(btn => {
            const btnScale = normalizePlayerScale(btn.getAttribute('data-player-size'));
            const isSelected = getPlayerSizeLabel(btnScale) === activeKey;
            btn.classList.toggle('border-emerald-500', isSelected);
            btn.classList.toggle('bg-emerald-50', isSelected);
            btn.classList.toggle('text-emerald-700', isSelected);
            btn.classList.toggle('border-slate-200', !isSelected);
            btn.classList.toggle('bg-slate-50', !isSelected);
            btn.classList.toggle('text-slate-700', !isSelected);
        });
    };

    const populatePlayerSquadSelect = (dorsalActual = '', nombreActual = '') => {
        if (!playerSquadSelect) return;
        playerSquadSelect.innerHTML = '';
        const defaultOpt = document.createElement('option');
        defaultOpt.value = '';
        defaultOpt.textContent = '-- Jugador personalizado --';
        playerSquadSelect.appendChild(defaultOpt);

        const lista = (todosLosJugadores || [])
            .filter(j => !equipoIdActivo || !j.equipoId || j.equipoId === equipoIdActivo)
            .slice()
            .sort((a, b) => {
                const dA = Number.isFinite(parseInt(a.dorsal, 10)) ? parseInt(a.dorsal, 10) : 999;
                const dB = Number.isFinite(parseInt(b.dorsal, 10)) ? parseInt(b.dorsal, 10) : 999;
                if (dA !== dB) return dA - dB;
                return String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');
            });

        let matchedId = '';
        lista.forEach(j => {
            const opt = document.createElement('option');
            opt.value = j.id;
            const dStr = j.dorsal !== undefined && j.dorsal !== null && String(j.dorsal).trim() !== '' ? `#${String(j.dorsal).trim()} · ` : '';
            const posStr = j.posicion ? ` (${j.posicion})` : '';
            opt.textContent = `${dStr}${j.nombre || 'Jugador'}${posStr}`;
            opt.dataset.dorsal = j.dorsal !== undefined && j.dorsal !== null ? String(j.dorsal).trim() : '';
            opt.dataset.nombre = String(j.nombre || '').trim();
            playerSquadSelect.appendChild(opt);

            if (!matchedId && (dorsalActual || nombreActual)) {
                if (opt.dataset.dorsal === String(dorsalActual || '').trim() &&
                    opt.dataset.nombre.toLowerCase() === String(nombreActual || '').trim().toLowerCase()) {
                    matchedId = j.id;
                }
            }
        });
        playerSquadSelect.value = matchedId;
    };

    function closePlayerMenu() {
        if (playerMenu) playerMenu.classList.add('hidden');
        if (playerOptsBtn) playerOptsBtn.setAttribute('aria-expanded', 'false');
        editingPlayerTarget = null;
    }

    const openPlayerMenu = ({ target = null } = {}) => {
        if (!playerMenu) return;
        lastOpenedPlayerMenuAt = Date.now();

        if (colorMenu) colorMenu.classList.add('hidden');
        if (colorBtn) colorBtn.setAttribute('aria-expanded', 'false');
        if (materialMenu) materialMenu.classList.add('hidden');
        if (materialOptsBtn) materialOptsBtn.setAttribute('aria-expanded', 'false');
        if (rectMenu) rectMenu.classList.add('hidden');
        if (rectOptsBtn) rectOptsBtn.setAttribute('aria-expanded', 'false');
        setRectDrawMode(false);

        editingPlayerTarget = target;
        const dorsalInit = target ? (target.playerDorsal || '') : '';
        const nombreInit = target ? (target.playerNombre || '') : '';
        const circleObj = target && target.getObjects ? target.getObjects()[0] : null;
        const colorInit = target ? (target.playerColor || circleObj?.fill || getColor()) : getColor();
        const scaleInit = target
            ? normalizePlayerScale(target.playerScale ?? target.scaleX ?? 1)
            : playerDefaultScale;

        populatePlayerSquadSelect(dorsalInit, nombreInit);
        if (playerDorsalInput) playerDorsalInput.value = dorsalInit;
        if (playerNombreInput) playerNombreInput.value = nombreInit;
        updatePlayerFormColorUI(colorInit);
        updatePlayerFormSizeUI(scaleInit);

        if (target) {
            if (playerMenuTitle) playerMenuTitle.textContent = target.isPortero ? 'Editar Portero' : 'Editar Jugador';
            if (playerActionsAdd) playerActionsAdd.classList.add('hidden');
            if (playerActionsEdit) playerActionsEdit.classList.remove('hidden');
        } else {
            if (playerMenuTitle) playerMenuTitle.textContent = 'Ficha con dorsal y nombre';
            if (playerActionsAdd) playerActionsAdd.classList.remove('hidden');
            if (playerActionsEdit) playerActionsEdit.classList.add('hidden');
        }

        playerMenu.classList.remove('hidden');
        if (playerOptsBtn) playerOptsBtn.setAttribute('aria-expanded', target ? 'false' : 'true');
        setTimeout(() => {
            if (playerDorsalInput) {
                playerDorsalInput.focus();
                playerDorsalInput.select();
            }
        }, 15);
    };

    const updateEditPlayerToolbarBtn = () => {
        if (!btnEditPlayerToolbar || !canvas) return;
        const active = canvas.getActiveObject();
        const show = Boolean(active && active.isPlayer);
        btnEditPlayerToolbar.classList.toggle('hidden', !show);
    };

    if (playerOptsBtn && playerMenu) {
        playerOptsBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = !playerMenu.classList.contains('hidden');
            if (isOpen && !editingPlayerTarget) {
                closePlayerMenu();
            } else {
                openPlayerMenu({ target: null });
            }
        });
        playerMenu.addEventListener('click', (e) => e.stopPropagation());
        document.addEventListener('click', (e) => {
            if (Date.now() - lastOpenedPlayerMenuAt < 350) return;
            if (playerPicker && !playerPicker.contains(e.target) && (!btnEditPlayerToolbar || !btnEditPlayerToolbar.contains(e.target))) {
                closePlayerMenu();
            }
        });
    }

    if (playerMenuClose) {
        playerMenuClose.addEventListener('click', (e) => {
            e.stopPropagation();
            closePlayerMenu();
        });
    }

    if (btnEditPlayerToolbar) {
        btnEditPlayerToolbar.addEventListener('click', (e) => {
            e.stopPropagation();
            const active = canvas ? canvas.getActiveObject() : null;
            if (active && active.isPlayer) {
                openPlayerMenu({ target: active });
            }
        });
    }

    if (playerSquadSelect) {
        playerSquadSelect.addEventListener('change', () => {
            const selOpt = playerSquadSelect.options[playerSquadSelect.selectedIndex];
            if (!selOpt || !selOpt.value) return;
            if (playerDorsalInput) playerDorsalInput.value = (selOpt.dataset.dorsal || '').slice(0, 4);
            if (playerNombreInput) playerNombreInput.value = (selOpt.dataset.nombre || '').slice(0, 22);
        });
    }

    document.querySelectorAll('.tool-player-color-opt').forEach(btn => {
        btn.addEventListener('click', () => {
            const chosen = btn.getAttribute('data-player-color') || '#dc2626';
            updatePlayerFormColorUI(chosen);
            if (!editingPlayerTarget && colorInput) {
                colorInput.value = chosen;
                updateIconColors();
            }
        });
    });

    document.querySelectorAll('.tool-player-size-opt').forEach(btn => {
        btn.addEventListener('click', () => {
            const chosenScale = normalizePlayerScale(btn.getAttribute('data-player-size'));
            updatePlayerFormSizeUI(chosenScale);
            if (!editingPlayerTarget) {
                playerDefaultScale = chosenScale;
            }
        });
    });

    if (btnApplySizeAll) {
        btnApplySizeAll.addEventListener('click', () => {
            playerDefaultScale = playerFormScale;
            const label = getPlayerSizeLabel(playerFormScale);
            if (!canvas) {
                mostrarNotificacion(`Tamaño predeterminado: ${label}`);
                return;
            }
            const players = canvas.getObjects().filter(o => o.isPlayer);
            if (players.length === 0) {
                mostrarNotificacion(`Tamaño predeterminado: ${label} (sin fichas en la pizarra)`);
                return;
            }
            players.forEach(p => applyScaleToPlayer(p, playerFormScale));
            canvas.renderAll();
            saveState();
            mostrarNotificacion(`Tamaño ${label} aplicado a ${players.length} ${players.length === 1 ? 'ficha' : 'fichas'}`);
        });
    }

    const submitAddCustomPlayer = (roleType) => {
        const dorsal = playerDorsalInput ? playerDorsalInput.value : '';
        const nombre = playerNombreInput ? playerNombreInput.value : '';
        addEntity(playerFormColor || getColor(), roleType, false, { dorsal, nombre, scale: playerFormScale });
        closePlayerMenu();
    };

    const submitEditCustomPlayer = () => {
        if (!editingPlayerTarget) return;
        const dorsal = playerDorsalInput ? playerDorsalInput.value : '';
        const nombre = playerNombreInput ? playerNombreInput.value : '';
        updatePlayerGroup(editingPlayerTarget, {
            color: playerFormColor,
            dorsal,
            nombre,
            scale: playerFormScale
        });
        closePlayerMenu();
    };

    if (btnAddCustomPlayer) {
        btnAddCustomPlayer.addEventListener('click', () => submitAddCustomPlayer('jugador'));
    }
    if (btnAddCustomPortero) {
        btnAddCustomPortero.addEventListener('click', () => submitAddCustomPlayer('portero'));
    }
    if (btnApplyPlayerEdit) {
        btnApplyPlayerEdit.addEventListener('click', submitEditCustomPlayer);
    }
    if (btnClearPlayerFields) {
        btnClearPlayerFields.addEventListener('click', () => {
            if (playerSquadSelect) playerSquadSelect.value = '';
            if (playerDorsalInput) playerDorsalInput.value = '';
            if (playerNombreInput) playerNombreInput.value = '';
            if (editingPlayerTarget) {
                submitEditCustomPlayer();
            }
        });
    }

    [playerDorsalInput, playerNombreInput].forEach(inp => {
        if (!inp) return;
        inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                if (editingPlayerTarget) submitEditCustomPlayer();
                else submitAddCustomPlayer('jugador');
            } else if (e.key === 'Escape') {
                e.preventDefault();
                closePlayerMenu();
            }
        });
    });

    // --- Selector unificado de Material (Balón, Cono, Pica, Mini Portería, Portería Grande) ---
    const materialItems = {
        balon: {
            title: 'Añadir Balón',
            iconHTML: '⚽',
            btnClasses: 'text-slate-800 bg-white hover:bg-slate-100',
            add: () => addEntity(null, null, true)
        },
        cono: {
            title: 'Añadir Cono',
            iconHTML: '<i class="fa-solid fa-triangle-exclamation text-orange-600"></i>',
            btnClasses: 'text-orange-600 bg-orange-50 hover:bg-orange-100',
            add: () => addEntity('#f97316', 'cono')
        },
        pica: {
            title: 'Añadir Pica (doble clic para girar)',
            iconHTML: '<svg class="w-4 h-4 text-amber-600" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="10.5" y="2.5" width="3" height="16.5" rx="1.5" fill="currentColor" stroke="#92400e" stroke-width="1"/><rect x="10.5" y="4.5" width="3" height="3" fill="#ffffff"/><ellipse cx="12" cy="19.8" rx="4.5" ry="2" fill="#1e293b"/></svg>',
            btnClasses: 'text-amber-600 bg-amber-50 hover:bg-amber-100',
            add: () => addEntity('#facc15', 'pica')
        },
        miniporteria: {
            title: 'Añadir Mini Portería (doble clic para girar)',
            iconHTML: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="6" y="9" width="12" height="7" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1" stroke-dasharray="2 1.5"/><path d="M6 17V9H18V17" stroke="#1e293b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
            btnClasses: 'text-slate-700 bg-white hover:bg-slate-100',
            add: () => addEntity('#ffffff', 'miniporteria')
        },
        porteria: {
            title: 'Añadir Portería Grande (doble clic para girar)',
            iconHTML: '<svg class="w-4 h-4" viewBox="0 0 28 24" fill="none" aria-hidden="true"><rect x="2.5" y="5.5" width="23" height="12" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1"/><path d="M8 5.5V17.5M14 5.5V17.5M20 5.5V17.5M2.5 11.5H25.5" stroke="#cbd5e1" stroke-width="1"/><path d="M2.5 18.5V5.5H25.5V18.5" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
            btnClasses: 'text-slate-700 bg-white hover:bg-slate-100',
            add: () => addEntity('#ffffff', 'porteria')
        }
    };
    let activeMaterialType = 'balon';

    const materialPicker = document.getElementById('tool-material-picker');
    const materialBtn = document.getElementById('tool-material');
    const materialIcon = document.getElementById('tool-material-icon');
    const materialOptsBtn = document.getElementById('tool-material-opts-btn');
    const materialMenu = document.getElementById('tool-material-menu');

    const updateMaterialUI = () => {
        const cfg = materialItems[activeMaterialType] || materialItems.balon;
        if (materialIcon) materialIcon.innerHTML = cfg.iconHTML;
        if (materialBtn) {
            materialBtn.title = cfg.title;
            materialBtn.className = `p-1.5 md:p-2 border border-r-0 rounded-l-md flex items-center justify-center transition-colors min-w-[30px] md:min-w-[34px] ${cfg.btnClasses}`;
        }
        if (materialMenu) {
            materialMenu.querySelectorAll('.tool-material-opt').forEach(opt => {
                const isSelected = opt.getAttribute('data-material') === activeMaterialType;
                opt.classList.toggle('bg-emerald-50', isSelected);
                opt.classList.toggle('border-emerald-200', isSelected);
                opt.classList.toggle('text-emerald-700', isSelected);
                opt.classList.toggle('border-transparent', !isSelected);
            });
        }
    };

    if (materialBtn) {
        materialBtn.addEventListener('click', () => {
            if (materialMenu) materialMenu.classList.add('hidden');
            if (materialOptsBtn) materialOptsBtn.setAttribute('aria-expanded', 'false');
            const cfg = materialItems[activeMaterialType] || materialItems.balon;
            cfg.add();
        });
    }

    if (materialOptsBtn && materialMenu) {
        materialOptsBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            closePlayerMenu();
            const willOpen = materialMenu.classList.contains('hidden');
            materialMenu.classList.toggle('hidden', !willOpen);
            materialOptsBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        });
        materialMenu.addEventListener('click', (e) => e.stopPropagation());
        materialMenu.querySelectorAll('.tool-material-opt').forEach(optBtn => {
            optBtn.addEventListener('click', () => {
                const mat = optBtn.getAttribute('data-material');
                if (mat && materialItems[mat]) {
                    activeMaterialType = mat;
                    updateMaterialUI();
                    materialItems[mat].add();
                }
                materialMenu.classList.add('hidden');
                materialOptsBtn.setAttribute('aria-expanded', 'false');
            });
        });
        document.addEventListener('click', (e) => {
            if (materialPicker && !materialPicker.contains(e.target)) {
                materialMenu.classList.add('hidden');
                materialOptsBtn.setAttribute('aria-expanded', 'false');
            }
        });
    }
    updateMaterialUI();

    // --- Herramienta Rectángulo (trama, color, grosor) ---
    const rectConfig = {
        trama: 'lisa',
        color: '#facc15',
        grosor: 2
    };
    let isDrawingRectMode = false;
    let activeDrawRect = null;
    let drawRectOrigin = null;

    const getDashArrayForTrama = (trama, grosor = 2) => {
        const s = grosor >= 6 ? 1.35 : (grosor >= 4 ? 1.15 : 1);
        switch (trama) {
            case 'cortas':
                return [Math.round(5 * s), Math.round(5 * s)];
            case 'largas':
                return [Math.round(14 * s), Math.round(6 * s)];
            case 'punto-raya':
                return [Math.round(14 * s), Math.round(5 * s), Math.round(3 * s), Math.round(5 * s)];
            case 'puntos':
                return [Math.max(2, Math.round(2.5 * s)), Math.round(5 * s)];
            case 'lisa':
            default:
                return null;
        }
    };

    const crearRectanguloZona = ({ left, top, width, height }) => {
        const rect = new fabric.Rect({
            left,
            top,
            width,
            height,
            originX: 'center',
            originY: 'center',
            fill: 'transparent',
            stroke: rectConfig.color,
            strokeWidth: rectConfig.grosor,
            strokeDashArray: getDashArrayForTrama(rectConfig.trama, rectConfig.grosor),
            strokeUniform: true,
            isZonaRect: true,
            rectTrama: rectConfig.trama,
            hasControls: true,
            hasBorders: true,
            lockScalingX: false,
            lockScalingY: false,
            lockRotation: false,
            cornerColor: '#ffffff',
            cornerStrokeColor: '#0f172a',
            borderColor: 'rgba(255,255,255,0.9)',
            cornerSize: 8,
            transparentCorners: false
        });
        return rect;
    };

    const rectBtn = document.getElementById('tool-rect');
    const rectOptsBtn = document.getElementById('tool-rect-opts-btn');
    const rectPicker = document.getElementById('tool-rect-picker');
    const rectMenu = document.getElementById('tool-rect-menu');
    const rectIcon = document.getElementById('tool-rect-icon');

    const updateRectUI = () => {
        if (rectIcon) {
            const svgRect = rectIcon.querySelector('rect');
            if (svgRect) {
                svgRect.setAttribute('stroke', rectConfig.color === '#ffffff' ? '#475569' : rectConfig.color);
                svgRect.setAttribute('stroke-width', rectConfig.grosor >= 6 ? '3.4' : (rectConfig.grosor >= 4 ? '2.8' : '2'));
                const dashMap = {
                    'lisa': '',
                    'cortas': '3 2',
                    'largas': '6 2.5',
                    'punto-raya': '5 2 1.5 2',
                    'puntos': '1.5 2.5'
                };
                const dash = dashMap[rectConfig.trama] || '';
                if (dash) svgRect.setAttribute('stroke-dasharray', dash);
                else svgRect.removeAttribute('stroke-dasharray');
            }
        }
        document.querySelectorAll('.tool-rect-trama').forEach(btn => {
            const active = btn.getAttribute('data-trama') === rectConfig.trama;
            btn.classList.toggle('bg-emerald-50', active);
            btn.classList.toggle('border-emerald-500', active);
            btn.classList.toggle('text-emerald-700', active);
            btn.classList.toggle('border-slate-200', !active);
            btn.classList.toggle('text-slate-700', !active);
        });
        document.querySelectorAll('.tool-rect-color').forEach(btn => {
            const active = (btn.getAttribute('data-rect-color') || '').toLowerCase() === (rectConfig.color || '').toLowerCase();
            btn.classList.toggle('ring-2', active);
            btn.classList.toggle('ring-emerald-500', active);
            btn.classList.toggle('ring-offset-1', active);
        });
        document.querySelectorAll('.tool-rect-grosor').forEach(btn => {
            const active = parseInt(btn.getAttribute('data-grosor'), 10) === rectConfig.grosor;
            btn.classList.toggle('bg-emerald-50', active);
            btn.classList.toggle('border-emerald-500', active);
            btn.classList.toggle('text-emerald-700', active);
            btn.classList.toggle('border-slate-200', !active);
            btn.classList.toggle('text-slate-700', !active);
        });
    };

    const applyRectStyleToSelected = () => {
        if (!canvas) return;
        const activeObj = canvas.getActiveObject();
        if (activeObj && activeObj.isZonaRect) {
            activeObj.set({
                stroke: rectConfig.color,
                strokeWidth: rectConfig.grosor,
                strokeDashArray: getDashArrayForTrama(rectConfig.trama, rectConfig.grosor),
                rectTrama: rectConfig.trama,
                strokeUniform: true
            });
            activeObj.setCoords();
            canvas.renderAll();
            saveState();
        }
    };

    const setRectDrawMode = (active) => {
        isDrawingRectMode = Boolean(active);
        if (!isDrawingRectMode) {
            activeDrawRect = null;
            drawRectOrigin = null;
        }
        if (canvas) {
            canvas.skipTargetFind = isDrawingRectMode;
            canvas.defaultCursor = isDrawingRectMode ? 'crosshair' : 'default';
            if (isDrawingRectMode) {
                canvas.discardActiveObject();
                canvas.requestRenderAll();
            }
        }
        if (rectBtn) {
            rectBtn.classList.toggle('bg-emerald-100', isDrawingRectMode);
            rectBtn.classList.toggle('border-emerald-500', isDrawingRectMode);
            rectBtn.classList.toggle('ring-1', isDrawingRectMode);
            rectBtn.classList.toggle('ring-emerald-500', isDrawingRectMode);
            rectBtn.classList.toggle('bg-white', !isDrawingRectMode);
        }
    };

    document.addEventListener('pizarra-reset-tools', () => {
        setRectDrawMode(false);
        closePlayerMenu();
        if (btnEditPlayerToolbar) btnEditPlayerToolbar.classList.add('hidden');
        if (rectMenu) rectMenu.classList.add('hidden');
        if (rectOptsBtn) rectOptsBtn.setAttribute('aria-expanded', 'false');
        if (materialMenu) materialMenu.classList.add('hidden');
        if (materialOptsBtn) materialOptsBtn.setAttribute('aria-expanded', 'false');
    });

    if (rectBtn) {
        rectBtn.addEventListener('click', () => {
            closePlayerMenu();
            if (rectMenu) rectMenu.classList.add('hidden');
            if (rectOptsBtn) rectOptsBtn.setAttribute('aria-expanded', 'false');
            setRectDrawMode(!isDrawingRectMode);
        });
    }

    if (rectOptsBtn && rectMenu) {
        rectOptsBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            closePlayerMenu();
            const willOpen = rectMenu.classList.contains('hidden');
            rectMenu.classList.toggle('hidden', !willOpen);
            rectOptsBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        });
        rectMenu.addEventListener('click', (e) => e.stopPropagation());
        document.addEventListener('click', (e) => {
            if (rectPicker && !rectPicker.contains(e.target)) {
                rectMenu.classList.add('hidden');
                rectOptsBtn.setAttribute('aria-expanded', 'false');
            }
        });
    }

    document.querySelectorAll('.tool-rect-trama').forEach(btn => {
        btn.addEventListener('click', () => {
            rectConfig.trama = btn.getAttribute('data-trama') || 'lisa';
            updateRectUI();
            applyRectStyleToSelected();
        });
    });

    document.querySelectorAll('.tool-rect-color').forEach(btn => {
        btn.addEventListener('click', () => {
            rectConfig.color = btn.getAttribute('data-rect-color') || '#facc15';
            updateRectUI();
            applyRectStyleToSelected();
        });
    });

    document.querySelectorAll('.tool-rect-grosor').forEach(btn => {
        btn.addEventListener('click', () => {
            rectConfig.grosor = parseInt(btn.getAttribute('data-grosor'), 10) || 2;
            updateRectUI();
            applyRectStyleToSelected();
        });
    });

    document.getElementById('tool-rect-draw-now')?.addEventListener('click', () => {
        if (rectMenu) rectMenu.classList.add('hidden');
        if (rectOptsBtn) rectOptsBtn.setAttribute('aria-expanded', 'false');
        setRectDrawMode(true);
    });

    document.getElementById('tool-rect-insert')?.addEventListener('click', () => {
        if (!canvas) return;
        const zoom = canvas.getZoom() || 1;
        const centerX = canvas.getWidth() / (2 * zoom);
        const centerY = canvas.getHeight() / (2 * zoom);
        const rect = crearRectanguloZona({ left: centerX, top: centerY, width: 140, height: 90 });
        rect.keyframes = {};
        rect.keyframes[currentStep] = { x: rect.left, y: rect.top };
        canvas.add(rect);
        canvas.sendToBack(rect);
        if (fieldLinesGroup) canvas.sendToBack(fieldLinesGroup);
        canvas.setActiveObject(rect);
        canvas.renderAll();
        saveState();
        if (rectMenu) rectMenu.classList.add('hidden');
        if (rectOptsBtn) rectOptsBtn.setAttribute('aria-expanded', 'false');
        setRectDrawMode(false);
    });

    updateRectUI();

    document.getElementById('tool-limpiar').addEventListener('click', async () => {
        if(await confirmarAccion('¿Limpiar toda la pizarra?')) {
            closePlayerMenu();
            canvas.clear();
            const type = document.getElementById('pizarra-fondo').value;
            drawField(type);
            resizeCanvas();
            currentStep = 1;
            updateStepUI();
            updateEditPlayerToolbarBtn();
            saveState();
        }
    });

    document.getElementById('tool-undo').addEventListener('click', () => {
        closePlayerMenu();
        undo();
        if (btnEditPlayerToolbar) btnEditPlayerToolbar.classList.add('hidden');
    });

    document.getElementById('tool-borrar').addEventListener('click', () => {
        const activeObject = canvas.getActiveObject();
        if (activeObject && !activeObject.isFieldLine) {
            closePlayerMenu();
            canvas.remove(activeObject);
            updateEditPlayerToolbarBtn();
            saveState();
        }
    });

    const btnFullscreen = document.getElementById('tool-fullscreen');
    const wrapper = document.getElementById('pizarra-container-wrapper');
    if (btnFullscreen && wrapper) {
        btnFullscreen.addEventListener('click', () => {
            if (!document.fullscreenElement) {
                wrapper.requestFullscreen().catch(err => {
                    console.error(`Error pant. completa: ${err.message}`);
                });
            } else {
                document.exitFullscreen();
            }
        });

        const btnPlayFullscreen = document.getElementById('tool-play-fullscreen');

        document.addEventListener('fullscreenchange', () => {
             if (!document.fullscreenElement) {
                 btnFullscreen.innerHTML = '<i class="fa-solid fa-expand"></i>';
                 wrapper.classList.remove('h-screen');
                 if(btnPlayFullscreen) {
                     btnPlayFullscreen.classList.add('hidden');
                     btnPlayFullscreen.classList.remove('flex');
                 }
             } else {
                 btnFullscreen.innerHTML = '<i class="fa-solid fa-compress"></i>';
                 wrapper.classList.add('h-screen');
                 if(btnPlayFullscreen) {
                     btnPlayFullscreen.classList.remove('hidden');
                     btnPlayFullscreen.classList.add('flex');
                 }
             }
             setTimeout(resizeCanvas, 100);
        });
    }
    


    function applyStep(step) {
        let objs = canvas.getObjects();
        let changed = false;
        objs.forEach(o => {
            if (!o.isFieldLine && o.keyframes) {
                let pos = getPosForStep(o, step);
                if (o.left !== pos.x || o.top !== pos.y) {
                    o.set({ left: pos.x, top: pos.y });
                    o.setCoords();
                    changed = true;
                }
            }
        });
        if (changed) canvas.renderAll();
    }



    document.getElementById('step-delete').addEventListener('click', async () => {
        let maxSteps = getMaxSteps();
        let displayMax = Math.max(maxSteps, currentStep);
        if (displayMax > 1 && currentStep === displayMax) {
            if (await confirmarAccion('¿Seguro que quieres borrar este último paso?')) {
                canvas.getObjects().forEach(o => {
                    if (!o.isFieldLine && o.keyframes && o.keyframes[currentStep]) {
                        delete o.keyframes[currentStep];
                    }
                });
                currentStep--;
                applyStep(currentStep); // Volver al paso anterior visualmente
                saveState();
                updateStepUI();
            }
        }
    });

    document.getElementById('step-prev').addEventListener('click', () => { 
        if(currentStep > 1) { 
            currentStep--; 
            updateStepUI();
            applyStep(currentStep);
        } 
    });
    document.getElementById('step-next').addEventListener('click', () => { 
        currentStep++; 
        updateStepUI();
        applyStep(currentStep);
    });

    const disableControls = (e) => {
        if (!e.target || e.target.isFieldLine) return;
        if (e.target.isZonaRect) {
            e.target.set({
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
            rectConfig.trama = e.target.rectTrama || 'lisa';
            rectConfig.color = e.target.stroke || '#facc15';
            rectConfig.grosor = parseInt(e.target.strokeWidth, 10) || 2;
            updateRectUI();
            return;
        }
        e.target.set('hasControls', false);
        e.target.set('hasBorders', true);
        e.target.set('lockScalingX', true);
        e.target.set('lockScalingY', true);
        e.target.set('lockRotation', true);
        e.target.setControlsVisibility({
            bl: false, br: false, tl: false, tr: false, mt: false, mb: false, ml: false, mr: false, mtr: false
        });
    };

    canvas.on('selection:created', (e) => {
        disableControls(e);
        updateEditPlayerToolbarBtn();
    });
    canvas.on('selection:updated', (e) => {
        disableControls(e);
        updateEditPlayerToolbarBtn();
    });
    canvas.on('selection:cleared', () => {
        updateEditPlayerToolbarBtn();
    });

    let lastClickTime = 0;
    let lastClickedTarget = null;
    canvas.on('mouse:down', (e) => {
        if (isDrawingRectMode && !(e.e && e.e.button === 2)) {
            const ptr = canvas.getPointer(e.e);
            drawRectOrigin = { x: ptr.x, y: ptr.y };
            activeDrawRect = crearRectanguloZona({
                left: ptr.x,
                top: ptr.y,
                width: 1,
                height: 1
            });
            canvas.add(activeDrawRect);
            canvas.requestRenderAll();
            return;
        }

        let now = new Date().getTime();
        // Check for double click manually or right click
        if (e.target && (e.target.isPortero || e.target.isMiniPorteria || e.target.isPorteria || e.target.isPica)) {
            let isDblClick = (now - lastClickTime < 300) && (lastClickedTarget === e.target);
            // Right click (button 2) OR Double click
            if ((e.e && e.e.button === 2) || isDblClick) {
                let currentAngle = e.target.angle || 0;
                const stepAngle = e.target.isPortero ? 90 : 45;
                e.target.set('angle', (currentAngle + stepAngle) % 360);
                canvas.renderAll();
                saveState();
                // Reset to avoid tripple clicks causing multiple rotations
                lastClickTime = 0;
                lastClickedTarget = null;
                return;
            }
        }
        if (e.target && e.target.isPlayer && !e.target.isPortero && !(e.e && e.e.button === 2)) {
            let isDblClick = (now - lastClickTime < 320) && (lastClickedTarget === e.target);
            if (isDblClick) {
                lastClickTime = 0;
                lastClickedTarget = null;
                openPlayerMenu({ target: e.target });
                return;
            }
        }
        lastClickTime = now;
        lastClickedTarget = e.target;
    });

    canvas.on('mouse:move', (e) => {
        if (!isDrawingRectMode || !activeDrawRect || !drawRectOrigin) return;
        const ptr = canvas.getPointer(e.e);
        const w = Math.abs(ptr.x - drawRectOrigin.x);
        const h = Math.abs(ptr.y - drawRectOrigin.y);
        activeDrawRect.set({
            left: (drawRectOrigin.x + ptr.x) / 2,
            top: (drawRectOrigin.y + ptr.y) / 2,
            width: Math.max(1, w),
            height: Math.max(1, h)
        });
        activeDrawRect.setCoords();
        canvas.requestRenderAll();
    });

    canvas.on('mouse:up', () => {
        if (!isDrawingRectMode || !activeDrawRect || !drawRectOrigin) return;
        const rect = activeDrawRect;
        if (rect.width < 12 && rect.height < 12) {
            rect.set({
                left: drawRectOrigin.x,
                top: drawRectOrigin.y,
                width: 120,
                height: 80
            });
            rect.setCoords();
        }
        rect.keyframes = {};
        rect.keyframes[currentStep] = { x: rect.left, y: rect.top };

        canvas.sendToBack(rect);
        if (fieldLinesGroup) canvas.sendToBack(fieldLinesGroup);

        activeDrawRect = null;
        drawRectOrigin = null;
        setRectDrawMode(false);
        canvas.setActiveObject(rect);
        canvas.renderAll();
        saveState();
    });

    canvas.on('object:modified', (e) => {
        if (e.target && !e.target.isFieldLine) {
            if (e.target.isZonaRect) {
                const newW = Math.max(10, Math.round((e.target.width || 10) * (e.target.scaleX || 1)));
                const newH = Math.max(10, Math.round((e.target.height || 10) * (e.target.scaleY || 1)));
                e.target.set({
                    width: newW,
                    height: newH,
                    scaleX: 1,
                    scaleY: 1,
                    strokeUniform: true
                });
                e.target.setCoords();
                canvas.renderAll();
            }
            if (!e.target.keyframes) e.target.keyframes = {};
            e.target.keyframes[currentStep] = { x: e.target.left, y: e.target.top };
        }
        saveState();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (playerMenu && !playerMenu.classList.contains('hidden')) {
                closePlayerMenu();
                return;
            }
            if (isDrawingRectMode) {
                setRectDrawMode(false);
                return;
            }
        }
        if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'SELECT') {
            if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
                e.preventDefault();
                undo();
            }
        }
    });

    async function playAnimation(btnId) {
        const btn = document.getElementById(btnId);
        if(!btn) return;
        const icon = btn.querySelector('i');
        if (icon && icon.classList.contains('fa-spinner')) return; 
        
        const otherBtnId = btnId === 'tool-play' ? 'tool-play-fullscreen' : 'tool-play';
        const otherBtn = document.getElementById(otherBtnId);
        const otherIcon = otherBtn ? otherBtn.querySelector('i') : null;

        if (icon) icon.className = 'fa-solid fa-spinner fa-spin mr-1';
        if (otherIcon) otherIcon.className = 'fa-solid fa-spinner fa-spin mr-1';
        
        const objs = canvas.getObjects().filter(o => !o.isFieldLine && o.keyframes);
        let maxSteps = 1;
        objs.forEach(o => {
            for (let s in o.keyframes) {
                if (parseInt(s) > maxSteps) maxSteps = parseInt(s);
            }
            // Save starting pos to restore
            o.animStart = { left: o.left, top: o.top }; 
            let pos1 = getPosForStep(o, 1);
            o.set({ left: pos1.x, top: pos1.y });
            o.setCoords();
        });
        canvas.renderAll();

        const animDuration = 1000;

        for (let targetStep = 2; targetStep <= maxSteps; targetStep++) {
            const promises = [];
            objs.forEach(obj => {
                let currentX = obj.left;
                let currentY = obj.top;
                let targetPos = getPosForStep(obj, targetStep);
                
                if (currentX !== targetPos.x || currentY !== targetPos.y) {
                    promises.push(new Promise(resolve => {
                        fabric.util.animate({
                            startValue: 0, endValue: 1, duration: animDuration,
                            onChange: function (val) {
                                obj.set({
                                    left: currentX + (targetPos.x - currentX) * val,
                                    top: currentY + (targetPos.y - currentY) * val
                                });
                                obj.setCoords();
                                canvas.renderAll();
                            },
                            onComplete: function() {
                                resolve();
                            }
                        });
                    }));
                }
            });
            
            if (promises.length > 0) {
                await Promise.all(promises);
            } else {
                // Wait briefly if nothing shifted to see the paused frame
                await new Promise(r => setTimeout(r, animDuration / 2));
            }
        } 

        setTimeout(() => {
            objs.forEach(o => {
                if (o.animStart) {
                    o.set({left: o.animStart.left, top: o.animStart.top});
                    o.setCoords();
                }
            });
            canvas.renderAll();
            applyStep(currentStep); // Return visual state to currentStep in editor
            
            if (icon) icon.className = 'fa-solid fa-play mr-1';
            if (otherIcon) otherIcon.className = 'fa-solid fa-play mr-1';
        }, 1500);
    }

    document.getElementById('tool-play').addEventListener('click', () => playAnimation('tool-play'));
    const pfBtn = document.getElementById('tool-play-fullscreen');
    if(pfBtn) pfBtn.addEventListener('click', () => playAnimation('tool-play-fullscreen'));
}
