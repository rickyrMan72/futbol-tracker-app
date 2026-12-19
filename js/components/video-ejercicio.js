import { mostrarNotificacion } from '../ui.js';
import { drawFieldOnCanvas, getFieldDims, getFieldBackgroundColor, getPosForStep } from './pizarra.js';

const VIDEO_W = 960;
const VIDEO_H = 720;
const PITCH_AREA_H = 540; // 75% superior para la pizarra animada
const INFO_AREA_H = 180;  // 25% inferior para los datos del ejercicio
const FPS = 24;
const VIDEO_BITRATE = 520_000; // ~520 kbps -> vídeos ligeros (~450-850 KB)
const COVER_DURATION_MS = 5500; // 5.5s de portada inicial para leer con calma
const COVER_FADE_MS = 350;

function escapeHtml(text) {
    return String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function seleccionarMimeSoportado() {
    if (typeof window.MediaRecorder !== 'function') return '';
    const candidatos = [
        'video/mp4;codecs=avc1.42E01E',
        'video/mp4;codecs=h264',
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm'
    ];
    for (const mime of candidatos) {
        try {
            if (MediaRecorder.isTypeSupported(mime)) return mime;
        } catch (_) {
            // Ignorar comprobaciones no soportadas
        }
    }
    return '';
}

function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function sanitizarNombreArchivo(nombre) {
    const limpio = String(nombre || 'ejercicio')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return limpio || 'ejercicio';
}

function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
    const str = String(text || '').trim();
    if (!str) return '';
    if (ctx.measureText(str).width <= maxWidth) return str;
    let out = str;
    while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) {
        out = out.slice(0, -1);
    }
    return out.trimEnd() + '…';
}

function wrapAllTextLines(ctx, text, maxWidth) {
    const raw = String(text || '').trim();
    if (!raw) return ['Sin descripción adicional.'];

    const paragraphs = raw.split(/\r?\n/);
    const lines = [];

    for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
        const para = paragraphs[pIdx].trim();
        if (!para) {
            if (lines.length > 0) lines.push('');
            continue;
        }
        const words = para.split(/\s+/);
        let current = '';

        for (let wIdx = 0; wIdx < words.length; wIdx++) {
            let word = words[wIdx];
            if (ctx.measureText(word).width > maxWidth) {
                word = truncateText(ctx, word, maxWidth);
            }
            const candidate = current ? `${current} ${word}` : word;
            if (ctx.measureText(candidate).width <= maxWidth) {
                current = candidate;
            } else {
                if (current) lines.push(current);
                current = word;
            }
        }
        if (current) lines.push(current);
    }

    return lines.length > 0 ? lines : ['Sin descripción adicional.'];
}

function wrapTextLinesMax(ctx, text, maxWidth, maxLines) {
    const allLines = wrapAllTextLines(ctx, text, maxWidth);
    if (allLines.length <= maxLines) return allLines;
    const sliced = allLines.slice(0, maxLines);
    sliced[maxLines - 1] = truncateText(ctx, sliced[maxLines - 1].replace(/…$/, '') + '…', maxWidth);
    return sliced;
}

function computeScrollLayout(ctx, ejercicio) {
    const padL = 26;
    const padR = 26;
    const contentW = VIDEO_W - padL - padR;
    const hasMaterial = Boolean(ejercicio.material && String(ejercicio.material).trim());
    const descTop = hasMaterial ? (PITCH_AREA_H + 89) : (PITCH_AREA_H + 69);
    const descBottom = VIDEO_H - 12;
    const viewportH = Math.max(38, descBottom - descTop);
    const lineH = 20;

    ctx.font = '400 14px system-ui, -apple-system, sans-serif';
    const hasScrollTrack = true;
    const textW = contentW - (hasScrollTrack ? 14 : 0);
    const lines = wrapAllTextLines(ctx, ejercicio.descripcion, textW);
    const totalH = lines.length * lineH;
    const maxScroll = Math.max(0, totalH - viewportH);

    return {
        padL,
        padR,
        contentW,
        textW,
        hasMaterial,
        descTop,
        descBottom,
        viewportH,
        lineH,
        lines,
        totalH,
        maxScroll
    };
}

