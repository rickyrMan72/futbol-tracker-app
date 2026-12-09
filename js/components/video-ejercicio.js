import { mostrarNotificacion } from '../ui.js';
import { canvasDims, drawFieldOnCanvas, getPosForStep } from './pizarra.js';

const VIDEO_W = 960;
const VIDEO_H = 720;
const PITCH_AREA_H = 540; // 75% superior para la pizarra animada
const INFO_AREA_H = 180;  // 25% inferior para los datos del ejercicio
const FPS = 24;
const VIDEO_BITRATE = 650_000; // ~650 kbps -> vídeos ligeros (< 1 MB)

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

function wrapTextLines(ctx, text, maxWidth, maxLines) {
    const raw = String(text || '').trim();
    if (!raw) return ['Sin descripción adicional.'];

    const paragraphs = raw.split(/\r?\n/);
    const lines = [];

    for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
        const para = paragraphs[pIdx].trim();
        if (!para) {
            if (lines.length > 0 && lines.length < maxLines) lines.push('');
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
                if (lines.length >= maxLines) break;
            }
        }

        if (lines.length >= maxLines) {
            const hasMoreText = pIdx < paragraphs.length - 1 || current.length > 0;
            if (hasMoreText && lines.length > 0) {
                lines[maxLines - 1] = truncateText(ctx, lines[maxLines - 1].replace(/…$/, '') + '…', maxWidth);
            }
            return lines.slice(0, maxLines);
        }

        if (current) lines.push(current);
        if (lines.length >= maxLines) {
            if (pIdx < paragraphs.length - 1) {
                lines[maxLines - 1] = truncateText(ctx, lines[maxLines - 1] + '…', maxWidth);
            }
            return lines.slice(0, maxLines);
        }
    }

    return lines.length > 0 ? lines.slice(0, maxLines) : ['Sin descripción adicional.'];
}

function buildTimeline(maxSteps) {
    if (maxSteps <= 1) {
        return {
            totalDuration: 3200,
            phases: [
                { start: 0, end: 3200, fromStep: 1, toStep: 1, activeStep: 1 }
            ]
        };
    }

    const phases = [];
    let cursor = 0;

    // Pausa inicial en Paso 1
    phases.push({ start: cursor, end: cursor + 850, fromStep: 1, toStep: 1, activeStep: 1 });
    cursor += 850;

    for (let s = 2; s <= maxSteps; s++) {
        // Transición suave entre pasos
        phases.push({ start: cursor, end: cursor + 1050, fromStep: s - 1, toStep: s, activeStep: s });
        cursor += 1050;

        // Pausa en el paso alcanzado (más larga al final)
        const holdMs = s === maxSteps ? 1250 : 350;
        phases.push({ start: cursor, end: cursor + holdMs, fromStep: s, toStep: s, activeStep: s });
        cursor += holdMs;
    }

    return { totalDuration: cursor, phases };
}

