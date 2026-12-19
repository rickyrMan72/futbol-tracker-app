import { mostrarNotificacion } from '../ui.js';
import { drawFieldOnCanvas, getFieldDims, getFieldBackgroundColor, getPosForStep } from './pizarra.js';

function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function slugifyNombreArchivo(texto) {
    return String(texto || 'sesion')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'sesion';
}

function formatearFechaLegible(fechaStr) {
    if (!fechaStr) return 'Sin fecha';
    const parts = String(fechaStr).split('-');
    if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return String(fechaStr);
}

async function generarImagenesPasosEjercicio(ejercicio) {
    if (!ejercicio) return { step1Img: '', lastStepImg: '', maxSteps: 1 };

    if (!ejercicio.pizarraState && ejercicio.pizarraImage) {
        return {
            step1Img: ejercicio.pizarraImage,
            lastStepImg: ejercicio.pizarraImage,
            maxSteps: 1
        };
    }

    const fieldType = ejercicio.pizarraFondo || 'completo';
    const dims = getFieldDims(fieldType);

    const offEl = document.createElement('canvas');
    offEl.width = dims.w;
    offEl.height = dims.h;

    const staticCanvas = new fabric.StaticCanvas(offEl, {
        width: dims.w,
        height: dims.h,
        backgroundColor: getFieldBackgroundColor(fieldType),
        renderOnAddRemove: false
    });

    try {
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

        const renderStep = (step) => {
            animObjs.forEach(o => {
                if (!o.keyframes) return;
                const pos = getPosForStep(o, step);
                o.set({ left: pos.x, top: pos.y });
                o.setCoords();
            });
            staticCanvas.renderAll();
            return staticCanvas.toDataURL({
                format: 'png',
                quality: 0.92,
                multiplier: 1.4
            });
        };

        const step1Img = renderStep(1);
        const lastStepImg = maxSteps > 1 ? renderStep(maxSteps) : step1Img;

        return { step1Img, lastStepImg, maxSteps };
    } finally {
        try { staticCanvas.dispose(); } catch (_) {}
    }
}