function buildTimeline(maxSteps, maxScroll, lineH) {
    // Calcular duración base de la fase táctica (75/25)
    let tacticalPhases = [];
    let baseTacticalMs = 0;

    if (maxSteps <= 1) {
        baseTacticalMs = 3500;
        tacticalPhases.push({ duration: baseTacticalMs, fromStep: 1, toStep: 1, activeStep: 1 });
    } else {
        tacticalPhases.push({ duration: 900, fromStep: 1, toStep: 1, activeStep: 1 });
        baseTacticalMs += 900;

        for (let s = 2; s <= maxSteps; s++) {
            tacticalPhases.push({ duration: 1050, fromStep: s - 1, toStep: s, activeStep: s });
            baseTacticalMs += 1050;

            const holdMs = s === maxSteps ? 1300 : 400;
            tacticalPhases.push({ duration: holdMs, fromStep: s, toStep: s, activeStep: s });
            baseTacticalMs += holdMs;
        }
    }

    // Si la descripción es larga, ampliar suavemente el tiempo para que el scroll sea cómodo de leer
    let targetTacticalMs = baseTacticalMs;
    if (maxScroll > 0) {
        const extraLines = Math.ceil(maxScroll / lineH);
        const minReadMs = Math.min(13500, 2600 + extraLines * 1150);
        targetTacticalMs = Math.max(baseTacticalMs, minReadMs);
    }

    const scale = targetTacticalMs / Math.max(1, baseTacticalMs);
    if (scale > 1.02) {
        tacticalPhases = tacticalPhases.map(p => ({
            ...p,
            duration: Math.round(p.duration * scale)
        }));
    }

    const phases = [];
    let cursor = COVER_DURATION_MS;
    for (const p of tacticalPhases) {
        phases.push({
            start: cursor,
            end: cursor + p.duration,
            fromStep: p.fromStep,
            toStep: p.toStep,
            activeStep: p.activeStep
        });
        cursor += p.duration;
    }

    return {
        coverDuration: COVER_DURATION_MS,
        tacticalStart: COVER_DURATION_MS,
        tacticalDuration: cursor - COVER_DURATION_MS,
        totalDuration: cursor,
        phases
    };
}

function sampleTimeline(timeline, elapsed) {
    const clamped = Math.max(0, Math.min(elapsed, timeline.totalDuration));

    if (clamped < timeline.coverDuration) {
        const coverProgress = clamped / Math.max(1, timeline.coverDuration);
        const fadeStart = timeline.coverDuration - COVER_FADE_MS;
        const transitionT = clamped > fadeStart
            ? (clamped - fadeStart) / Math.max(1, COVER_FADE_MS)
            : 0;

        return {
            inCover: true,
            coverProgress,
            transitionT: Math.max(0, Math.min(1, transitionT)),
            remainingSec: Math.max(1, Math.ceil((timeline.coverDuration - clamped) / 1000)),
            fromStep: 1,
            toStep: 1,
            activeStep: 1,
            t: 0,
            tacticalProgress: 0,
            globalProgress: clamped / Math.max(1, timeline.totalDuration)
        };
    }

    const tacticalElapsed = clamped - timeline.tacticalStart;
    const tacticalProgress = Math.max(0, Math.min(1, tacticalElapsed / Math.max(1, timeline.tacticalDuration)));

    for (const p of timeline.phases) {
        if (clamped <= p.end) {
            const span = Math.max(1, p.end - p.start);
            const rawT = (clamped - p.start) / span;
            return {
                inCover: false,
                coverProgress: 1,
                transitionT: 1,
                remainingSec: 0,
                fromStep: p.fromStep,
                toStep: p.toStep,
                activeStep: p.activeStep,
                t: p.fromStep === p.toStep ? 0 : easeInOutCubic(rawT),
                tacticalProgress,
                globalProgress: clamped / Math.max(1, timeline.totalDuration)
            };
        }
    }

    const last = timeline.phases[timeline.phases.length - 1];
    return {
        inCover: false,
        coverProgress: 1,
        transitionT: 1,
        remainingSec: 0,
        fromStep: last.toStep,
        toStep: last.toStep,
        activeStep: last.activeStep,
        t: 0,
        tacticalProgress: 1,
        globalProgress: 1
    };
}