function sampleTimeline(timeline, elapsed) {
    const clamped = Math.max(0, Math.min(elapsed, timeline.totalDuration));
    for (const p of timeline.phases) {
        if (clamped <= p.end) {
            const span = Math.max(1, p.end - p.start);
            const rawT = (clamped - p.start) / span;
            return {
                fromStep: p.fromStep,
                toStep: p.toStep,
                activeStep: p.activeStep,
                t: p.fromStep === p.toStep ? 0 : easeInOutCubic(rawT),
                globalProgress: clamped / Math.max(1, timeline.totalDuration)
            };
        }
    }
    const last = timeline.phases[timeline.phases.length - 1];
    return {
        fromStep: last.toStep,
        toStep: last.toStep,
        activeStep: last.activeStep,
        t: 0,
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
                <span data-video-status>Preparando pizarra...</span>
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

function drawFooterPanel(ctx, ejercicio, equipoNombre) {
    // Fondo blanco limpio para el 25% inferior
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, PITCH_AREA_H, VIDEO_W, INFO_AREA_H);

    // Franja lateral esmeralda y separador superior
    ctx.fillStyle = '#10b981';
    ctx.fillRect(0, PITCH_AREA_H, 8, INFO_AREA_H);

    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, PITCH_AREA_H, VIDEO_W, 1.5);

    const padL = 26;
    const padR = 26;
    const contentW = VIDEO_W - padL - padR;

    // Fila 1: Badges a la derecha (Equipo + Categoría) y Título a la izquierda
    const cat = ejercicio.categoria || 'Táctico';
    const catColor = cat === 'Táctico' ? '#2563eb' : (cat === 'Físico' ? '#059669' : '#d97706');

    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    const catW = ctx.measureText(cat).width + 20;
    const catX = VIDEO_W - padR - catW;
    const badgeY = PITCH_AREA_H + 17;

    drawRoundedRect(ctx, catX, badgeY, catW, 24, 6);
    ctx.fillStyle = catColor;
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(cat, catX + 10, badgeY + 12);

    let rightBoundary = catX - 10;
    if (equipoNombre) {
        ctx.font = '600 12px system-ui, -apple-system, sans-serif';
        const teamLabel = truncateText(ctx, equipoNombre, 190);
        const teamW = ctx.measureText(teamLabel).width + 18;
        const teamX = rightBoundary - teamW;
        drawRoundedRect(ctx, teamX, badgeY, teamW, 24, 6);
        ctx.fillStyle = '#f1f5f9';
        ctx.fill();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.fillText(teamLabel, teamX + 9, badgeY + 12);
        rightBoundary = teamX - 12;
    }

    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#0f172a';
    const titleMaxW = Math.max(160, rightBoundary - padL);
    const titleText = truncateText(ctx, ejercicio.nombre || 'Ejercicio sin título', titleMaxW);
    ctx.fillText(titleText, padL, badgeY + 13);

    // Fila 2: Metadatos compactos
    const metaParts = [];
    if (ejercicio.modalidad) metaParts.push(ejercicio.modalidad === 'Ambos' ? 'F11 / F7' : ejercicio.modalidad);
    if (ejercicio.duracion) metaParts.push(`Duración: ${ejercicio.duracion} min`);
    if (ejercicio.repeticiones && ejercicio.tiempoRep) {
        const desc = ejercicio.descanso ? ` + ${ejercicio.descanso}' desc.` : '';
        metaParts.push(`${ejercicio.repeticiones}×${ejercicio.tiempoRep}'${desc}`);
    }
    if (ejercicio.intensidad) metaParts.push(`Intensidad: ${ejercicio.intensidad}`);
    if (ejercicio.jugadores) metaParts.push(`Jugadores: ${ejercicio.jugadores}`);

    const metaY = PITCH_AREA_H + 54;
    ctx.font = '600 13px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#475569';
    const metaText = metaParts.length > 0 ? metaParts.join('  ·  ') : 'Tarea de entrenamiento';
    ctx.fillText(truncateText(ctx, metaText, contentW), padL, metaY);

    // Fila 3 (opcional): Material
    const hasMaterial = Boolean(ejercicio.material && String(ejercicio.material).trim());
    let descStartY = PITCH_AREA_H + 78;
    let maxDescLines = 4;

    if (hasMaterial) {
        const matY = PITCH_AREA_H + 75;
        ctx.font = '600 12.5px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#b45309';
        const matText = truncateText(ctx, `Material: ${String(ejercicio.material).trim()}`, contentW);
        ctx.fillText(matText, padL, matY);
        descStartY = PITCH_AREA_H + 97;
        maxDescLines = 3;
    }

    // Fila 4: Descripción ajustada a líneas legibles
    ctx.font = '400 13.5px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#334155';
    const descLines = wrapTextLines(ctx, ejercicio.descripcion, contentW, maxDescLines);
    const lineH = 19;
    descLines.forEach((line, idx) => {
        ctx.fillText(line, padL, descStartY + idx * lineH);
    });
}