function buildSesionPdfElement({ sesion, equipoNombre, ejerciciosConImagenes, asistentes }) {
    const wrapper = document.createElement('div');
    wrapper.id = 'pdf-sesion-wrapper';
    wrapper.style.width = '100%';
    wrapper.style.backgroundColor = '#ffffff';
    wrapper.style.fontFamily = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    wrapper.style.color = '#1e293b';
    wrapper.style.boxSizing = 'border-box';
    wrapper.style.padding = '8px 10px';

    const getDuracionEnSesion = (ej) => {
        const custom = sesion?.tiemposEjercicios?.[ej?.id];
        if (custom !== undefined && custom !== null && custom !== '' && Number.isFinite(Number(custom))) {
            return Math.max(0, parseInt(custom, 10));
        }
        return Math.max(0, parseInt(ej?.duracion, 10) || 0);
    };

    const duracionTotal = ejerciciosConImagenes.reduce((acc, item) => acc + getDuracionEnSesion(item.ej), 0);
    const fechaLegible = formatearFechaLegible(sesion.fecha);

    const asistenciaHTML = asistentes.length > 0
        ? asistentes.map(j => `
            <span style="display: inline-block; padding: 3px 8px; margin: 2px 4px 2px 0; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 10.5px; color: #334155; font-weight: 600;">
                #${escapeHtml(j.dorsal ?? '-')} ${escapeHtml(j.nombre || '')}
            </span>
        `).join('')
        : '<span style="font-size: 11px; color: #64748b; font-style: italic;">Sin jugadores marcados en la asistencia.</span>';

    const ejerciciosHTML = ejerciciosConImagenes.length > 0
        ? ejerciciosConImagenes.map(({ ej, step1Img, lastStepImg, maxSteps }, idx) => {
            const cat = ej.categoria || 'Táctico';
            const catBg = cat === 'Táctico' ? '#2563eb' : (cat === 'Físico' ? '#059669' : '#d97706');
            const modalidad = ej.modalidad === 'Ambos' ? 'Fútbol 11 / Fútbol 7' : (ej.modalidad || 'F11 / F7');
            const durEnSesion = getDuracionEnSesion(ej);
            const durBase = Math.max(0, parseInt(ej.duracion, 10) || 0);
            const durLabelHtml = (durBase > 0 && durBase !== durEnSesion)
                ? `${durEnSesion} min <span style="font-size: 9px; color: #64748b; font-weight: 500;">(base ${durBase}')</span>`
                : `${durEnSesion} min`;

            const metaItems = [];
            metaItems.push({ label: 'Duración', html: durLabelHtml });
            metaItems.push({
                label: 'Series / Reps',
                html: escapeHtml((ej.repeticiones && ej.tiempoRep)
                    ? `${ej.repeticiones} × ${ej.tiempoRep}'${ej.descanso ? ` (desc. ${ej.descanso}')` : ''}`
                    : (ej.repeticiones ? `${ej.repeticiones} rep.` : '-'))
            });
            metaItems.push({ label: 'Intensidad', html: escapeHtml(ej.intensidad || '-') });
            metaItems.push({ label: 'Jugadores', html: escapeHtml(ej.jugadores || '-') });
            metaItems.push({ label: 'Modalidad', html: escapeHtml(modalidad) });

            const metaGridHTML = metaItems.map(m => `
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 5px 8px;">
                    <div style="font-size: 9px; text-transform: uppercase; letter-spacing: 0.4px; color: #64748b; font-weight: 700;">${escapeHtml(m.label)}</div>
                    <div style="font-size: 11px; color: #0f172a; font-weight: 700; margin-top: 1px;">${m.html}</div>
                </div>
            `).join('');

            const materialHTML = ej.material && String(ej.material).trim()
                ? `<div style="margin-top: 7px; padding: 5px 9px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; font-size: 10.5px; color: #b45309; font-weight: 600;">
                        Material: ${escapeHtml(ej.material)}
                   </div>`
                : '';

            const labelFinal = maxSteps > 1 ? `Paso ${maxSteps} · Final` : 'Paso Final (1 paso)';

            return `
                <div class="pdf-avoid-break" style="break-inside: avoid; page-break-inside: avoid; border: 1px solid #cbd5e1; border-radius: 10px; overflow: hidden; margin-bottom: 14px; background: #ffffff;">
                    <div style="background: #f1f5f9; border-bottom: 1px solid #cbd5e1; padding: 8px 12px; display: flex; justify-content: space-between; align-items: center; gap: 10px;">
                        <div style="font-size: 13px; font-weight: 800; color: #0f172a;">
                            <span style="color: #6d28d9; margin-right: 4px;">#${idx + 1}</span> ${escapeHtml(ej.nombre || 'Ejercicio sin título')}
                        </div>
                        <span style="background: ${catBg}; color: #ffffff; font-size: 10px; font-weight: 700; padding: 3px 8px; border-radius: 5px; white-space: nowrap;">
                            ${escapeHtml(cat)}
                        </span>
                    </div>

                    <div style="padding: 10px 12px;">
                        <div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px;">
                            ${metaGridHTML}
                        </div>

                        ${materialHTML}

                        <div style="margin-top: 8px; padding: 8px 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px;">
                            <div style="font-size: 9px; font-weight: 700; text-transform: uppercase; color: #059669; letter-spacing: 0.4px; margin-bottom: 3px;">Descripción de la tarea</div>
                            <div style="font-size: 11px; line-height: 1.45; color: #334155; white-space: pre-wrap;">${escapeHtml(ej.descripcion || 'Sin descripción.')}</div>
                        </div>

                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px;">
                            <div style="border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background: #059669;">
                                <div style="background: #0f172a; color: #f8fafc; font-size: 10px; font-weight: 700; padding: 4px 8px; display: flex; justify-content: space-between;">
                                    <span>Paso 1 · Inicio</span>
                                    <span style="color: #34d399;">Inicial</span>
                                </div>
                                <div style="padding: 6px; display: flex; align-items: center; justify-content: center; background: #059669;">
                                    ${step1Img ? `<img src="${step1Img}" style="width: 100%; max-height: 150px; object-fit: contain; display: block; border-radius: 4px;" />` : '<div style="color: #fff; font-size: 11px; padding: 30px 0;">Sin pizarra</div>'}
                                </div>
                            </div>

                            <div style="border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background: #059669;">
                                <div style="background: #0f172a; color: #f8fafc; font-size: 10px; font-weight: 700; padding: 4px 8px; display: flex; justify-content: space-between;">
                                    <span>${escapeHtml(labelFinal)}</span>
                                    <span style="color: #a78bfa;">Final</span>
                                </div>
                                <div style="padding: 6px; display: flex; align-items: center; justify-content: center; background: #059669;">
                                    ${lastStepImg ? `<img src="${lastStepImg}" style="width: 100%; max-height: 150px; object-fit: contain; display: block; border-radius: 4px;" />` : '<div style="color: #fff; font-size: 11px; padding: 30px 0;">Sin pizarra</div>'}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }).join('')
        : `
            <div style="padding: 20px; text-align: center; border: 1px dashed #cbd5e1; border-radius: 10px; color: #64748b; font-size: 12px;">
                Esta sesión no tiene ejercicios asignados todavía.
            </div>
        `;

    wrapper.innerHTML = `
        <div style="background: linear-gradient(135deg, #4c1d95 0%, #6d28d9 60%, #059669 100%); color: #ffffff; border-radius: 10px; padding: 14px 16px; margin-bottom: 12px;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;">
                <div>
                    <div style="font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #ddd6fe;">Planificación de Entrenamiento</div>
                    <h1 style="margin: 3px 0 0 0; font-size: 19px; font-weight: 800; line-height: 1.2;">${escapeHtml(sesion.objetivo || 'Sesión de entrenamiento')}</h1>
                </div>
                <div style="text-align: right; flex-shrink: 0;">
                    ${equipoNombre ? `<div style="font-size: 11.5px; font-weight: 700; background: rgba(255,255,255,0.18); padding: 3px 9px; border-radius: 6px; margin-bottom: 4px;">${escapeHtml(equipoNombre)}</div>` : ''}
                    <div style="font-size: 11px; color: #ede9fe; font-weight: 600;">Fecha: ${escapeHtml(fechaLegible)}</div>
                </div>
            </div>
        </div>

        <div class="pdf-avoid-break" style="break-inside: avoid; page-break-inside: avoid; display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 10px;">
            <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px;">
                <div style="font-size: 9.5px; font-weight: 700; text-transform: uppercase; color: #64748b;">Ejercicios</div>
                <div style="font-size: 16px; font-weight: 800; color: #0f172a; margin-top: 2px;">${ejerciciosConImagenes.length}</div>
            </div>
            <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px;">
                <div style="font-size: 9.5px; font-weight: 700; text-transform: uppercase; color: #64748b;">Duración Total</div>
                <div style="font-size: 16px; font-weight: 800; color: #059669; margin-top: 2px;">${duracionTotal} min</div>
            </div>
            <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px;">
                <div style="font-size: 9.5px; font-weight: 700; text-transform: uppercase; color: #64748b;">Asistencia</div>
                <div style="font-size: 16px; font-weight: 800; color: #6d28d9; margin-top: 2px;">${asistentes.length} jugadores</div>
            </div>
        </div>

        ${sesion.descripcion && String(sesion.descripcion).trim() ? `
        <div class="pdf-avoid-break" style="break-inside: avoid; page-break-inside: avoid; border: 1px solid #ddd6fe; border-left: 4px solid #6d28d9; border-radius: 8px; padding: 9px 12px; margin-bottom: 10px; background: #faf5ff;">
            <div style="font-size: 10px; font-weight: 700; text-transform: uppercase; color: #6d28d9; letter-spacing: 0.4px; margin-bottom: 4px;">Descripción de la sesión</div>
            <div style="font-size: 11.5px; line-height: 1.5; color: #1e293b; white-space: pre-wrap;">${escapeHtml(sesion.descripcion)}</div>
        </div>
        ` : ''}

        <div class="pdf-avoid-break" style="break-inside: avoid; page-break-inside: avoid; border: 1px solid #e2e8f0; border-radius: 8px; padding: 9px 11px; margin-bottom: 14px; background: #ffffff;">
            <div style="font-size: 10px; font-weight: 700; text-transform: uppercase; color: #475569; letter-spacing: 0.4px; margin-bottom: 5px;">Jugadores en la sesión</div>
            <div>${asistenciaHTML}</div>
        </div>

        <div style="font-size: 12px; font-weight: 800; text-transform: uppercase; color: #334155; letter-spacing: 0.5px; margin-bottom: 8px; border-bottom: 2px solid #e2e8f0; padding-bottom: 4px;">
            Ejercicios de la Sesión (${ejerciciosConImagenes.length})
        </div>

        ${ejerciciosHTML}
    `;

    return wrapper;
}

export async function exportarSesionPDF({ sesion, todosLosEjercicios = [], todosLosJugadores = [], equipoNombre = '', triggerBtn = null }) {
    if (!sesion) return;

    const originalBtnHtml = triggerBtn ? triggerBtn.innerHTML : '';
    if (triggerBtn) {
        triggerBtn.disabled = true;
        triggerBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> PDF...';
    }

    mostrarNotificacion('Generando PDF de la sesión...', false);

    try {
        if (typeof window.html2pdf === 'undefined') {
            await new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
                s.onload = resolve;
                s.onerror = () => reject(new Error('No se pudo cargar el módulo generador de PDF'));
                document.head.appendChild(s);
            });
        }

        if (document.fonts && document.fonts.ready) {
            await Promise.race([
                document.fonts.ready,
                new Promise(res => setTimeout(res, 1200))
            ]);
        }

        const ejerciciosMap = new Map(todosLosEjercicios.map(e => [e.id, e]));
        const ejerciciosSesion = (sesion.ejercicios || [])
            .map(id => ejerciciosMap.get(id))
            .filter(Boolean);

        const ejerciciosConImagenes = [];
        for (const ej of ejerciciosSesion) {
            const imgs = await generarImagenesPasosEjercicio(ej);
            ejerciciosConImagenes.push({ ej, ...imgs });
        }

        const jugadoresMap = new Map(todosLosJugadores.map(j => [j.id, j]));
        const asistentes = (sesion.asistencia || [])
            .map(id => jugadoresMap.get(id))
            .filter(Boolean)
            .sort((a, b) => (parseInt(a.dorsal, 10) || 999) - (parseInt(b.dorsal, 10) || 999));

        const printWrapper = buildSesionPdfElement({
            sesion,
            equipoNombre,
            ejerciciosConImagenes,
            asistentes
        });

        const imgs = Array.from(printWrapper.querySelectorAll('img'));
        await Promise.all(imgs.map(img => {
            if (img.complete && img.naturalHeight > 0) return Promise.resolve();
            return new Promise(res => {
                img.onload = res;
                img.onerror = res;
                if (img.decode) {
                    img.decode().then(res).catch(res);
                } else {
                    setTimeout(res, 100);
                }
            });
        }));

        const fechaSlug = sesion.fecha || new Date().toISOString().split('T')[0];
        const objSlug = sesion.objetivo ? `-${slugifyNombreArchivo(sesion.objetivo).slice(0, 28)}` : '';
        const filename = `sesion-${fechaSlug}${objSlug}.pdf`;

        const opt = {
            margin: [8, 8, 8, 8],
            filename,
            image: { type: 'jpeg', quality: 0.96 },
            html2canvas: {
                scale: 2,
                useCORS: true,
                allowTaint: false,
                letterRendering: true,
                scrollX: 0,
                scrollY: 0,
                logging: false
            },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
            pagebreak: { mode: ['css', 'legacy'], before: '.pdf-page-break-before', avoid: '.pdf-avoid-break' }
        };

        let pdfBlob = null;
        try {
            pdfBlob = await window.html2pdf().set(opt).from(printWrapper).outputPdf('blob');
        } catch (blobErr) {
            console.warn('outputPdf blob falló, intentando descarga directa con html2pdf.save():', blobErr);
            await window.html2pdf().set(opt).from(printWrapper).save();
            mostrarNotificacion('PDF de sesión descargado con éxito');
            return;
        }

        if (!pdfBlob) {
            throw new Error('No se pudo generar el archivo PDF');
        }

        const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        if (isMobile && navigator.share && typeof File === 'function') {
            try {
                const file = new File([pdfBlob], filename, { type: 'application/pdf' });
                if (!navigator.canShare || navigator.canShare({ files: [file] })) {
                    await navigator.share({
                        title: `Sesión ${formatearFechaLegible(sesion.fecha)}`,
                        text: sesion.objetivo || 'Planificación de sesión',
                        files: [file]
                    });
                    mostrarNotificacion('PDF de sesión compartido con éxito');
                    return;
                }
            } catch (shareErr) {
                if (shareErr && shareErr.name === 'AbortError') return;
            }
        }

        const url = window.URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            window.URL.revokeObjectURL(url);
            a.remove();
        }, 1500);
        mostrarNotificacion('PDF de sesión descargado con éxito');
    } catch (err) {
        console.error('Error al exportar sesión a PDF:', err);
        mostrarNotificacion('Error al generar PDF de la sesión: ' + (err.message || 'desconocido'), true);
    } finally {
        if (triggerBtn) {
            triggerBtn.disabled = false;
            triggerBtn.innerHTML = originalBtnHtml;
        }
    }
}