function createProgressOverlay(titulo) {
    const overlay = document.createElement('div');
    overlay.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[80] flex items-center justify-center p-4 fade-in';
    overlay.innerHTML = `
        <div class="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-sm p-5">
            <div class="flex items-center gap-3 mb-3">
                <div class="w-10 h-10 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0">
                    <i class="fa-solid fa-film text-lg"></i>
                </div>
                <div class="min-w-0">
                    <h4 class="font-bold text-slate-800 text-sm leading-tight">Generando vídeo del ejercicio</h4>
                    <p class="text-xs text-slate-500 truncate">${escapeHtml(titulo || 'Ejercicio')}</p>
                </div>
            </div>
            <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200 mb-2">
                <div data-video-bar class="h-full bg-emerald-500 transition-all duration-100" style="width: 0%"></div>
            </div>
            <div class="flex items-center justify-between text-xs text-slate-600 mb-4">
                <span data-video-status>Preparando portada y pizarra...</span>
                <span data-video-pct class="font-bold text-emerald-700 tabular-nums">0%</span>
            </div>
            <div class="flex justify-end">
                <button type="button" data-video-cancel class="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors">
                    Cancelar
                </button>
            </div>
        </div>
    `;
    document.body.appendChild(overlay);

    const barEl = overlay.querySelector('[data-video-bar]');
    const pctEl = overlay.querySelector('[data-video-pct]');
    const statusEl = overlay.querySelector('[data-video-status]');
    const cancelBtn = overlay.querySelector('[data-video-cancel]');

    return {
        update(pct, statusText) {
            const p = Math.max(0, Math.min(100, Math.round(pct)));
            if (barEl) barEl.style.width = `${p}%`;
            if (pctEl) pctEl.textContent = `${p}%`;
            if (statusText && statusEl) statusEl.textContent = statusText;
        },
        onCancel(cb) {
            if (cancelBtn) cancelBtn.addEventListener('click', cb, { once: true });
        },
        remove() {
            overlay.remove();
        }
    };
}