function drawPitchFrame(ctx, staticEl, dims, activeStep, maxSteps, globalProgress) {
    // Fondo del lienzo superior (75%)
    ctx.fillStyle = '#059669';
    ctx.fillRect(0, 0, VIDEO_W, PITCH_AREA_H);

    // Sutil marco interior
    const padX = 18;
    const padY = 14;
    const availW = VIDEO_W - padX * 2;
    const availH = PITCH_AREA_H - padY * 2;
    const scale = Math.min(availW / dims.w, availH / dims.h);
    const drawW = Math.round(dims.w * scale);
    const drawH = Math.round(dims.h * scale);
    const drawX = Math.round((VIDEO_W - drawW) / 2);
    const drawY = Math.round((PITCH_AREA_H - drawH) / 2);

    // Sombra suave bajo el campo
    drawRoundedRect(ctx, drawX - 2, drawY + 3, drawW + 4, drawH + 4, 8);
    ctx.fillStyle = 'rgba(2, 44, 34, 0.28)';
    ctx.fill();

    // Pizarra renderizada por Fabric
    ctx.drawImage(staticEl, drawX, drawY, drawW, drawH);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(drawX, drawY, drawW, drawH);

    // Etiqueta discreta de paso en la esquina superior derecha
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

    // Barra fina de progreso en la costura entre pizarra y ficha
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.fillRect(0, PITCH_AREA_H - 4, VIDEO_W, 4);
    ctx.fillStyle = '#34d399';
    ctx.fillRect(0, PITCH_AREA_H - 4, Math.round(VIDEO_W * globalProgress), 4);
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
            // Si el gesto expiró (NotAllowedError) u otro fallo, descargar directamente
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
        // Asegurar fuentes (Font Awesome para iconos de jugadores/porteros)
        if (document.fonts && document.fonts.ready) {
            await Promise.race([
                document.fonts.ready,
                new Promise(res => setTimeout(res, 1200))
            ]);
        }
        if (cancelled) return;

        const fieldType = ejercicio.pizarraFondo || 'completo';
        const dims = canvasDims[fieldType] || canvasDims.completo;

        const offEl = document.createElement('canvas');
        offEl.width = dims.w;
        offEl.height = dims.h;

        staticCanvas = new fabric.StaticCanvas(offEl, {
            width: dims.w,
            height: dims.h,
            backgroundColor: '#10b981',
            renderOnAddRemove: false
        });

        if (ejercicio.pizarraState) {
            const parsedState = typeof ejercicio.pizarraState === 'string'
                ? JSON.parse(ejercicio.pizarraState)
                : ejercicio.pizarraState;

            await new Promise(resolve => {
                staticCanvas.loadFromJSON(parsedState, () => {
                    staticCanvas.getObjects().slice().forEach(o => {
                        // Compatibilidad con trayectorias antiguas
                        if (o.traj_save) {
                            if (!o.keyframes) o.keyframes = {};
                            o.keyframes[1] = { x: o.left, y: o.top };
                            o.traj_save.forEach((t, idx) => {
                                if (t) o.keyframes[idx + 2] = { x: t.x, y: t.y };
                            });
                        }
                        // Eliminar grupos de líneas heredados
                        if (o.type === 'group' && o.getObjects().length >= 5 && !o.isFieldLine && !o.isPlayer && !o.isBall && !o.isCone && !o.isPica && !o.isMiniPorteria) {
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

        // Dibujar ficha estática inicial y primer fotograma de la pizarra
        drawFooterPanel(ctx, ejercicio, equipoNombre);
        drawPitchFrame(ctx, staticCanvas.getElement(), dims, 1, maxSteps, 0);

        const timeline = buildTimeline(maxSteps);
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

        uiProgress.update(5, 'Grabando animación...');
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
                    if (maxSteps > 1) {
                        posicionarObjetos(sample.fromStep, sample.toStep, sample.t);
                    }
                    drawPitchFrame(ctx, staticCanvas.getElement(), dims, sample.activeStep, maxSteps, sample.globalProgress);
                    uiProgress.update(5 + sample.globalProgress * 90, maxSteps > 1 ? `Grabando paso ${sample.activeStep} de ${maxSteps}...` : 'Generando vídeo ligero...');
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