function drawCoverFrame(ctx, ejercicio, equipoNombre, coverProgress, remainingSec) {
    // Fondo general limpio
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, VIDEO_W, VIDEO_H);

    // Cabecera táctica superior
    const headerH = 132;
    const grad = ctx.createLinearGradient(0, 0, VIDEO_W, headerH);
    grad.addColorStop(0, '#064e3b');
    grad.addColorStop(1, '#059669');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIDEO_W, headerH);

    const padX = 42;
    const cat = ejercicio.categoria || 'Táctico';
    const catColor = cat === 'Táctico' ? '#2563eb' : (cat === 'Físico' ? '#10b981' : '#d97706');

    // Badges arriba a la derecha
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    const catW = ctx.measureText(cat).width + 22;
    const catX = VIDEO_W - padX - catW;
    const badgeY = 28;

    drawRoundedRect(ctx, catX, badgeY, catW, 26, 7);
    ctx.fillStyle = catColor;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(cat, catX + 11, badgeY + 13);

    let rightBoundary = catX - 10;
    if (equipoNombre) {
        ctx.font = '600 13px system-ui, -apple-system, sans-serif';
        const teamText = truncateText(ctx, equipoNombre, 220);
        const teamW = ctx.measureText(teamText).width + 20;
        const teamX = rightBoundary - teamW;
        drawRoundedRect(ctx, teamX, badgeY, teamW, 26, 7);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.fillText(teamText, teamX + 10, badgeY + 13);
        rightBoundary = teamX - 16;
    }

    // Eyebrow + Título
    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#a7f3d0';
    ctx.fillText('FICHA DEL EJERCICIO', padX, 34);

    ctx.font = '700 28px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#ffffff';
    const titleMaxW = Math.max(240, rightBoundary - padX);
    const titleLines = wrapTextLinesMax(ctx, ejercicio.nombre || 'Ejercicio sin título', titleMaxW, 2);
    titleLines.forEach((line, idx) => {
        ctx.fillText(line, padX, 70 + idx * 33);
    });

    // Tarjetas de métricas técnicas
    const metrics = [];
    if (ejercicio.modalidad) metrics.push({ label: 'MODALIDAD', value: ejercicio.modalidad === 'Ambos' ? 'F11 / F7' : ejercicio.modalidad });
    if (ejercicio.duracion) metrics.push({ label: 'DURACIÓN', value: `${ejercicio.duracion} min` });
    if (ejercicio.repeticiones && ejercicio.tiempoRep) {
        const desc = ejercicio.descanso ? ` · ${ejercicio.descanso}' desc` : '';
        metrics.push({ label: 'SERIES / REPS', value: `${ejercicio.repeticiones}×${ejercicio.tiempoRep}'${desc}` });
    }
    if (ejercicio.intensidad) metrics.push({ label: 'INTENSIDAD', value: ejercicio.intensidad });
    if (ejercicio.jugadores) metrics.push({ label: 'JUGADORES', value: ejercicio.jugadores });

    let cursorY = headerH + 20;
    const innerW = VIDEO_W - padX * 2;

    if (metrics.length > 0) {
        const gap = 12;
        const cardW = (innerW - gap * (metrics.length - 1)) / metrics.length;
        const cardH = 58;

        metrics.forEach((m, idx) => {
            const cx = padX + idx * (cardW + gap);
            drawRoundedRect(ctx, cx, cursorY, cardW, cardH, 10);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 1;
            ctx.stroke();

            ctx.font = '700 10.5px system-ui, -apple-system, sans-serif';
            ctx.fillStyle = '#64748b';
            ctx.fillText(truncateText(ctx, m.label, cardW - 20), cx + 12, cursorY + 19);

            ctx.font = '700 15px system-ui, -apple-system, sans-serif';
            ctx.fillStyle = '#0f172a';
            ctx.fillText(truncateText(ctx, m.value, cardW - 20), cx + 12, cursorY + 41);
        });
        cursorY += cardH + 14;
    }

    // Material (si existe)
    if (ejercicio.material && String(ejercicio.material).trim()) {
        const matH = 38;
        drawRoundedRect(ctx, padX, cursorY, innerW, matH, 9);
        ctx.fillStyle = '#fffbeb';
        ctx.fill();
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.font = '700 13px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#b45309';
        const matStr = truncateText(ctx, `Material: ${String(ejercicio.material).trim()}`, innerW - 28);
        ctx.fillText(matStr, padX + 14, cursorY + matH / 2);
        cursorY += matH + 14;
    }

    // Tarjeta amplia de descripción completa
    const footerReserved = 48;
    const descCardH = VIDEO_H - footerReserved - cursorY;
    drawRoundedRect(ctx, padX, cursorY, innerW, descCardH, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.font = '700 11.5px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#059669';
    ctx.fillText('DESCRIPCIÓN Y REGLAS DEL EJERCICIO', padX + 20, cursorY + 24);

    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(padX + 20, cursorY + 38, innerW - 40, 1);

    const textAreaTop = cursorY + 56;
    const textAreaH = Math.max(60, cursorY + descCardH - 18 - textAreaTop);
    const textMaxW = innerW - 40;

    // Auto-escalar tipografía de la descripción para mostrar lo máximo posible en la portada
    const sizes = [
        { fontSize: 17, lineH: 25 },
        { fontSize: 15.5, lineH: 22 },
        { fontSize: 14, lineH: 20 },
        { fontSize: 12.5, lineH: 18 }
    ];

    let chosen = sizes[sizes.length - 1];
    let chosenLines = [];
    for (const cfg of sizes) {
        ctx.font = `400 ${cfg.fontSize}px system-ui, -apple-system, sans-serif`;
        const all = wrapAllTextLines(ctx, ejercicio.descripcion, textMaxW);
        const maxFit = Math.max(1, Math.floor(textAreaH / cfg.lineH));
        if (all.length <= maxFit) {
            chosen = cfg;
            chosenLines = all;
            break;
        }
        chosen = cfg;
        chosenLines = all;
    }

    const maxLinesFit = Math.max(1, Math.floor(textAreaH / chosen.lineH));
    ctx.font = `400 ${chosen.fontSize}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = '#1e293b';

    const displayLines = chosenLines.length > maxLinesFit
        ? wrapTextLinesMax(ctx, ejercicio.descripcion, textMaxW, maxLinesFit)
        : chosenLines;

    displayLines.forEach((line, idx) => {
        ctx.fillText(line, padX + 20, textAreaTop + idx * chosen.lineH);
    });

    if (chosenLines.length > maxLinesFit) {
        ctx.font = '600 11.5px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#059669';
        ctx.fillText('El texto completo hará scroll durante la animación →', padX + 20, cursorY + descCardH - 14);
    }

    // Pie de portada con cuenta atrás y barra de avance
    ctx.font = '600 12.5px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#64748b';
    ctx.fillText('Portada de lectura · Pizarra táctica a continuación', padX, VIDEO_H - 22);

    const countText = `Iniciando en ${remainingSec}s`;
    ctx.font = '700 12.5px system-ui, -apple-system, sans-serif';
    const countW = ctx.measureText(countText).width;
    ctx.fillStyle = '#059669';
    ctx.fillText(countText, VIDEO_W - padX - countW, VIDEO_H - 22);

    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, VIDEO_H - 5, VIDEO_W, 5);
    ctx.fillStyle = '#10b981';
    ctx.fillRect(0, VIDEO_H - 5, Math.round(VIDEO_W * coverProgress), 5);
}

function drawFooterPanel(ctx, ejercicio, equipoNombre, scrollLayout, tacticalProgress) {
    // Fondo blanco limpio para el 25% inferior
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, PITCH_AREA_H, VIDEO_W, INFO_AREA_H);

    // Franja lateral esmeralda y separador superior
    ctx.fillStyle = '#10b981';
    ctx.fillRect(0, PITCH_AREA_H, 8, INFO_AREA_H);

    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, PITCH_AREA_H, VIDEO_W, 1.5);

    const { padL, contentW, textW, hasMaterial, descTop, viewportH, lineH, lines, totalH, maxScroll } = scrollLayout;

    // Fila 1 fija: Título + Equipo + Categoría
    const cat = ejercicio.categoria || 'Táctico';
    const catColor = cat === 'Táctico' ? '#2563eb' : (cat === 'Físico' ? '#059669' : '#d97706');

    ctx.font = '700 11.5px system-ui, -apple-system, sans-serif';
    const catW = ctx.measureText(cat).width + 18;
    const catX = VIDEO_W - scrollLayout.padR - catW;
    const badgeY = PITCH_AREA_H + 12;

    drawRoundedRect(ctx, catX, badgeY, catW, 22, 6);
    ctx.fillStyle = catColor;
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(cat, catX + 9, badgeY + 11);

    let rightBoundary = catX - 8;
    if (equipoNombre) {
        ctx.font = '600 11.5px system-ui, -apple-system, sans-serif';
        const teamLabel = truncateText(ctx, equipoNombre, 180);
        const teamW = ctx.measureText(teamLabel).width + 16;
        const teamX = rightBoundary - teamW;
        drawRoundedRect(ctx, teamX, badgeY, teamW, 22, 6);
        ctx.fillStyle = '#f1f5f9';
        ctx.fill();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.fillText(teamLabel, teamX + 8, badgeY + 11);
        rightBoundary = teamX - 12;
    }

    ctx.font = '700 19px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#0f172a';
    const titleMaxW = Math.max(160, rightBoundary - padL);
    const titleText = truncateText(ctx, ejercicio.nombre || 'Ejercicio sin título', titleMaxW);
    ctx.fillText(titleText, padL, badgeY + 12);

    // Fila 2 fija: Metadatos compactos
    const metaParts = [];
    if (ejercicio.modalidad) metaParts.push(ejercicio.modalidad === 'Ambos' ? 'F11 / F7' : ejercicio.modalidad);
    if (ejercicio.duracion) metaParts.push(`Duración: ${ejercicio.duracion} min`);
    if (ejercicio.repeticiones && ejercicio.tiempoRep) {
        const desc = ejercicio.descanso ? ` + ${ejercicio.descanso}' desc.` : '';
        metaParts.push(`${ejercicio.repeticiones}×${ejercicio.tiempoRep}'${desc}`);
    }
    if (ejercicio.intensidad) metaParts.push(`Int: ${ejercicio.intensidad}`);
    if (ejercicio.jugadores) metaParts.push(`Jug: ${ejercicio.jugadores}`);

    const metaY = PITCH_AREA_H + 46;
    ctx.font = '600 12.5px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#475569';
    const metaText = metaParts.length > 0 ? metaParts.join('  ·  ') : 'Tarea de entrenamiento';
    ctx.fillText(truncateText(ctx, metaText, contentW), padL, metaY);

    // Fila 3 fija (opcional): Material
    if (hasMaterial) {
        const matY = PITCH_AREA_H + 66;
        ctx.font = '600 12px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#b45309';
        const matText = truncateText(ctx, `Material: ${String(ejercicio.material).trim()}`, contentW);
        ctx.fillText(matText, padL, matY);
    }

    // Línea sutil separando cabecera fija de la zona de descripción con scroll
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(padL, descTop - 6, contentW, 1);

    // Calcular desplazamiento de scroll suave (10% pausa inicial -> 80% scroll -> 10% pausa final)
    let scrollRatio = 0;
    if (maxScroll > 0) {
        if (tacticalProgress <= 0.1) {
            scrollRatio = 0;
        } else if (tacticalProgress >= 0.9) {
            scrollRatio = 1;
        } else {
            scrollRatio = (tacticalProgress - 0.1) / 0.8;
        }
    }
    const scrollOffset = maxScroll * scrollRatio;

    // Ventana recortada para la descripción con scroll
    ctx.save();
    ctx.beginPath();
    ctx.rect(padL - 2, descTop, textW + 4, viewportH);
    ctx.clip();

    ctx.font = '400 14px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#334155';
    ctx.textBaseline = 'top';

    lines.forEach((line, idx) => {
        const yPos = descTop + idx * lineH - scrollOffset;
        if (yPos + lineH >= descTop - 4 && yPos <= descTop + viewportH + 4) {
            ctx.fillText(line, padL, yPos);
        }
    });

    // Degradados sutiles arriba/abajo al hacer scroll
    if (maxScroll > 0) {
        if (scrollOffset > 2) {
            const topFade = ctx.createLinearGradient(0, descTop, 0, descTop + 8);
            topFade.addColorStop(0, 'rgba(255,255,255,0.92)');
            topFade.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = topFade;
            ctx.fillRect(padL, descTop, textW, 8);
        }
        if (scrollOffset < maxScroll - 2) {
            const botFade = ctx.createLinearGradient(0, descTop + viewportH - 8, 0, descTop + viewportH);
            botFade.addColorStop(0, 'rgba(255,255,255,0)');
            botFade.addColorStop(1, 'rgba(255,255,255,0.92)');
            ctx.fillStyle = botFade;
            ctx.fillRect(padL, descTop + viewportH - 8, textW, 8);
        }
    }
    ctx.restore();

    // Indicador discreto de barra de scroll cuando hay más texto
    if (maxScroll > 0) {
        const trackX = padL + contentW - 4;
        const trackY = descTop + 2;
        const trackH = Math.max(16, viewportH - 4);
        drawRoundedRect(ctx, trackX, trackY, 3.5, trackH, 2);
        ctx.fillStyle = '#e2e8f0';
        ctx.fill();

        const thumbH = Math.max(12, Math.round(trackH * (viewportH / Math.max(viewportH, totalH))));
        const thumbY = trackY + Math.round((trackH - thumbH) * scrollRatio);
        drawRoundedRect(ctx, trackX, thumbY, 3.5, thumbH, 2);
        ctx.fillStyle = '#10b981';
        ctx.fill();
    }
}

function drawPitchFrame(ctx, staticEl, dims, activeStep, maxSteps, tacticalProgress) {
    ctx.fillStyle = '#059669';
    ctx.fillRect(0, 0, VIDEO_W, PITCH_AREA_H);

    const padX = 18;
    const padY = 14;
    const availW = VIDEO_W - padX * 2;
    const availH = PITCH_AREA_H - padY * 2;
    const scale = Math.min(availW / dims.w, availH / dims.h);
    const drawW = Math.round(dims.w * scale);
    const drawH = Math.round(dims.h * scale);
    const drawX = Math.round((VIDEO_W - drawW) / 2);
    const drawY = Math.round((PITCH_AREA_H - drawH) / 2);

    drawRoundedRect(ctx, drawX - 2, drawY + 3, drawW + 4, drawH + 4, 8);
    ctx.fillStyle = 'rgba(2, 44, 34, 0.28)';
    ctx.fill();

    ctx.drawImage(staticEl, drawX, drawY, drawW, drawH);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(drawX, drawY, drawW, drawH);

    const badgeLabel = maxSteps > 1 ? `Paso ${activeStep} / ${maxSteps}` : 'Vista táctica';
    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    const textW = ctx.measureText(badgeLabel).width;
    const badgeW = textW + 20;
    const badgeH = 24;
    const badgeX = VIDEO_W - 18 - badgeW;
    const badgeY = 14;

    drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 12);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeLabel, badgeX + 10, badgeY + badgeH / 2);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.fillRect(0, PITCH_AREA_H - 4, VIDEO_W, 4);
    ctx.fillStyle = '#34d399';
    ctx.fillRect(0, PITCH_AREA_H - 4, Math.round(VIDEO_W * tacticalProgress), 4);
}

async function entregarVideo(blob, filename) {
    const sizeKB = Math.max(1, Math.round(blob.size / 1024));
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    if (isMobile && navigator.share && typeof File === 'function') {
        try {
            const file = new File([blob], filename, { type: blob.type || 'video/mp4' });
            if (!navigator.canShare || navigator.canShare({ files: [file] })) {
                await navigator.share({
                    files: [file],
                    title: filename
                });
                mostrarNotificacion(`Vídeo listo para compartir (${sizeKB} KB)`);
                return;
            }
        } catch (err) {
            if (err && err.name === 'AbortError') return;
        }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    mostrarNotificacion(`Vídeo descargado (${sizeKB} KB)`);
}

export async function exportarEjercicioVideo(ejercicio, { equipoNombre = '' } = {}) {
    if (!ejercicio) return;

    if (typeof window.MediaRecorder !== 'function' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') {
        mostrarNotificacion('Tu navegador no soporta la exportación de vídeo.', true);
        return;
    }

    const uiProgress = createProgressOverlay(ejercicio.nombre);
    let cancelled = false;
    let staticCanvas = null;
    let stream = null;
    let recorder = null;
    let rafId = null;

    uiProgress.onCancel(() => {
        cancelled = true;
        if (rafId) cancelAnimationFrame(rafId);
        if (recorder && recorder.state === 'recording') {
            try { recorder.stop(); } catch (_) {}
        }
        if (stream) stream.getTracks().forEach(t => t.stop());
        if (staticCanvas) {
            try { staticCanvas.dispose(); } catch (_) {}
        }
        uiProgress.remove();
        mostrarNotificacion('Exportación de vídeo cancelada');
    });

    try {
        if (document.fonts && document.fonts.ready) {
            await Promise.race([
                document.fonts.ready,
                new Promise(res => setTimeout(res, 1200))
            ]);
        }
        if (cancelled) return;

        const fieldType = ejercicio.pizarraFondo || 'completo';
        const dims = getFieldDims(fieldType);

        const offEl = document.createElement('canvas');
        offEl.width = dims.w;
        offEl.height = dims.h;

        staticCanvas = new fabric.StaticCanvas(offEl, {
            width: dims.w,
            height: dims.h,
            backgroundColor: getFieldBackgroundColor(fieldType),
            renderOnAddRemove: false
        });

        if (ejercicio.pizarraState) {
            const parsedState = typeof ejercicio.pizarraState === 'string'
                ? JSON.parse(ejercicio.pizarraState)
                : ejercicio.pizarraState;

            await new Promise(resolve => {
                staticCanvas.loadFromJSON(parsedState, () => {
                    staticCanvas.getObjects().slice().forEach(o => {
                        if (o.traj_save) {
                            if (!o.keyframes) o.keyframes = {};
                            o.keyframes[1] = { x: o.left, y: o.top };
                            o.traj_save.forEach((t, idx) => {
                                if (t) o.keyframes[idx + 2] = { x: t.x, y: t.y };
                            });
                        }
                        if (o.type === 'group' && o.getObjects().length >= 5 && !o.isFieldLine && !o.isPlayer && !o.isBall && !o.isCone && !o.isPica && !o.isMiniPorteria && !o.isPorteria) {
                            staticCanvas.remove(o);
                        }
                    });
                    resolve();
                });
            });
        }

        if (cancelled) return;

        drawFieldOnCanvas(staticCanvas, fieldType);

        const animObjs = staticCanvas.getObjects().filter(o => !o.isFieldLine);
        let maxSteps = 1;
        animObjs.forEach(o => {
            if (o.keyframes) {
                for (const s in o.keyframes) {
                    const sNum = parseInt(s, 10);
                    if (sNum > maxSteps) maxSteps = sNum;
                }
            }
        });

        const posicionarObjetos = (fromStep, toStep, t) => {
            animObjs.forEach(o => {
                if (!o.keyframes) return;
                const pA = getPosForStep(o, fromStep);
                const pB = getPosForStep(o, toStep);
                o.set({
                    left: pA.x + (pB.x - pA.x) * t,
                    top: pA.y + (pB.y - pA.y) * t
                });
                o.setCoords();
            });
            staticCanvas.renderAll();
        };

        posicionarObjetos(1, 1, 0);

        const compositeCanvas = document.createElement('canvas');
        compositeCanvas.width = VIDEO_W;
        compositeCanvas.height = VIDEO_H;
        const ctx = compositeCanvas.getContext('2d');

        // Buffer auxiliar para transición suave portada -> vista 75/25
        const tacticalCanvas = document.createElement('canvas');
        tacticalCanvas.width = VIDEO_W;
        tacticalCanvas.height = VIDEO_H;
        const tacticalCtx = tacticalCanvas.getContext('2d');

        const scrollLayout = computeScrollLayout(ctx, ejercicio);
        const timeline = buildTimeline(maxSteps, scrollLayout.maxScroll, scrollLayout.lineH);

        // Dibujar primer fotograma de portada
        drawCoverFrame(ctx, ejercicio, equipoNombre, 0, Math.ceil(COVER_DURATION_MS / 1000));

        const mimeType = seleccionarMimeSoportado();
        const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
        const filename = `ejercicio-${sanitizarNombreArchivo(ejercicio.nombre)}.${ext}`;

        stream = compositeCanvas.captureStream(FPS);
        const chunks = [];
        const recorderOpts = mimeType
            ? { mimeType, videoBitsPerSecond: VIDEO_BITRATE }
            : { videoBitsPerSecond: VIDEO_BITRATE };

        recorder = new MediaRecorder(stream, recorderOpts);
        recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };

        const recordingStopped = new Promise((resolve, reject) => {
            recorder.onstop = () => resolve();
            recorder.onerror = (ev) => reject(ev.error || new Error('Error en la grabación de vídeo'));
        });

        uiProgress.update(5, 'Grabando portada inicial...');
        recorder.start(250);

        const startTime = performance.now();
        const frameInterval = 1000 / FPS;
        let lastDrawAt = -frameInterval;

        await new Promise(resolve => {
            const tick = (now) => {
                if (cancelled) return resolve();

                const elapsed = now - startTime;
                if (elapsed - lastDrawAt >= frameInterval || elapsed >= timeline.totalDuration) {
                    lastDrawAt = elapsed;
                    const sample = sampleTimeline(timeline, elapsed);

                    if (sample.inCover) {
                        drawCoverFrame(ctx, ejercicio, equipoNombre, sample.coverProgress, sample.remainingSec);
                        if (sample.transitionT > 0) {
                            drawPitchFrame(tacticalCtx, staticCanvas.getElement(), dims, 1, maxSteps, 0);
                            drawFooterPanel(tacticalCtx, ejercicio, equipoNombre, scrollLayout, 0);
                            ctx.save();
                            ctx.globalAlpha = easeInOutCubic(sample.transitionT);
                            ctx.drawImage(tacticalCanvas, 0, 0);
                            ctx.restore();
                        }
                        uiProgress.update(5 + sample.globalProgress * 90, 'Grabando portada inicial...');
                    } else {
                        if (maxSteps > 1) {
                            posicionarObjetos(sample.fromStep, sample.toStep, sample.t);
                        }
                        drawPitchFrame(ctx, staticCanvas.getElement(), dims, sample.activeStep, maxSteps, sample.tacticalProgress);
                        drawFooterPanel(ctx, ejercicio, equipoNombre, scrollLayout, sample.tacticalProgress);
                        uiProgress.update(
                            5 + sample.globalProgress * 90,
                            maxSteps > 1
                                ? `Grabando pizarra (paso ${sample.activeStep}/${maxSteps})...`
                                : 'Grabando pizarra y descripción...'
                        );
                    }
                }

                if (elapsed >= timeline.totalDuration) {
                    setTimeout(resolve, 140);
                    return;
                }
                rafId = requestAnimationFrame(tick);
            };
            rafId = requestAnimationFrame(tick);
        });

        if (cancelled) return;

        uiProgress.update(97, 'Finalizando archivo...');
        if (recorder.state === 'recording') {
            recorder.stop();
        }
        await recordingStopped;

        if (cancelled) return;

        const blobType = recorder.mimeType || mimeType || `video/${ext}`;
        const blob = new Blob(chunks, { type: blobType });
        await entregarVideo(blob, filename);
    } catch (err) {
        if (!cancelled) {
            console.error('Error al exportar vídeo:', err);
            mostrarNotificacion('No se pudo generar el vídeo del ejercicio.', true);
        }
    } finally {
        if (rafId) cancelAnimationFrame(rafId);
        if (stream) stream.getTracks().forEach(t => t.stop());
        if (staticCanvas) {
            try { staticCanvas.dispose(); } catch (_) {}
        }
        if (!cancelled) uiProgress.remove();
    }
}
